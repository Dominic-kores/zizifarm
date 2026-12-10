import express from "express";

import cors from "cors";

import helmet from "helmet";

import morgan from "morgan";

import rateLimit from "express-rate-limit";

import { db } from "./config/db.js";
import { env } from "./config/env.js";

// Import authentication and error middleware.
import {
  authenticate,
  permit,
  errorHandler,
} from "./middleware/security.js";

// Import application routes.
import authRoutes from "./routes/auth.js";
import farmRoutes from "./routes/farms.js";

import animalRoutes from "./routes/animals.js";
import groupRoutes from "./routes/groups.js";
import feedRoutes from "./routes/feeds.js";

import ownerRoutes from "./routes/owner.js";

import financeRoutes from "./routes/finance.js";

import paymentRoutes, {
  stripeWebhook,
  mpesaCallback,
} from "./routes/payments.js";

import aiRoutes from "./routes/ai.js";
import reportRoutes from "./routes/reports.js";

import {
  farmSummary,
} from "./services/summary.js";

const app = express();

// ==========================================
// 1. GLOBAL APPLICATION CONFIGURATION
// ==========================================

// Configure trusted reverse proxies when deployed.
app.set("trust proxy", env.TRUST_PROXY);

// Reduce unnecessary server identification.
app.disable("x-powered-by");

// Add secure HTTP headers.
app.use(helmet());

// Only allow the configured frontend origin.
app.use(cors({
  origin: env.CLIENT_URL,

  methods: [
    "GET",
    "POST",
    "PATCH",
    "DELETE",
    "OPTIONS",
  ],

  allowedHeaders: [
    "Authorization",
    "Content-Type",
  ],

  exposedHeaders: [
    "Content-Disposition",
  ],
}));

// Log useful diagnostic information without URLs,
// because callback URLs contain a secret.
if (env.NODE_ENV === "development") {
  app.use(
    morgan(":method :status :response-time ms")
  );
}

// Prevent caching sensitive API responses.
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");

  next();
});

// ==========================================
// 2. STRIPE WEBHOOK
// ==========================================

// IMPORTANT:
// Register this endpoint BEFORE express.json().
//
// Stripe must verify the signature against
// the original raw HTTP request bytes.
app.post(
  "/api/payments/stripe/webhook",

  express.raw({
    type: "application/json",

    limit: "1mb",
  }),

  stripeWebhook
);

// ==========================================
// 3. JSON BODY PARSER
// ==========================================

// Parse ordinary JSON requests after Stripe webhook.
app.use(express.json({
  limit: "100kb",
}));

// ==========================================
// 4. M-PESA CALLBACK
// ==========================================

// Daraja callbacks require no farmer JWT.
// They use callback-secret validation and provider verification.
app.post(
  "/api/payments/mpesa/callback/:secret/:paymentId",

  rateLimit({
    windowMs: 60000,

    limit: 120,
  }),

  mpesaCallback
);

// ==========================================
// 5. GENERAL API RATE LIMIT
// ==========================================

// Keep automated integration tests independent
// of shared IP-based rate limits.
if (env.NODE_ENV !== "test") {
  app.use(
    "/api",

    rateLimit({
      windowMs: 60000,

      limit: 120,

      standardHeaders: true,

      legacyHeaders: false,
    })
  );
}

// ==========================================
// 6. ROOT AND HEALTH ENDPOINTS
// ==========================================

app.get("/", (req, res) => {
  res.json({
    name: "Zizifarm API",

    version: "3.1.0",

    description:
      "AI-powered livestock and poultry management",
  });
});

app.get("/api/health", async (req, res) => {
  // Confirm that PostgreSQL is reachable.
  await db.$queryRaw`SELECT 1`;

  res.json({
    status: "OK",

    database: "connected",

    mpesa: env.MPESA_ENV,

    stripe: env.STRIPE_MODE,

    demoTools: env.DEMO_TOOLS_ENABLED === "true",

    aiModel: env.ANTHROPIC_MODEL,

    integrations: {
      mpesa:
        process.env.MPESA_ENABLED === "true",

      stripe:
        process.env.STRIPE_ENABLED === "true",

      ai:
        Boolean(process.env.ANTHROPIC_API_KEY),
    },
  });
});

// ==========================================
// 7. AUTHENTICATION ROUTES
// ==========================================

app.use(
  "/api/auth",

  authRoutes
);

// ==========================================
// 8. FARM DASHBOARD
// ==========================================

app.get(
  "/api/farms/:farmId/dashboard",

  authenticate,

  permit("OWNER", "MANAGER"),

  async (req, res) => {
    const summary = await farmSummary(
      req.farmId
    );

    res.json(summary);
  }
);

// ==========================================
// 9. LIVESTOCK MANAGEMENT
// ==========================================

app.use(
  "/api/farms/:farmId/animals",

  animalRoutes
);

app.use(
  "/api/farms/:farmId/groups",

  groupRoutes
);

app.use(
  "/api/farms/:farmId/feeds",

  feedRoutes
);

// ==========================================
// 10. REMOTE OWNER MODE
// ==========================================

app.use(
  "/api/farms/:farmId/owner",

  ownerRoutes
);

// ==========================================
// 11. FINANCE AND CUSTOMER PAYMENTS
// ==========================================

app.use(
  "/api/farms/:farmId/finance",

  financeRoutes
);

app.use(
  "/api/farms/:farmId/payments",

  paymentRoutes
);

// ==========================================
// 12. AI AND REPORTING
// ==========================================

app.use(
  "/api/farms/:farmId/ai",

  aiRoutes
);

app.use(
  "/api/farms/:farmId/reports",

  reportRoutes
);

// ==========================================
// 13. GENERAL FARM MANAGEMENT
// ==========================================

// Mount broader farm routes after specific farm modules.
app.use(
  "/api/farms",

  farmRoutes
);

// ==========================================
// 14. UNKNOWN ENDPOINTS
// ==========================================

app.use((req, res) => {
  res.status(404).json({
    message: "API endpoint not found",
  });
});

// ==========================================
// 15. CENTRALIZED ERROR MIDDLEWARE
// ==========================================

// Error middleware must be registered last.
app.use(errorHandler);

// Export Express separately from the listening server.
// This allows Supertest to test the API directly.
export default app;