import { Router } from "express";
import { z } from "zod";

import { db } from "../config/db.js";

import { activity } from "../services/activity.js";
import { farmSpecies } from "../services/farmSpecies.js";

import {
  SPECIES,
  PURPOSES,
  UNITS,
  validPurpose,
  productionSchema,
  productionError,
} from "../config/livestock.js";

import {
  authenticate,
  permit,
  body,
  fail,
  uuid,
} from "../middleware/security.js";

// mergeParams allows access to the parent route's farmId.
const router = Router({ mergeParams: true });

router.use(authenticate);

// Reusable permission groups.
export const leaders = ["OWNER", "MANAGER"];

export const staff = [...leaders, "WORKER"];

const text = z.string().trim().min(1).max(100);

// Only the quantity and notes of a production record can change.
// The type fixes the unit, so a wrong type means a new record.
const productionEditSchema = productionSchema
  .pick({ quantity: true, notes: true })
  .partial()
  .refine(
    (value) => value.quantity !== undefined || value.notes !== undefined,
    "Provide a quantity or notes"
  );

// Workers can correct their own records for this long.
const EDIT_WINDOW = 24 * 3600000;

// ==========================================
// INDIVIDUAL ANIMAL VALIDATION
// ==========================================

const animalSchema = z.object({
  tag: text,
  name: text,
  breed: text,

  species: z.enum(SPECIES),

  purpose: z.enum(PURPOSES).default("OTHER"),

  sex: z.enum([
    "MALE",
    "FEMALE",
    "UNKNOWN",
  ]).default("UNKNOWN"),

  dateOfBirth: z.coerce.date().optional(),
});

// Retrieve animals only from the authorized farm.
async function findAnimal(req) {
  const animal = await db.animal.findFirst({
    where: {
      id: uuid.parse(req.params.id),

      farmId: req.farmId,

      // Exclude archived livestock.
      deletedAt: null,
    },
  });

  if (!animal) {
    fail(404, "Animal not found");
  }

  return animal;
}

// ==========================================
// CREATE ANIMAL
// ==========================================

router.post(
  "/",

  permit(...leaders),

  body(animalSchema),

  async (req, res) => {
    // Apply species-specific farming rules.
    if (!validPurpose(
      req.input.species,
      req.input.purpose
    )) {
      fail(400, "Invalid farming purpose");
    }

    // Only species the farm keeps can be registered.
    if (!(await farmSpecies(req.farmId))
      .includes(req.input.species)) {
      fail(400, "This farm does not keep that species");
    }

    if (
      req.input.dateOfBirth &&
      req.input.dateOfBirth > new Date()
    ) {
      fail(400, "Birth date cannot be in the future");
    }

    const animal = await db.animal.create({
      data: {
        ...req.input,

        // farmId comes from authorized middleware,
        // not from an untrusted request body.
        farmId: req.farmId,
      },
    });

    await activity(
      req,
      `Animal registered: ${animal.tag}`
    );

    res.status(201).json(animal);
  }
);

// ==========================================
// BULK REGISTER ANIMALS
// ==========================================

// Keeps the request well under the 100kb JSON body limit.
export const BULK_LIMIT = 200;

router.post(
  "/bulk",

  permit(...leaders),

  body(z.object({
    animals: z.array(animalSchema)
      .min(1)
      .max(BULK_LIMIT),
  })),

  async (req, res) => {
    const { animals } = req.input;

    const kept = await farmSpecies(req.farmId);
    const now = new Date();

    // Archived animals still hold their tags (unique per farm).
    const taken = new Set(
      (await db.animal.findMany({
        where: {
          farmId: req.farmId,
          tag: { in: animals.map((animal) => animal.tag) },
        },
        select: { tag: true },
      })).map((animal) => animal.tag)
    );

    // Validate every row first so the farmer sees all problems at once.
    const seen = new Set();
    const errors = [];

    animals.forEach((animal, index) => {
      const problem =
        !kept.includes(animal.species)
          ? "This farm does not keep that species"
          : !validPurpose(animal.species, animal.purpose)
            ? "Invalid farming purpose"
            : animal.dateOfBirth && animal.dateOfBirth > now
              ? "Birth date cannot be in the future"
              : seen.has(animal.tag)
                ? "Tag repeated in this batch"
                : taken.has(animal.tag)
                  ? "Tag already registered on this farm"
                  : null;

      seen.add(animal.tag);

      if (problem) {
        errors.push({
          row: index + 1,
          tag: animal.tag,
          message: `Row ${index + 1} (${animal.tag}): ${problem}`,
        });
      }
    });

    // All or nothing: a partly saved batch is hard to fix up.
    if (errors.length) {
      return res.status(400).json({
        message: `${errors.length} of ${animals.length} animals could not be registered`,
        details: errors,
      });
    }

    // A tag registered concurrently fails the whole insert (P2002 → 409).
    const { count } = await db.animal.createMany({
      data: animals.map((animal) => ({
        ...animal,
        farmId: req.farmId,
      })),
    });

    await activity(
      req,
      count === 1
        ? `Animal registered: ${animals[0].tag}`
        : `${count} animals registered (${animals[0].tag} – ${animals.at(-1).tag})`
    );

    res.status(201).json({ count });
  }
);

