import { Router } from "express";
import { z } from "zod";

import multer from "multer";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";

import { v2 as cloudinary } from "cloudinary";

import { db } from "../config/db.js";

import { activity } from "../services/activity.js";

import {
  authenticate,
  permit,
  activeMembership,
  body,
  fail,
  uuid,
  moneySchema,
} from "../middleware/security.js";

const router = Router({ mergeParams: true });

router.use(authenticate);

const leaders = ["OWNER", "MANAGER"];

const staff = [...leaders, "WORKER"];

const text = z.string()
  .trim()
  .min(1)
  .max(500);

// Limit repeated password/PIN confirmation attempts.
const approvalLimiter = rateLimit({
  windowMs: 15 * 60000,

  limit: 5,

  keyGenerator: (req) => req.user.id,
});

// Store uploaded images temporarily in memory.
const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
});

// ==========================================
// CLOUDINARY CONFIGURATION
// ==========================================

function configureStorage() {
  const {
    CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET,
  } = process.env;

  if (
    !CLOUDINARY_CLOUD_NAME ||
    !CLOUDINARY_API_KEY ||
    !CLOUDINARY_API_SECRET
  ) {
    fail(503, "Photo storage unavailable");
  }

  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,

    api_key: CLOUDINARY_API_KEY,

    api_secret: CLOUDINARY_API_SECRET,

    secure: true,
  });
}

// ==========================================
// 1. ASSIGN FARM TASK
// ==========================================

router.post(
  "/tasks",

  permit(...leaders),

  body(z.object({
    title: text,
    description: text.optional(),
    assignedTo: uuid,
    dueAt: z.coerce.date(),
  })),

  async (req, res) => {
    // Ensure the assigned worker belongs to this farm.
    const member = await db.farmMember.findFirst({
      where: {
        farmId: req.farmId,
        userId: req.input.assignedTo,

        role: { in: staff },

        ...activeMembership(),
      },
    });

    if (!member) {
      fail(400, "Invalid farm worker");
    }

    if (req.input.dueAt <= new Date()) {
      fail(400, "Task deadline must be in the future");
    }

    const task = await db.task.create({
      data: {
        farmId: req.farmId,
        ...req.input,
      },
    });

    // Notify the assigned worker and farm leaders.
    await activity(
      req,
      "Farm task assigned",
      [task.assignedTo]
    );

    res.status(201).json(task);
  }
);

// ==========================================
// 2. LIST FARM TASKS
// ==========================================

