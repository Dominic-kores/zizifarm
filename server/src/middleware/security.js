import jwt from "jsonwebtoken";
import { z } from "zod";

import { db } from "../config/db.js";
import { env } from "../config/env.js";
import { Sentry } from "../config/monitoring.js";

import { normalizePhone } from "../utils/phone.js";
import { toMinor } from "../utils/money.js";

// ==========================================
// REUSABLE VALIDATION AND ERRORS
// ==========================================

// Throw an HTTP error handled by centralized middleware.
export function fail(status, message) {
  throw Object.assign(
    new Error(message),
    { status }
  );
}

// Validate database UUID identifiers.
export const uuid = z.string().uuid();

// Normalize and validate Kenyan mobile numbers.
export const phoneSchema = z.string()
  .transform(normalizePhone)
  .pipe(z.string().regex(/^\+254[17]\d{8}$/));

// Convert valid currency strings into integer minor units.
export const moneySchema = z.string().transform((value, ctx) => {
  try {
    return toMinor(value);
  } catch {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Invalid monetary amount",
    });

    return z.NEVER;
  }
});

// Validate incoming JSON before executing the route.
export const body = (schema) => (req, res, next) => {
  req.input = schema.parse(req.body);

  next();
};

// Membership must not be revoked or expired.
export function activeMembership() {
  return {
    revokedAt: null,

    OR: [
      { expiresAt: null },
      { expiresAt: { gt: new Date() } },
    ],
  };
}

// ==========================================
// AUTHENTICATION
// ==========================================

// Verify a JWT and check its persistent database session.
export async function getSession(token) {
  let claims;

  try {
    claims = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ["HS256"],
    });

    uuid.parse(claims.sub);
    uuid.parse(claims.sid);
  } catch {
    fail(401, "Invalid or expired access token");
  }

  const session = await db.session.findFirst({
    where: {
      id: claims.sid,
      userId: claims.sub,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },

    include: { user: true },
  });

  if (!session) {
    fail(401, "Session expired or revoked");
  }

  return session;
}

// Authenticate protected REST API endpoints.
export async function authenticate(req, res, next) {
  const token = req.headers.authorization
    ?.match(/^Bearer (.+)$/i)?.[1];

  req.session = await getSession(token);

  // Attach the authenticated user to the request.
  req.user = req.session.user;

  next();
}

// ==========================================
// FARM-SPECIFIC AUTHORIZATION
// ==========================================

// Example:
// permit("OWNER", "MANAGER")
//
// Calling permit() without roles allows any active farm member.
export const permit = (...roles) =>
  async (req, res, next) => {
    const farmId = uuid.parse(req.params.farmId);

    const member = await db.farmMember.findFirst({
      where: {
        farmId,
        userId: req.user.id,

        ...activeMembership(),
      },
    });

    if (!member) {
      fail(403, "Farm access denied");
    }

    if (roles.length && !roles.includes(member.role)) {
      fail(403, "Insufficient permissions");
    }

    req.farmId = farmId;
    req.member = member;

    next();
  };

// Never expose password hashes or PIN hashes in API responses.
export function safeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    phoneVerifiedAt: user.phoneVerifiedAt,
  };
}

// ==========================================
// CENTRALIZED ERROR HANDLING
// ==========================================

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  // Zod validation failure.
  if (err instanceof z.ZodError) {
    return res.status(400).json({
      message: "Invalid input",
      details: err.issues,
    });
  }

  // Prisma unique constraint violation.
  if (err.code === "P2002") {
    return res.status(409).json({
      message: "Record already exists",
    });
  }

  // Prisma record not found.
  if (err.code === "P2025") {
    return res.status(404).json({
      message: "Record not found",
    });
  }

  // Concurrent database transaction conflict.
  if (err.code === "P2034") {
    return res.status(409).json({
      message: "Concurrent update; retry the request",
    });
  }

  // Multer file size validation.
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({
      message: "Maximum upload size is 5 MB",
    });
  }

  if (err.name === "MulterError") {
    return res.status(400).json({
      message: "Invalid file upload",
    });
  }

  const status =
    Number.isInteger(err.status) &&
    err.status >= 400 &&
    err.status <= 599
      ? err.status
      : 500;

  // Log sanitized diagnostic information.
  if (status >= 500) {
    console.error("Backend error", err.name, err.code || status);

    Sentry.captureException(
      new Error(`Zizifarm backend error: ${status}`)
    );
  }

  // Avoid exposing stack traces or provider credentials.
  res.status(status).json({
    message:
      status >= 500
        ? "Service temporarily unavailable"
        : err.message,
  });
}