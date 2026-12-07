import { Router } from "express";

import { z } from "zod";

import rateLimit from "express-rate-limit";

import { db } from "../config/db.js";

import { runAi } from "../services/ai.js";

import {
  authenticate,
  permit,
  body,
} from "../middleware/security.js";

const router = Router({
  mergeParams: true,
});

router.use(authenticate);

const leaders = [
  "OWNER",
  "MANAGER",
];

const staff = [
  ...leaders,
  "WORKER",
];

// Limit AI consumption and protect against excessive costs.
const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,

  limit: 15,

  keyGenerator: (req) => req.user.id,
});

// Validate all incoming AI prompts.
const promptSchema = z.object({
  prompt: z.string()
    .trim()
    .min(1)
    .max(2000),

  // Language Zizi Assistant replies in: English or Kiswahili.
  language: z.enum(["en", "sw"]).default("en"),
});

// ==========================================
// 1. AI FARM ASSISTANT
// ==========================================

router.post(
  "/chat",

  permit(...leaders),

  aiLimiter,

  body(promptSchema),

  async (req, res) => {
    const insight = await runAi(
      req,

      "CHAT",

      req.input.prompt
    );

    res.status(201).json(insight);
  }
);

// ==========================================
// 2. NATURAL-LANGUAGE SMART RECORDS
// ==========================================

router.post(
  "/extract",

  permit(...staff),

  aiLimiter,

  body(promptSchema),

  async (req, res) => {
    const insight = await runAi(
      req,

      "DRAFT",

      req.input.prompt
    );

    res.status(201).json(insight);
  }
);

// ==========================================
// 3. GENERATE FARM PERFORMANCE REPORT
// ==========================================

router.post(
  "/report",

  permit(...leaders),

  aiLimiter,

  body(promptSchema),

  async (req, res) => {
    const insight = await runAi(
      req,

      "REPORT",

      req.input.prompt
    );

    res.status(201).json(insight);
  }
);

// ==========================================
// 4. RETRIEVE SAVED AI INSIGHTS
// ==========================================

router.get(
  "/insights",

  permit(...staff),

  async (req, res) => {
    const insights = await db.aiInsight.findMany({
      where: {
        farmId: req.farmId,

        userId: req.user.id,

        // A worker who was previously a manager
        // must not retain access to old financial reports.
        ...(req.member.role === "WORKER"
          ? { kind: "DRAFT" }
          : {}),
      },

      orderBy: {
        createdAt: "desc",
      },

      take: 50,
    });

    res.json(insights);
  }
);

export default router;