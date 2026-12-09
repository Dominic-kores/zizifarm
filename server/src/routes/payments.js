import { Router } from "express";
import { z } from "zod";

import rateLimit from "express-rate-limit";

import { timingSafeEqual } from "node:crypto";

import { db } from "../config/db.js";
import { env } from "../config/env.js";

import { activity } from "../services/activity.js";
import { financeAlerts } from "../services/financeTrends.js";

import {
  authenticate,
  permit,
  body,
  fail,
  uuid,
  phoneSchema,
  moneySchema,
} from "../middleware/security.js";

import {
  createPayment,
  reconcilePayment,
} from "../services/payment.js";

import {
  verifyStripeWebhook,
} from "../services/stripe.js";

const router = Router({ mergeParams: true });

router.use(authenticate);

const leaders = ["OWNER", "MANAGER"];

// Limit payment initiation and verification requests.
const paymentLimiter = rateLimit({
  windowMs: 60000,
  limit: 15,

  keyGenerator: (req) => req.user.id,
});

// Both providers accept the same basic information.
const commonSchema = {
  amount: moneySchema,

  description: z.string()
    .trim()
    .min(1)
    .max(200),

  idempotencyKey: uuid,
};

// ==========================================
// INITIATE M-PESA PAYMENT
// ==========================================

router.post(
  "/mpesa",

  permit(...leaders),

  paymentLimiter,

  body(z.object({
    ...commonSchema,
    phone: phoneSchema,
  })),

  async (req, res) => {
    const {
      amount,
      ...input
    } = req.input;

    // Application-specific per-payment limit (KES 150,000).
    if (amount > 15000000) {
      fail(400, "M-Pesa amount exceeds application limit");
    }

    const payment = await createPayment(req, {
      ...input,

      provider: "MPESA",

      amountMinor: amount,
    });

    res.status(202).json(payment);
  }
);

// ==========================================
// INITIATE STRIPE CHECKOUT
// ==========================================

router.post(
  "/stripe",

  permit(...leaders),

  paymentLimiter,

  body(z.object(commonSchema)),

  async (req, res) => {
    const {
      amount,
      ...input
    } = req.input;

    const payment = await createPayment(req, {
      ...input,

      provider: "STRIPE",

      amountMinor: amount,
    });

    res.status(202).json(payment);
  }
);

// ==========================================
// LIST FARM PAYMENTS
// ==========================================

router.get(
  "/",

  permit(...leaders),

  async (req, res) => {
    const payments = await db.payment.findMany({
      where: {
        farmId: req.farmId,
      },

      orderBy: {
        createdAt: "desc",
      },

      take: 100,
    });

    res.json(payments);
  }
);

// Find a payment belonging to the authorized farm.
async function findPayment(req) {
  const payment = await db.payment.findFirst({
    where: {
      id: uuid.parse(req.params.id),

      farmId: req.farmId,
    },
  });

  if (!payment) {
    fail(404, "Payment not found");
  }

  return payment;
}

// ==========================================
// GET ONE PAYMENT STATUS
// ==========================================

router.get(
  "/:id",

  permit(...leaders),

  async (req, res) => {
    res.json(await findPayment(req));
  }
);

// ==========================================
// MANUAL PROVIDER VERIFICATION
// ==========================================

router.post(
  "/:id/verify",

  permit(...leaders),

  paymentLimiter,

  async (req, res) => {
    const payment = await findPayment(req);

    const result = await reconcilePayment(
      payment.id
    );

    if (result.credited) {
      await activity(
        req,
        `${payment.provider} payment verified`
      );

      await financeAlerts(req);
    }

    res.json(result.payment);
  }
);

// ==========================================
// STRIPE WEBHOOK HANDLER
// ==========================================