// ==========================================
// LIST, SEARCH AND FILTER ANIMALS
// ==========================================

router.get(
  "/",

  permit(),

  async (req, res) => {
    const query = z.object({
      species: z.enum(SPECIES).optional(),

      search: z.string().max(100).default(""),

      page: z.coerce.number()
        .int()
        .min(1)
        .max(10000)
        .default(1),
    }).parse(req.query);

    const where = {
      farmId: req.farmId,
      deletedAt: null,

      ...(query.species
        ? { species: query.species }
        : {}),

      // Search by name, tag or breed.
      OR: [
        {
          name: {
            contains: query.search,
            mode: "insensitive",
          },
        },
        {
          tag: {
            contains: query.search,
            mode: "insensitive",
          },
        },
        {
          breed: {
            contains: query.search,
            mode: "insensitive",
          },
        },
      ],
    };

    // Return 20 records per page.
    const [items, total] = await db.$transaction([
      db.animal.findMany({
        where,

        skip: (query.page - 1) * 20,

        take: 20,

        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],
      }),

      db.animal.count({ where }),
    ]);

    res.json({
      items,
      total,
      page: query.page,
    });
  }
);

// ==========================================
// RETRIEVE ONE ANIMAL
// ==========================================

router.get(
  "/:id",

  permit(),

  async (req, res) => {
    res.json(await findAnimal(req));
  }
);

// ==========================================
// UPDATE ANIMAL
// ==========================================

router.patch(
  "/:id",

  permit(...leaders),

  // Do not allow species changes after registration.
  body(animalSchema.omit({
    species: true,
  }).partial()),

  async (req, res) => {
    const animal = await findAnimal(req);

    if (!validPurpose(
      animal.species,
      req.input.purpose || animal.purpose
    )) {
      fail(400, "Invalid farming purpose");
    }

    if (
      req.input.dateOfBirth &&
      req.input.dateOfBirth > new Date()
    ) {
      fail(400, "Invalid birth date");
    }

    const updated = await db.animal.update({
      where: {
        id: animal.id,
      },

      data: req.input,
    });

    await activity(req, "Animal profile updated");

    res.json(updated);
  }
);

// ==========================================
// ARCHIVE ANIMAL
// ==========================================

router.delete(
  "/:id",

  permit("OWNER"),

  async (req, res) => {
    const animal = await findAnimal(req);

    // Soft delete instead of destroying historical records.
    await db.animal.update({
      where: {
        id: animal.id,
      },

      data: {
        deletedAt: new Date(),
      },
    });

    await activity(req, "Animal archived");

    res.json({
      message: "Archived",
    });
  }
);

// ==========================================
// SHARED PRODUCTION AND HEALTH ROUTES
// ==========================================

