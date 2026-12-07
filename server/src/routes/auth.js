import { Router } from "express";
import { z } from "zod";

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";

import {
  randomInt,
  createHmac,
  timingSafeEqual,
} from "node:crypto";

import { db } from "../config/db.js";
import { env } from "../config/env.js";

import { sendOtp } from "../services/sms.js";

import {
  authenticate,
  body,
  fail,
  safeUser,
  phoneSchema,
} from "../middleware/security.js";

const router = Router();

// Limit authentication requests to reduce abuse.
router.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
}));

// ==========================================
// VALIDATION SCHEMAS
// ==========================================

const name = z.string()
  .trim()
  .min(2)
  .max(100);

const email = z.string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());

// bcrypt only processes up to 72 bytes safely.
const password = z.string()
  .min(10)
  .max(72)
  .refine((value) => Buffer.byteLength(value) <= 72);

const pin = z.string().regex(/^\d{6,8}$/);

// ==========================================
// AUTHENTICATION HELPERS
// ==========================================

// Hash OTP codes using a secret known only to the backend.
// A simple unsalted SHA hash would be too easy to brute-force.
function hashOtp(phone, code) {
  return createHmac("sha256", env.OTP_SECRET)
    .update(`${phone}:${code}`)
    .digest("hex");
}

// Create a revocable, one-hour authenticated session.
async function loginResponse(user, res) {
  const session = await db.session.create({
    data: {
      userId: user.id,

      expiresAt: new Date(
        Date.now() + 3600000
      ),
    },
  });

  const token = jwt.sign(
    { sid: session.id },

    env.JWT_SECRET,

    {
      subject: user.id,
      expiresIn: "1h",
      algorithm: "HS256",
    }
  );

  res.json({
    token,
    user: safeUser(user),
  });
}

// Verify password or PIN and protect against brute-force login.
async function verifyCredential(user, credential, hash) {
  if (!user || !hash) {
    fail(401, "Invalid credentials");
  }

  if (
    user.lockedUntil &&
    user.lockedUntil > new Date()
  ) {
    fail(429, "Account temporarily locked");
  }

  const valid = await bcrypt.compare(
    credential,
    hash
  );

  if (!valid) {
    // Increment the attempt counter atomically.
    const updated = await db.user.update({
      where: { id: user.id },

      data: {
        failedAttempts: {
          increment: 1,
        },
      },
    });

    // Temporarily lock the account after repeated failures.
    if (updated.failedAttempts >= 5) {
      await db.user.updateMany({
        where: {
          id: user.id,
          failedAttempts: { gte: 5 },
        },

        data: {
          failedAttempts: 0,

          lockedUntil: new Date(
            Date.now() + 900000
          ),
        },
      });
    }

    fail(401, "Invalid credentials");
  }

  // Reset failed attempts after successful authentication.
  await db.user.update({
    where: { id: user.id },

    data: {
      failedAttempts: 0,
      lockedUntil: null,
    },
  });
}

// ==========================================
// 1. EMAIL REGISTRATION
// POST /api/auth/register
// ==========================================

router.post(
  "/register",

  body(z.object({
    name,
    email,
    password,
  })),

  async (req, res) => {
    // Hash the password before storing the user.
    const passwordHash = await bcrypt.hash(
      req.input.password,
      12
    );

    const user = await db.user.create({
      data: {
        name: req.input.name,
        email: req.input.email,
        passwordHash,
      },
    });

    await loginResponse(user, res);
  }
);

// ==========================================
// 2. EMAIL LOGIN
// POST /api/auth/login
// ==========================================

router.post(
  "/login",

  body(z.object({
    email,
    password,
  })),

  async (req, res) => {
    const user = await db.user.findUnique({
      where: {
        email: req.input.email,
      },
    });

    await verifyCredential(
      user,
      req.input.password,
      user?.passwordHash
    );

    await loginResponse(user, res);
  }
);

// ==========================================
// 3. REQUEST PHONE OTP
// POST /api/auth/otp/request
// ==========================================