router.get(
  "/tasks",

  permit(...staff),

  async (req, res) => {
    const tasks = await db.task.findMany({
      where: {
        farmId: req.farmId,

        // Workers see only their assigned tasks.
        ...(req.member.role === "WORKER"
          ? { assignedTo: req.user.id }
          : {}),
      },

      include: {
        assignee: {
          select: {
            id: true,
            name: true,
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },

      take: 100,
    });

    res.json(tasks);
  }
);

// ==========================================
// 3. UPLOAD PRIVATE PHOTOGRAPHIC EVIDENCE
// ==========================================

router.post(
  "/tasks/:id/proof",

  permit(...staff),

  upload.single("photo"),

  async (req, res) => {
    // Only the assigned user can submit evidence.
    const task = await db.task.findFirst({
      where: {
        id: uuid.parse(req.params.id),
        farmId: req.farmId,
        assignedTo: req.user.id,

        status: {
          in: ["PENDING", "REJECTED"],
        },
      },
    });

    if (!task) {
      fail(404, "Assigned task unavailable");
    }

    const buffer = req.file?.buffer;

    // Check the actual file signature, not just the filename.
    const jpeg =
      buffer?.[0] === 255 &&
      buffer?.[1] === 216 &&
      buffer?.[2] === 255;

    const png = buffer?.subarray(0, 8).equals(
      Buffer.from([
        137, 80, 78, 71, 13, 10, 26, 10,
      ])
    );

    if (!jpeg && !png) {
      fail(400, "Upload a JPEG or PNG image");
    }

    configureStorage();

    // Upload to authenticated Cloudinary storage.
    const image = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        {
          resource_type: "image",

          type: "authenticated",

          format: "jpg",

          folder: "zizifarm/proofs",
        },

        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      ).end(buffer);
    });

    let changed;

    try {
      changed = await db.task.updateMany({
        where: {
          id: task.id,

          farmId: req.farmId,

          assignedTo: req.user.id,

          status: {
            in: ["PENDING", "REJECTED"],
          },
        },

        data: {
          proofKey: image.public_id,

          status: "SUBMITTED",

          submittedAt: new Date(),

          reviewedAt: null,
          reviewedBy: null,
          reviewNote: null,
        },
      });
    } catch (error) {
      // Remove newly uploaded evidence if saving fails.
      await cloudinary.uploader.destroy(
        image.public_id,
        { type: "authenticated" }
      ).catch(() => {});

      throw error;
    }

    // Prevent repeated submissions of the same task.
    if (!changed.count) {
      await cloudinary.uploader.destroy(
        image.public_id,
        { type: "authenticated" }
      ).catch(() => {});

      fail(409, "Task already submitted");
    }

    // Remove previous rejected evidence after replacement.
    if (task.proofKey) {
      await cloudinary.uploader.destroy(
        task.proofKey,
        { type: "authenticated" }
      ).catch(() => {});
    }

    await activity(req, "Task evidence submitted");

    res.json({
      message: "Proof submitted",
    });
  }
);

// ==========================================
// 4. RETRIEVE PRIVATE EVIDENCE
// ==========================================

router.get(
  "/tasks/:id/proof",

  permit(...staff),

  async (req, res) => {
    const task = await db.task.findFirst({
      where: {
        id: uuid.parse(req.params.id),

        farmId: req.farmId,

        ...(req.member.role === "WORKER"
          ? { assignedTo: req.user.id }
          : {}),
      },
    });

    if (!task?.proofKey) {
      fail(404, "Photo not found");
    }

    configureStorage();

    // Create a temporary authorized download URL.
    const url = cloudinary.utils.private_download_url(
      task.proofKey,

      "jpg",

      {
        resource_type: "image",

        type: "authenticated",

        expires_at:
          Math.floor(Date.now() / 1000) + 120,
      }
    );

    res.set("Cache-Control", "private, no-store");

    res.json({ url });
  }
);

// ==========================================
// 5. VERIFY OR REJECT TASK COMPLETION
// ==========================================

router.patch(
  "/tasks/:id/review",

  permit(...leaders),

  body(z.object({
    status: z.enum([
      "VERIFIED",
      "REJECTED",
    ]),

    reviewNote: z.string().max(500).optional(),
  })),

  async (req, res) => {
    const task = await db.task.findFirst({
      where: {
        id: uuid.parse(req.params.id),

        farmId: req.farmId,

        // Prevent users from verifying their own work.
        assignedTo: { not: req.user.id },

        status: "SUBMITTED",
      },
    });

    if (!task) {
      fail(409, "Task cannot be reviewed");
    }

    const changed = await db.task.updateMany({
      where: {
        id: task.id,
        status: "SUBMITTED",
      },

      data: {
        ...req.input,

        reviewedAt: new Date(),

        reviewedBy: req.user.id,
      },
    });

    if (!changed.count) {
      fail(409, "Task already reviewed");
    }

    await activity(
      req,
      `Task ${req.input.status.toLowerCase()}`,
      [task.assignedTo]
    );

    res.json({
      message: "Task reviewed",
    });
  }
);

// ==========================================
// 6. REQUEST AN OPERATIONAL EXPENSE
// ==========================================