// This endpoint does not use farmer JWT authentication.
// Stripe authenticates the event using its webhook signature.
export async function stripeWebhook(req, res) {
  let event;

  try {
    event = verifyStripeWebhook(
      req.body,

      req.headers["stripe-signature"]
    );
  } catch (error) {
    return res.status(
      error.status === 503 ? 503 : 400
    ).json({
      message: "Stripe webhook unavailable or invalid",
    });
  }

  // Only process events from the configured Stripe mode.
  if (event.livemode !== (env.STRIPE_MODE === "live")) {
    return res.status(400).json({
      message: "Stripe event mode does not match configuration",
    });
  }

  const supportedEvents = [
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.expired",
  ];

  if (!supportedEvents.includes(event.type)) {
    return res.json({
      received: true,
    });
  }

  const session = event.data.object;

  let payment = await db.payment.findFirst({
    where: {
      provider: "STRIPE",
      providerId: session.id,
    },
  });

  // Recover correlation when a signed webhook arrives
  // before the initiating HTTP request has saved its session ID.
  if (!payment && session.metadata?.paymentId) {
    const parsed = uuid.safeParse(
      session.metadata.paymentId
    );

    if (parsed.success) {
      payment = await db.payment.findFirst({
        where: {
          id: parsed.data,

          provider: "STRIPE",

          farmId: session.metadata.farmId,

          providerId: null,
        },
      });
    }
  }

  if (payment) {
    // Independently retrieve the actual Stripe session.
    const result = await reconcilePayment(
      payment.id,
      session.id
    );

    if (result.credited) {
      req.farmId = payment.farmId;

      await activity(
        req,
        "Stripe test payment verified"
      );

      await financeAlerts(req);
    }
  }

  res.json({
    received: true,
  });
}

// ==========================================
// M-PESA CALLBACK SECRET VALIDATION
// ==========================================

function validCallbackSecret(received) {
  const provided = Buffer.from(
    received || ""
  );

  const expected = Buffer.from(
    process.env.MPESA_CALLBACK_SECRET || ""
  );

  // Timing-safe comparison of equal-length secrets.
  return (
    expected.length >= 32 &&
    provided.length === expected.length &&
    timingSafeEqual(provided, expected)
  );
}

// ==========================================
// M-PESA CALLBACK HANDLER
// ==========================================

export async function mpesaCallback(req, res) {
  if (
    process.env.MPESA_ENABLED !== "true" ||
    !validCallbackSecret(req.params.secret)
  ) {
    return res.sendStatus(404);
  }

  const paymentId = uuid.parse(
    req.params.paymentId
  );

  // Validate the expected Daraja callback structure.
  const callback = z.object({
    MerchantRequestID: z.string(),

    CheckoutRequestID: z.string(),

    ResultCode: z.number().int(),

    CallbackMetadata: z.object({
      Item: z.array(z.object({
        Name: z.string(),

        Value: z.union([
          z.string(),
          z.number(),
        ]).optional(),
      })),
    }).optional(),
  }).parse(req.body?.Body?.stkCallback);

  console.log(
    "M-Pesa callback received",
    paymentId,
    "ResultCode:", callback.ResultCode
  );

  const payment = await db.payment.findFirst({
    where: {
      id: paymentId,
      provider: "MPESA",
    },
  });

  // Require the original request references to match.
  // Do not trust an unknown callback reference.
  if (
    !payment ||
    payment.providerId !== callback.CheckoutRequestID ||
    payment.merchantRequestId !== callback.MerchantRequestID
  ) {
    return res.status(409).json({
      message: "Payment correlation unavailable",
    });
  }

  const metadata = Object.fromEntries(
    (callback.CallbackMetadata?.Item || [])
      .map((item) => [
        item.Name,
        item.Value,
      ])
  );

  // Validate metadata when it is supplied.
  if (
    metadata.Amount !== undefined &&
    Number(metadata.Amount) !== payment.amountMinor / 100
  ) {
    return res.status(400).json({
      message: "Callback amount mismatch",
    });
  }

  if (
    metadata.PhoneNumber !== undefined &&
    String(metadata.PhoneNumber) !== payment.phone.replace("+", "")
  ) {
    return res.status(400).json({
      message: "Callback phone mismatch",
    });
  }

  // The callback is not independently signed.
  // Confirm the outcome through authenticated Daraja query.
  const result = await reconcilePayment(
    payment.id
  );

  if (result.credited) {
    req.farmId = payment.farmId;

    await activity(
      req,
      "M-Pesa payment verified"
    );

    await financeAlerts(req);
  }

  // Save optional receipt metadata only after verification.
  // It remains callback-reported information, not separate
  // cryptographic proof of settlement.
  if (
    result.payment.status === "SUCCEEDED" &&
    typeof metadata.MpesaReceiptNumber === "string" &&
    /^[A-Za-z0-9]{5,30}$/.test(metadata.MpesaReceiptNumber)
  ) {
    await db.payment.updateMany({
      where: {
        id: payment.id,
        receiptNumber: null,
      },

      data: {
        receiptNumber: metadata.MpesaReceiptNumber,
      },
    }).catch((error) => {
      // Duplicate receipt metadata does not duplicate income.
      console.error(
        "Receipt metadata not saved",
        error.code
      );
    });
  }

  res.json({
    ResultCode: 0,

    ResultDesc: "Callback received",
  });
}

export default router;