import { db } from "../config/db.js";

import { fail } from "../middleware/security.js";

import {
  initiateMpesa,
  queryMpesa,
} from "./mpesa.js";

import {
  initiateStripe,
  retrieveStripe,
} from "./stripe.js";

import {
  samePayment,
  stripeMatches,
  mpesaMatches,
  creditPayment,
} from "./paymentRules.js";

// Dependency injection:
//
// Tests can replace these functions with mocked providers.
// This prevents automated tests contacting real payment APIs.
export const gateways = {
  initiateMpesa,
  queryMpesa,
  initiateStripe,
  retrieveStripe,
};

// ==========================================
// CREATE A PAYMENT REQUEST
// ==========================================

export async function createPayment(req, input) {
  const enabled =
    input.provider === "MPESA"
      ? process.env.MPESA_ENABLED === "true"
      : process.env.STRIPE_ENABLED === "true";

  if (!enabled) {
    fail(503, "Payment provider unavailable");
  }

  if (
    input.provider === "MPESA" &&
    input.amountMinor % 100 !== 0
  ) {
    fail(400, "M-Pesa requires whole shillings");
  }

  const where = {
    farmId_idempotencyKey: {
      farmId: req.farmId,

      idempotencyKey: input.idempotencyKey,
    },
  };

  // Check whether this request has already been submitted.
  let existing = await db.payment.findUnique({ where });

  if (existing) {
    if (!samePayment(existing, input)) {
      fail(409, "Idempotency key already used");
    }

    // Return the existing payment instead of charging again.
    return existing;
  }

  let payment;

  try {
    // Persist the payment before contacting the provider.
    payment = await db.payment.create({
      data: {
        ...input,

        farmId: req.farmId,

        requestedBy: req.user.id,

        status: "INITIATING",
      },
    });
  } catch (error) {
    // Two concurrent requests may use the same key.
    if (error.code !== "P2002") {
      throw error;
    }

    existing = await db.payment.findUnique({ where });

    if (!existing || !samePayment(existing, input)) {
      fail(409, "Idempotency key conflict");
    }

    return existing;
  }

  try {
    let data;

    // --------------------------------------
    // STRIPE CHECKOUT
    // --------------------------------------

    if (payment.provider === "STRIPE") {
      const session = await gateways.initiateStripe(payment);

      if (!session.id || !session.url) {
        throw new Error("Invalid Stripe Checkout response");
      }

      data = {
        providerId: session.id,

        checkoutUrl: session.url,

        status: "PENDING",
      };
    }

    // --------------------------------------
    // M-PESA STK PUSH
    // --------------------------------------

    else {
      const result = await gateways.initiateMpesa(payment);

      if (
        String(result.ResponseCode) !== "0" ||
        !result.CheckoutRequestID ||
        !result.MerchantRequestID
      ) {
        throw new Error("Daraja acceptance not established");
      }

      data = {
        providerId: result.CheckoutRequestID,

        merchantRequestId: result.MerchantRequestID,

        status: "PENDING",
      };
    }

    // A webhook may have already completed reconciliation.
    // Never overwrite a payment that has succeeded.
    await db.payment.updateMany({
      where: {
        id: payment.id,

        status: "INITIATING",
      },

      data,
    });
  } catch {
    // Network failure does not necessarily mean payment failure.
    // Never issue another STK request automatically.
    await db.payment.updateMany({
      where: {
        id: payment.id,

        status: "INITIATING",
      },

      data: {
        status: "UNKNOWN",
      },
    });
  }

  return db.payment.findUnique({
    where: {
      id: payment.id,
    },
  });
}

// ==========================================
// SHARED DATABASE CREDIT
// ==========================================

// Retry only the database operation.
// This does not send another payment request.
async function commitVerifiedPayment(payment, providerId) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        const credited = await creditPayment(
          tx,
          payment,
          providerId
        );

        return {
          credited,

          payment: await tx.payment.findUnique({
            where: {
              id: payment.id,
            },
          }),
        };
      }, {
        isolationLevel: "Serializable",
      });
    } catch (error) {
      if (
        error.code !== "P2034" ||
        attempt === 2
      ) {
        throw error;
      }
    }
  }
}

// ==========================================
// VERIFY PAYMENT WITH ITS PROVIDER
// ==========================================

// stripeSessionId optionally comes from a signed webhook.
// It helps recover a payment whose session ID was not saved
// before a network failure.
export async function reconcilePayment(
  paymentId,
  stripeSessionId = null
) {
  const payment = await db.payment.findUnique({
    where: {
      id: paymentId,
    },
  });

  if (!payment) {
    fail(404, "Payment not found");
  }

  if (payment.status === "SUCCEEDED") {
    return {
      payment,
      credited: false,
    };
  }

  const providerId =
    payment.providerId ||
    (
      payment.provider === "STRIPE"
        ? stripeSessionId
        : null
    );

  // Without a provider reference, verification is unavailable.
  if (!providerId) {
    return {
      payment,
      credited: false,
    };
  }

  let verified = false;

  // --------------------------------------
  // STRIPE VERIFICATION
  // --------------------------------------

  if (payment.provider === "STRIPE") {
    const session = await gateways.retrieveStripe(
      providerId
    );

    verified = stripeMatches(payment, session);

    // Mark an expired, already-correlated session as failed.
    if (
      !verified &&
      payment.providerId === session.id &&
      session.status === "expired"
    ) {
      await db.payment.updateMany({
        where: {
          id: payment.id,

          status: {
            not: "SUCCEEDED",
          },
        },

        data: {
          status: "FAILED",
        },
      });
    }
  }

  // --------------------------------------
  // M-PESA VERIFICATION
  // --------------------------------------

  else {
    const result = await gateways.queryMpesa(
      providerId
    );

    verified = mpesaMatches(payment, result);

    // Record Safaricom's answer (no credentials or phone numbers).
    console.log(
      "M-Pesa status query",
      payment.id,
      "ResultCode:", result.ResultCode,
      "ResultDesc:", result.ResultDesc
    );

    // Recognized unsuccessful outcomes.
    // Other responses remain unresolved rather than
    // incorrectly marking payment as successful.
    if (
      !verified &&
      result.CheckoutRequestID === providerId &&
      (
        !payment.merchantRequestId ||
        result.MerchantRequestID === payment.merchantRequestId
      ) &&
      ["1032", "1037", "1"].includes(
        String(result.ResultCode)
      )
    ) {
      await db.payment.updateMany({
        where: {
          id: payment.id,

          status: {
            not: "SUCCEEDED",
          },
        },

        data: {
          status: "FAILED",
        },
      });
    }
  }

  if (!verified) {
    return {
      payment: await db.payment.findUnique({
        where: {
          id: payment.id,
        },
      }),

      credited: false,
    };
  }

  // Only independently verified payments reach the ledger.
  return commitVerifiedPayment(
    payment,
    providerId
  );
}