router.post(
  "/expenses",

  permit(...staff),

  body(z.object({
    description: text,
    amount: moneySchema,
  })),

  async (req, res) => {
    const expense = await db.expenseRequest.create({
      data: {
        farmId: req.farmId,

        requestedBy: req.user.id,

        description: req.input.description,

        // moneySchema has already converted the amount.
        amountMinor: req.input.amount,
      },
    });

    await activity(
      req,
      "Expense approval requested"
    );

    res.status(201).json(expense);
  }
);

// ==========================================
// 7. LIST EXPENSE REQUESTS
// ==========================================

router.get(
  "/expenses",

  permit(...staff),

  async (req, res) => {
    const expenses = await db.expenseRequest.findMany({
      where: {
        farmId: req.farmId,

        // Workers cannot read other workers' expense requests.
        ...(req.member.role === "WORKER"
          ? { requestedBy: req.user.id }
          : {}),
      },

      include: {
        transaction: true,

        requester: {
          select: {
            id: true,
            name: true,
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },

      take: 100,
    });

    res.json(expenses);
  }
);

// ==========================================
// 8. APPROVE OR REJECT AN EXPENSE
// ==========================================

router.patch(
  "/expenses/:id",

  permit("OWNER"),

  approvalLimiter,

  body(z.object({
    status: z.enum([
      "APPROVED",
      "REJECTED",
    ]),

    credential: z.string()
      .min(6)
      .max(72)
      .refine((value) =>
        Buffer.byteLength(value) <= 72
      ),
  })),

  async (req, res) => {
    // Require the owner to confirm their password or PIN.
    const hash =
      req.user.passwordHash || req.user.pinHash;

    if (
      !hash ||
      !(await bcrypt.compare(req.input.credential, hash))
    ) {
      fail(403, "Owner confirmation failed");
    }

    const expense = await db.expenseRequest.findFirst({
      where: {
        id: uuid.parse(req.params.id),

        farmId: req.farmId,

        requestedBy: {
          not: req.user.id,
        },

        status: "PENDING",
      },
    });

    if (!expense) {
      fail(409, "Expense cannot be reviewed");
    }

    const changed = await db.expenseRequest.updateMany({
      where: {
        id: expense.id,
        status: "PENDING",
      },

      data: {
        status: req.input.status,

        reviewedBy: req.user.id,

        reviewedAt: new Date(),
      },
    });

    if (!changed.count) {
      fail(409, "Expense already reviewed");
    }

    await activity(
      req,
      `Expense ${req.input.status.toLowerCase()}`,
      [expense.requestedBy]
    );

    // Approval is not an actual transfer of funds.
    res.json({
      message: "Decision recorded",
    });
  }
);

// ==========================================
// 9. REMOTE OWNER ACTIVITY FEED
// ==========================================

router.get(
  "/activity",

  permit(...leaders),

  async (req, res) => {
    const records = await db.activityLog.findMany({
      where: {
        farmId: req.farmId,
      },

      orderBy: {
        createdAt: "desc",
      },

      take: 50,
    });

    res.json(records);
  }
);

// ==========================================
// 10. RETRIEVE USER NOTIFICATIONS
// ==========================================

router.get(
  "/notifications",

  permit(),

  async (req, res) => {
    const notifications = await db.notification.findMany({
      where: {
        farmId: req.farmId,

        userId: req.user.id,
      },

      orderBy: {
        createdAt: "desc",
      },

      take: 50,
    });

    res.json(notifications);
  }
);

// ==========================================
// 11. MARK NOTIFICATION AS READ
// ==========================================

router.patch(
  "/notifications/:id/read",

  permit(),

  async (req, res) => {
    const changed = await db.notification.updateMany({
      where: {
        id: uuid.parse(req.params.id),

        farmId: req.farmId,

        userId: req.user.id,
      },

      data: {
        readAt: new Date(),
      },
    });

    if (!changed.count) {
      fail(404, "Notification not found");
    }

    res.json({
      message: "Read",
    });
  }
);

export default router;