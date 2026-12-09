import { Router } from "express";
import { z } from "zod";

import { db } from "../config/db.js";

import { activity } from "../services/activity.js";

import {
  financialSummary,
} from "../services/finance.js";

import { financeAlerts } from "../services/financeTrends.js";

import {
  authenticate,
  permit,
  body,
  fail,
  uuid,
  moneySchema,
} from "../middleware/security.js";

const router = Router({ mergeParams: true });

router.use(authenticate);

const leaders = ["OWNER", "MANAGER"];

const text = z.string().trim().min(1).max(500);

// ==========================================
// RECORD MANUAL INCOME OR EXPENDITURE
// ==========================================

router.post(
  "/transactions",

  permit("OWNER"),

  body(z.object({
    type: z.enum([
      "INCOME",
      "EXPENSE",
    ]),

    // Provider collections are recorded automatically.
    // Manual entries cannot pretend to be verified payments.
    method: z.enum([
      "CASH",
      "BANK",
      "OTHER",
    ]),

    amount: moneySchema,

    category: text,

    description: text,

    reference: z.string().max(100).optional(),
  })),

  async (req, res) => {
    const {
      amount,
      ...input
    } = req.input;

    const transaction = await db.transaction.create({
      data: {
        ...input,

        amountMinor: amount,

        farmId: req.farmId,

        recordedBy: req.user.id,
      },
    });

    await activity(
      req,
      "Financial transaction recorded"
    );

    await financeAlerts(req);

    res.status(201).json(transaction);
  }
);

// ==========================================
// RECORD A COMPLETED EXTERNAL EXPENSE PAYMENT
// ==========================================

router.post(
  "/expenses/:id/record-payment",

  permit("OWNER"),

  body(z.object({
    method: z.enum([
      "CASH",
      "BANK",
      "MPESA",
      "STRIPE",
      "OTHER",
    ]),

    reference: z.string()
      .trim()
      .min(1)
      .max(100),
  })),

  async (req, res) => {
    const transaction = await db.$transaction(async (tx) => {
      // Ensure the expense belongs to this farm
      // and has already been approved.
      const expense = await tx.expenseRequest.findFirst({
        where: {
          id: uuid.parse(req.params.id),

          farmId: req.farmId,

          status: "APPROVED",
        },
      });

      if (!expense) {
        fail(404, "Approved expense not found");
      }

      // The unique expenseId prevents duplicate recording.
      return tx.transaction.create({
        data: {
          farmId: req.farmId,

          expenseId: expense.id,

          type: "EXPENSE",

          method: req.input.method,

          amountMinor: expense.amountMinor,

          category: "Operational expense",

          description: expense.description,

          reference: req.input.reference,

          recordedBy: req.user.id,
        },
      });
    }, {
      isolationLevel: "Serializable",
    });

    await activity(req, "Expense payment recorded");

    await financeAlerts(req);

    res.status(201).json(transaction);
  }
);

// ==========================================
// FINANCIAL TRANSACTION HISTORY
// ==========================================

router.get(
  "/transactions",

  permit(...leaders),

  async (req, res) => {
    const query = z.object({
      type: z.enum([
        "INCOME",
        "EXPENSE",
      ]).optional(),

      page: z.coerce.number()
        .int()
        .min(1)
        .max(10000)
        .default(1),
    }).parse(req.query);

    const where = {
      farmId: req.farmId,

      ...(query.type
        ? { type: query.type }
        : {}),
    };

    const [items, total] = await db.$transaction([
      db.transaction.findMany({
        where,

        skip: (query.page - 1) * 20,

        take: 20,

        orderBy: [
          { recordedAt: "desc" },
          { id: "desc" },
        ],
      }),

      db.transaction.count({ where }),
    ]);

    res.json({
      items,
      total,
      page: query.page,
    });
  }
);

// ==========================================
// FINANCIAL SUMMARY
// ==========================================

router.get(
  "/summary",

  permit(...leaders),

  async (req, res) => {
    const summary = await financialSummary(
      req.farmId
    );

    res.json(summary);
  }
);

export default router;