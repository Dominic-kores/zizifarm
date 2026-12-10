import { Router } from "express";
import { z } from "zod";

import {
  randomBytes,
  createHash,
} from "node:crypto";

import { db } from "../config/db.js";
import { SPECIES } from "../config/livestock.js";

import { activity } from "../services/activity.js";
import { sendInvitation } from "../services/sms.js";
import {
  ensureDemoMember,
  DEMO_ROLES,
  NAME_PATTERN,
} from "../services/demoMember.js";
import { env } from "../config/env.js";

import {
  authenticate,
  permit,
  activeMembership,
  body,
  fail,
  uuid,
  phoneSchema,
} from "../middleware/security.js";

const router = Router();

// Every farm route requires authentication.
router.use(authenticate);

const text = z.string().trim().min(1).max(200);

// Owners cannot grant another OWNER role through invitations.
const assignableRole = z.enum([
  "MANAGER",
  "WORKER",
  "VET",
  "VIEWER",
]);

const farmSchema = z.object({
  name: text,
  location: text,

  county: text.optional(),

  categories: z.array(z.enum(SPECIES))
    .min(1)
    .max(5)
    .transform((items) => [...new Set(items)]),
});

// Hash temporary invitation tokens before database storage.
const hash = (token) =>
  createHash("sha256")
    .update(token)
    .digest("hex");

// ==========================================
// CREATE AND NAME AN INDEPENDENT FARM
// POST /api/farms
// ==========================================

router.post(
  "/",

  body(farmSchema),

  async (req, res) => {
    const farm = await db.farm.create({
      data: {
        ...req.input,

        // Prisma nested creation ensures the farm
        // and its owner membership are created together.
        members: {
          create: {
            userId: req.user.id,
            role: "OWNER",
          },
        },
      },
    });

    res.status(201).json(farm);
  }
);

// ==========================================
// LIST THE USER'S AUTHORIZED FARMS
// GET /api/farms
// ==========================================

router.get("/", async (req, res) => {
  const memberships = await db.farmMember.findMany({
    where: {
      userId: req.user.id,

      ...activeMembership(),
    },

    include: {
      farm: true,
    },
  });

  res.json(memberships);
});

// ==========================================
// UPDATE FARM PROFILE
// ==========================================

router.patch(
  "/:farmId",

  permit("OWNER"),

  body(farmSchema.partial()),

  async (req, res) => {
    const farm = await db.farm.update({
      where: {
        id: req.farmId,
      },

      data: req.input,
    });

    await activity(req, "Farm profile updated");

    res.json(farm);
  }
);

// ==========================================
// ACCEPT FARM INVITATION
// ==========================================

router.post(
  "/accept-invitation",

  body(z.object({
    token: z.string().regex(/^[a-f0-9]{64}$/),
  })),

  async (req, res) => {
    if (!req.user.phoneVerifiedAt) {
      fail(403, "Verified phone account required");
    }

    await db.$transaction(async (tx) => {
      const invitation = await tx.farmInvitation.findUnique({
        where: {
          tokenHash: hash(req.input.token),
        },
      });

      // Invitations must match the user's verified phone.
      if (
        !invitation ||
        invitation.usedAt ||
        invitation.expiresAt <= new Date() ||
        invitation.phone !== req.user.phone
      ) {
        fail(400, "Invalid or expired invitation");
      }

      const existing = await tx.farmMember.findUnique({
        where: {
          farmId_userId: {
            farmId: invitation.farmId,
            userId: req.user.id,
          },
        },
      });

      // Never downgrade an owner through an invitation.
      if (
        existing?.role === "OWNER" ||
        (
          existing &&
          !existing.revokedAt &&
          (!existing.expiresAt ||
            existing.expiresAt > new Date())
        )
      ) {
        fail(409, "Already an active member");
      }

      const membership = {
        role: invitation.role,
        revokedAt: null,

        // Give veterinarians seven days of temporary access.
        expiresAt:
          invitation.role === "VET"
            ? new Date(Date.now() + 7 * 86400000)
            : null,
      };

      await tx.farmMember.upsert({
        where: {
          farmId_userId: {
            farmId: invitation.farmId,
            userId: req.user.id,
          },
        },

        create: {
          farmId: invitation.farmId,
          userId: req.user.id,
          ...membership,
        },

        update: membership,
      });

      await tx.farmInvitation.update({
        where: {
          id: invitation.id,
        },

        data: {
          usedAt: new Date(),
        },
      });

      req.farmId = invitation.farmId;
    }, {
      isolationLevel: "Serializable",
    });

    await activity(req, "Farm invitation accepted");

    res.json({
      message: "Invitation accepted",
    });
  }
);

// ==========================================
// RETRIEVE FARM TEAM
// ==========================================