// This function is reused by the animals and groups routers.
//
// targetField is either animalId or groupId.
// findTarget ensures the target belongs to the current farm.
export function attachRecordRoutes(
  router,
  findTarget,
  targetField
) {
  const targetWhere = (target) => ({
    [targetField]: target.id,
  });

  // ----------------------------------------
  // RETRIEVE PRODUCTION HISTORY
  // ----------------------------------------

  router.get(
    "/:id/production",

    permit(...staff, "VIEWER"),

    async (req, res) => {
      const target = await findTarget(req);

      const records = await db.productionLog.findMany({
        where: targetWhere(target),

        orderBy: {
          recordedAt: "desc",
        },

        take: 100,
      });

      res.json(records);
    }
  );

  // ----------------------------------------
  // CREATE PRODUCTION RECORD
  // ----------------------------------------

  router.post(
    "/:id/production",

    permit(...staff),

    body(productionSchema),

    async (req, res) => {
      const target = await findTarget(req);

      const {
        type,
        quantity,
        notes,
      } = req.input;

      // Validate against the actual species and population.
      const error = productionError(
        target,
        type,
        quantity
      );

      if (error) {
        fail(400, error);
      }

      const record = await db.productionLog.create({
        data: {
          ...targetWhere(target),

          type,
          quantity,
          notes,

          // Clients cannot select arbitrary measurement units.
          unit: UNITS[type],

          recordedBy: req.user.id,
        },
      });

      await activity(
        req,
        `${type} production recorded`
      );

      res.status(201).json(record);
    }
  );

  // ----------------------------------------
  // EDIT PRODUCTION RECORD
  // ----------------------------------------
  //
  // Owners and managers can correct any record.
  // Workers can correct any feed record; for other types,
  // only their own records within 24 hours of recording them.

  router.patch(
    "/:id/production/:recordId",

    permit(...staff),

    body(productionEditSchema),

    async (req, res) => {
      const target = await findTarget(req);

      const recordId = uuid.parse(req.params.recordId);

      const record = await db.productionLog.findFirst({
        where: {
          id: recordId,
          ...targetWhere(target),
        },
      });

      if (!record) {
        fail(404, "Production record not found");
      }

      // Feed records are shared farm-wide: any worker can correct them.
      // Other production (milk, eggs, weight, wool) stays with its author.
      if (req.member.role === "WORKER" && record.type !== "FEED") {
        if (record.recordedBy !== req.user.id) {
          fail(403, "Workers can only edit records they created");
        }

        if (Date.now() - record.createdAt.getTime() > EDIT_WINDOW) {
          fail(403, "Records can only be edited within 24 hours. Ask a manager to correct it.");
        }
      }

      const quantity = req.input.quantity ?? Number(record.quantity);

      const error = productionError(
        target,
        record.type,
        quantity
      );

      if (error) {
        fail(400, error);
      }

      const updated = await db.productionLog.update({
        where: { id: record.id },

        data: {
          quantity,

          ...(req.input.notes !== undefined
            ? { notes: req.input.notes || null }
            : {}),
        },
      });

      // Keep an audit trail of the old and new values.
      const unit = { LITRES: "L", KILOGRAMS: "kg", COUNT: "" }[record.unit];
      const change = Number(record.quantity) === quantity
        ? "notes updated"
        : `${Number(record.quantity)} → ${quantity} ${unit}`.trim();

      await activity(
        req,
        `${record.type} production record edited (${target.name}): ${change}`
      );

      res.json(updated);
    }
  );

  // ----------------------------------------
  // RETRIEVE HEALTH RECORDS
  // ----------------------------------------

  router.get(
    "/:id/health",

    permit(),

    async (req, res) => {
      const target = await findTarget(req);

      const records = await db.healthRecord.findMany({
        where: targetWhere(target),

        orderBy: {
          createdAt: "desc",
        },

        take: 100,
      });

      res.json(records);
    }
  );

  // ----------------------------------------
  // CREATE HEALTH RECORD
  // ----------------------------------------

  router.post(
    "/:id/health",

    permit(...staff, "VET"),

    body(z.object({
      type: z.enum([
        "OBSERVATION",
        "VACCINATION",
        "TREATMENT",
        "CHECKUP",
      ]).default("OBSERVATION"),

      description: z.string()
        .trim()
        .min(1)
        .max(2000),

      affectedCount: z.number()
        .int()
        .positive()
        .optional(),

      dueAt: z.coerce.date().optional(),
    })),

    async (req, res) => {
      const target = await findTarget(req);

      // Individual animals have a maximum affected count of one.
      const maximum = target.currentCount ?? 1;

      if (
        req.input.affectedCount !== undefined &&
        req.input.affectedCount > maximum
      ) {
        fail(400, "Affected count exceeds population");
      }

      const record = await db.healthRecord.create({
        data: {
          ...targetWhere(target),

          ...req.input,

          recordedBy: req.user.id,
        },
      });

      await activity(req, "Health record created");

      res.status(201).json(record);
    }
  );

  // ----------------------------------------
  // VETERINARY VERIFICATION
  // ----------------------------------------

  router.patch(
    "/:id/health/:recordId/verify",

    permit("VET"),

    async (req, res) => {
      const target = await findTarget(req);

      // Conditional update prevents repeated verification.
      const result = await db.healthRecord.updateMany({
        where: {
          ...targetWhere(target),

          id: uuid.parse(req.params.recordId),

          verifiedAt: null,
        },

        data: {
          verifiedAt: new Date(),

          verifiedBy: req.user.id,
        },
      });

      if (!result.count) {
        fail(409, "Record unavailable or already verified");
      }

      await activity(
        req,
        "Veterinary record verified"
      );

      res.json({
        message: "Verified",
      });
    }
  );
}

// Connect shared records to individual livestock.
attachRecordRoutes(
  router,
  findAnimal,
  "animalId"
);

export default router;