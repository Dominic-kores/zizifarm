import Stripe from "stripe";

import { env } from "../config/env.js";

import { fail } from "../middleware/security.js";

// ==========================================
// INITIALIZE STRIPE CLIENT
// ==========================================

export function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY;

  // Restrict the capstone to Stripe test-mode credentials.
  if (
    process.env.STRIPE_ENABLED !== "true" ||
    !key?.startsWith("sk_test_")
  ) {
    fail(503, "Stripe test mode unavailable");
  }

  return new Stripe(key, {
    timeout: 15000,

    // Stripe's SDK can retry certain network errors safely
    // when a stable idempotency key is supplied.
    maxNetworkRetries: 1,
  });
}

// ==========================================
// CREATE HOSTED CHECKOUT SESSION
// ==========================================

export function initiateStripe(payment) {
  return stripeClient().checkout.sessions.create(
    {
      mode: "payment",

      payment_method_types: ["card"],

      // Keep the agreed Kenyan shilling currency.
      adaptive_pricing: {
        enabled: false,
      },

      line_items: [
        {
          price_data: {
            currency: "kes",

            // Stripe expects integer minor units.
            unit_amount: payment.amountMinor,

            product_data: {
              name: payment.description,
            },
          },

          quantity: 1,
        },
      ],

      // Link Checkout to the original Zizifarm payment.
      metadata: {
        paymentId: payment.id,

        farmId: payment.farmId,
      },

      client_reference_id: payment.id,

      // These redirects are for user experience only.
      // They do not prove that payment has succeeded.
      success_url:
        `${env.CLIENT_URL}/payments?checkout=returned`,

      cancel_url:
        `${env.CLIENT_URL}/payments?checkout=cancelled`,
    },

    {
      // Repeated creation attempts reuse the same provider key.
      idempotencyKey: `zizifarm-${payment.id}`,
    }
  );
}

// ==========================================
// RETRIEVE CHECKOUT STATUS
// ==========================================

export function retrieveStripe(sessionId) {
  return stripeClient()
    .checkout.sessions.retrieve(sessionId);
}

// ==========================================
// VERIFY STRIPE WEBHOOK SIGNATURE
// ==========================================

export function verifyStripeWebhook(rawBody, signature) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!secret?.startsWith("whsec_")) {
    fail(503, "Stripe webhook not configured");
  }

  // Stripe needs the original raw HTTP request bytes.
  return stripeClient().webhooks.constructEvent(
    rawBody,
    signature,
    secret
  );
}