router.post(
  "/otp/request",

  body(z.object({
    phone: phoneSchema,
  })),

  async (req, res) => {
    const { phone } = req.input;

    // Generate a cryptographically secure six-digit code.
    const code = String(
      randomInt(100000, 1000000)
    );

    const challenge = await db.$transaction(async (tx) => {
      const recent = await tx.otpCode.findFirst({
        where: {
          phone,

          createdAt: {
            gt: new Date(Date.now() - 60000),
          },
        },
      });

      if (recent) {
        fail(429, "Wait 60 seconds before requesting another OTP");
      }

      const hourlyCount = await tx.otpCode.count({
        where: {
          phone,

          createdAt: {
            gt: new Date(Date.now() - 3600000),
          },
        },
      });

      if (hourlyCount >= 5) {
        fail(429, "Hourly OTP limit reached");
      }

      // Previous codes become invalid.
      await tx.otpCode.updateMany({
        where: {
          phone,
          usedAt: null,
        },

        data: {
          usedAt: new Date(),
        },
      });

      // Store only the OTP digest.
      return tx.otpCode.create({
        data: {
          phone,

          hash: hashOtp(phone, code),

          expiresAt: new Date(
            Date.now() + 300000
          ),
        },
      });
    }, {
      isolationLevel: "Serializable",
    });

    try {
      await sendOtp(phone, code);
    } catch {
      // Invalidate a code if SMS delivery fails.
      await db.otpCode.update({
        where: { id: challenge.id },

        data: {
          usedAt: new Date(),
        },
      });

      fail(503, "SMS delivery unavailable");
    }

    // Never expose the OTP in the HTTP response.
    res.json({
      message: "Verification code requested",
    });
  }
);

// ==========================================
// 4. REGISTER VERIFIED PHONE ACCOUNT
// POST /api/auth/phone/register
// ==========================================

router.post(
  "/phone/register",

  body(z.object({
    name,
    phone: phoneSchema,
    pin,

    code: z.string().regex(/^\d{6}$/),
  })),

  async (req, res) => {
    const { name, phone, pin, code } = req.input;

    const pinHash = await bcrypt.hash(pin, 12);

    // Consume OTP and create user within one transaction.
    const user = await db.$transaction(async (tx) => {
      const otp = await tx.otpCode.findFirst({
        where: {
          phone,
          usedAt: null,

          attempts: { lt: 5 },

          expiresAt: { gt: new Date() },
        },

        orderBy: {
          createdAt: "desc",
        },
      });

      if (!otp) {
        return null;
      }

      // Constant-time comparison reduces timing leakage.
      const valid = timingSafeEqual(
        Buffer.from(otp.hash, "hex"),

        Buffer.from(
          hashOtp(phone, code),
          "hex"
        )
      );

      if (!valid) {
        // Returning null allows the attempt increment to commit.
        await tx.otpCode.update({
          where: { id: otp.id },

          data: {
            attempts: { increment: 1 },
          },
        });

        return null;
      }

      // Mark this verification code as used.
      await tx.otpCode.update({
        where: { id: otp.id },

        data: {
          usedAt: new Date(),
        },
      });

      return tx.user.create({
        data: {
          name,
          phone,
          pinHash,

          phoneVerifiedAt: new Date(),
        },
      });
    }, {
      isolationLevel: "Serializable",
    });

    if (!user) {
      fail(400, "Invalid or expired OTP");
    }

    await loginResponse(user, res);
  }
);

// ==========================================
// 5. PHONE AND PIN LOGIN
// POST /api/auth/phone/login
// ==========================================

router.post(
  "/phone/login",

  body(z.object({
    phone: phoneSchema,
    pin,
  })),

  async (req, res) => {
    const user = await db.user.findUnique({
      where: {
        phone: req.input.phone,
      },
    });

    if (!user?.phoneVerifiedAt) {
      fail(401, "Invalid credentials");
    }

    await verifyCredential(
      user,
      req.input.pin,
      user.pinHash
    );

    await loginResponse(user, res);
  }
);

// ==========================================
// 6. CURRENT AUTHENTICATED USER
// ==========================================

router.get(
  "/me",

  authenticate,

  (req, res) => {
    res.json(safeUser(req.user));
  }
);

// ==========================================
// 7. LOGOUT AND SESSION REVOCATION
// ==========================================

router.post(
  "/logout",

  authenticate,

  async (req, res) => {
    await db.session.update({
      where: {
        id: req.session.id,
      },

      data: {
        revokedAt: new Date(),
      },
    });

    // Disconnect associated real-time socket connections.
    req.app.get("io")
      ?.in(`session:${req.session.id}`)
      .disconnectSockets(true);

    res.json({
      message: "Logged out",
    });
  }
);

export default router;