router.get(
  "/:farmId/members",

  permit("OWNER", "MANAGER"),

  async (req, res) => {
    const members = await db.farmMember.findMany({
      where: {
        farmId: req.farmId,
        revokedAt: null,
      },

      include: {
        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    res.json(members);
  }
);

// ==========================================
// INVITE FARM WORKER OR VETERINARIAN
// ==========================================

router.post(
  "/:farmId/invitations",

  permit("OWNER"),

  body(z.object({
    phone: phoneSchema,
    role: assignableRole,
  })),

  async (req, res) => {
    // Generate a temporary secure invitation token.
    const token = randomBytes(32).toString("hex");

    await db.$transaction(async (tx) => {
      // Invalidate older pending invitations for this phone.
      await tx.farmInvitation.updateMany({
        where: {
          farmId: req.farmId,
          phone: req.input.phone,
          usedAt: null,
        },

        data: {
          usedAt: new Date(),
        },
      });

      await tx.farmInvitation.create({
        data: {
          farmId: req.farmId,
          ...req.input,

          tokenHash: hash(token),

          expiresAt: new Date(
            Date.now() + 86400000
          ),
        },
      });
    }, {
      isolationLevel: "Serializable",
    });

    await activity(req, "Farm invitation created");

    // Text the token to the invited phone. If SMS fails, the
    // invitation still exists and the owner can share it manually.
    let smsSent = false;

    try {
      const farm = await db.farm.findUnique({
        where: { id: req.farmId },
        select: { name: true },
      });

      await sendInvitation(req.input.phone, {
        farmName: farm.name,
        role: req.input.role,
        token,
      });

      smsSent = true;
    } catch (error) {
      console.error("Invitation SMS failed", error.message);
    }

    res.status(201).json({ token, smsSent });
  }
);

// ==========================================
// ADD DEMO TEAM MEMBER (SHOWCASE ONLY)
// ==========================================

// Disabled unless DEMO_TOOLS_ENABLED=true, so fake members
// cannot be added to real farms by accident.
async function addDemoMember(req, res, role, name) {
  if (env.DEMO_TOOLS_ENABLED !== "true") {
    fail(404, "Demo tools are turned off");
  }

  // The login email is always generated, never typed, so this
  // can never reset the password of someone's real account.
  const member = await ensureDemoMember({
    farmId: req.farmId,
    role,
    name,
    actorId: req.user.id,
  });

  res.status(201).json(member);
}

// Body: { role: "MANAGER" | "WORKER" | "VET" | "VIEWER", name?: "Jane Wanjiru" }
router.post(
  "/:farmId/demo-member",

  permit("OWNER"),

  body(z.object({
    role: z.enum(DEMO_ROLES),

    name: z.string()
      .trim()
      .transform((value) => value.replace(/\s+/g, " "))
      .pipe(z.string().regex(NAME_PATTERN, "Enter a valid name (letters, spaces, ' - .)"))
      .optional()
      .or(z.literal("").transform(() => undefined)),
  })),

  (req, res) => addDemoMember(req, res, req.input.role, req.input.name)
);

// Older clients: same as demo-member with role WORKER.
router.post(
  "/:farmId/demo-worker",

  permit("OWNER"),

  (req, res) => addDemoMember(req, res, "WORKER")
);

// ==========================================
// CHANGE FARM MEMBER ROLE
// ==========================================

router.patch(
  "/:farmId/members/:id",

  permit("OWNER"),

  body(z.object({
    role: assignableRole,
  })),

  async (req, res) => {
    const member = await db.farmMember.findFirst({
      where: {
        id: uuid.parse(req.params.id),

        farmId: req.farmId,

        revokedAt: null,

        role: { not: "OWNER" },
      },
    });

    if (!member) {
      fail(404, "Member not found");
    }

    await db.farmMember.update({
      where: { id: member.id },

      data: {
        role: req.input.role,

        expiresAt:
          req.input.role === "VET"
            ? new Date(Date.now() + 7 * 86400000)
            : null,
      },
    });

    await activity(
      req,
      "Member role updated",
      [member.userId]
    );

    res.json({ message: "Updated" });
  }
);

// ==========================================
// REVOKE FARM ACCESS
// ==========================================

router.delete(
  "/:farmId/members/:id",

  permit("OWNER"),

  async (req, res) => {
    const member = await db.farmMember.findFirst({
      where: {
        id: uuid.parse(req.params.id),
        farmId: req.farmId,
        role: { not: "OWNER" },
      },

      include: {
        user: true,
      },
    });

    if (!member) {
      fail(404, "Member not found");
    }

    await db.$transaction(async (tx) => {
      // Preserve history while removing future access.
      await tx.farmMember.update({
        where: { id: member.id },

        data: {
          revokedAt: new Date(),
        },
      });

      // Revoke any unused invitations for the same user.
      if (member.user.phone) {
        await tx.farmInvitation.updateMany({
          where: {
            farmId: req.farmId,
            phone: member.user.phone,
            usedAt: null,
          },

          data: {
            usedAt: new Date(),
          },
        });
      }
    });

    await activity(req, "Farm member access revoked");

    // Trigger a membership refresh in the affected frontend.
    req.app.get("io")
      ?.to(`user:${member.userId}`)
      .emit("farm:changed");

    res.json({ message: "Revoked" });
  }
);

export default router;