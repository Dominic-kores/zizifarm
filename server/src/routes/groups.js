import { Router } from "express";
import { z } from "zod";

import { db } from "../config/db.js";

import { activity } from "../services/activity.js";
import { farmSpecies } from "../services/farmSpecies.js";

import {
  SPECIES,
  PURPOSES,
  validPurpose,
} from "../config/livestock.js";

import {
  authenticate,
  permit,
  body,
  fail,
  uuid,
} from "../middleware/security.js";

import {
  leaders,
  staff,
  attachRecordRoutes,
} from "./animals.js";

const router = Router({ mergeParams: true });

router.use(authenticate);

const text = z.string().trim().min(1).max(100);

// Validate group registration.
const groupSchema = z.object({
  code: text,
  name: text,
  breed: text,

  species: z.enum(SPECIES),

  purpose: z.enum(PURPOSES).default("OTHER"),

  initialCount: z.number()
    .int()
    .positive()
    .max(1000000),
});

// Retrieve a group only within the authorized farm.
async function findGroup(req) {
  const group = await db.animalGroup.findFirst({
    where: {
      id: uuid.parse(req.params.id),

      farmId: req.farmId,

      deletedAt: null,
    },
  });

  if (!group) {
    fail(404, "Group not found");
  }

  return group;
}

// ==========================================
// REGISTER A LIVESTOCK GROUP
// ==========================================

router.post(
  "/",

  permit(...leaders),

  body(groupSchema),

  async (req, res) => {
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

    const group = await db.animalGroup.create({
      data: {
        ...req.input,

        farmId: req.farmId,

        // Initial and current population start equal.
        currentCount: req.input.initialCount,
      },
    });

    await activity(req, "Livestock group registered");

    res.status(201).json(group);
  }
);

// ==========================================
// LIST ALL GROUPS
// ==========================================

router.get(
  "/",

  permit(),

  async (req, res) => {
    const { species } = z.object({
      species: z.enum(SPECIES).optional(),
    }).parse(req.query);

    const groups = await db.animalGroup.findMany({
      where: {
        farmId: req.farmId,

        deletedAt: null,

        ...(species ? { species } : {}),
      },

      orderBy: {
        createdAt: "desc",
      },
    });

    res.json(groups);
  }
);

// Retrieve one herd, flock or batch.
router.get(
  "/:id",

  permit(),

  async (req, res) => {
    res.json(await findGroup(req));
  }
);

// ==========================================
// UPDATE GROUP PROFILE
// ==========================================

router.patch(
  "/:id",

  permit(...leaders),

  // Population changes must go through the movements route.
  body(groupSchema.pick({
    name: true,
    code: true,
    breed: true,
    purpose: true,
  }).partial()),

  async (req, res) => {
    const group = await findGroup(req);

    if (!validPurpose(
      group.species,
      req.input.purpose || group.purpose
    )) {
      fail(400, "Invalid farming purpose");
    }

    const updated = await db.animalGroup.update({
      where: {
        id: group.id,
      },

      data: req.input,
    });

    await activity(req, "Group profile updated");

    res.json(updated);
  }
);

// Archive a group while preserving history.
router.delete(
  "/:id",

  permit("OWNER"),

  async (req, res) => {
    const group = await findGroup(req);

    await db.animalGroup.update({
      where: {
        id: group.id,
      },

      data: {
        deletedAt: new Date(),
      },
    });

    await activity(req, "Group archived");

    res.json({
      message: "Archived",
    });
  }
);

// ==========================================
// POPULATION MOVEMENTS
// ==========================================

// Births and purchases increase group population.
// Sales and mortality decrease group population.
router.post(
  "/:id/movements",

  permit(...staff),

  body(z.object({
    type: z.enum([
      "BIRTH",
      "PURCHASE",
      "SALE",
      "DEATH",
      "TRANSFER_IN",
      "TRANSFER_OUT",
    ]),

    count: z.number()
      .int()
      .positive()
      .max(1000000),

    reason: z.string().max(500).optional(),
  })),

  async (req, res) => {
    const group = await findGroup(req);

    const { type, count } = req.input;

    // Workers can report births and mortality.
    // Sales, purchases and transfers require leadership access.
    if (
      req.member.role === "WORKER" &&
      !["BIRTH", "DEATH"].includes(type)
    ) {
      fail(403, "Owner or manager permission required");
    }

    const increase = [
      "BIRTH",
      "PURCHASE",
      "TRANSFER_IN",
    ].includes(type);

    // Both operations must succeed together:
    // 1. Update the current population.
    // 2. Save the historical movement.
    const result = await db.$transaction(async (tx) => {
      const changed = await tx.animalGroup.updateMany({
        where: {
          id: group.id,
          farmId: req.farmId,
          deletedAt: null,

          // Conditional database update prevents two
          // concurrent requests causing a negative population.
          currentCount: increase
            ? { lte: 1000000 - count }
            : { gte: count },
        },

        data: {
          currentCount: {
            increment: increase ? count : -count,
          },
        },
      });

      if (!changed.count) {
        fail(400, "Invalid population change");
      }

      const movement = await tx.populationMovement.create({
        data: {
          groupId: group.id,

          ...req.input,

          recordedBy: req.user.id,
        },
      });

      const updatedGroup = await tx.animalGroup.findUnique({
        where: {
          id: group.id,
        },
      });

      return {
        movement,
        group: updatedGroup,
      };
    });

    await activity(
      req,
      `${group.code}: ${type} recorded`
    );

    res.status(201).json(result);
  }
);

// ==========================================
// RETRIEVE POPULATION HISTORY
// ==========================================

router.get(
  "/:id/movements",

  permit(),

  async (req, res) => {
    const group = await findGroup(req);

    const records = await db.populationMovement.findMany({
      where: {
        groupId: group.id,
      },

      orderBy: {
        recordedAt: "desc",
      },

      take: 100,
    });

    res.json(records);
  }
);

// Reuse the same production and health functionality.
attachRecordRoutes(
  router,
  findGroup,
  "groupId"
);

export default router;