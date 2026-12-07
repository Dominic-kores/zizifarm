import {
  beforeAll,
  afterAll,
  test,
  expect,
} from "@jest/globals";

import Stripe from "stripe";

import request from "supertest";

import app from "../src/app.js";

const webhookSecret =
  "whsec_local_signature_testing_only";

const original = {
  enabled: process.env.STRIPE_ENABLED,

  key: process.env.STRIPE_SECRET_KEY,

  secret: process.env.STRIPE_WEBHOOK_SECRET,
};

beforeAll(() => {
  // These dummy credentials are used solely for
  // local webhook signature generation and verification.
  process.env.STRIPE_ENABLED = "true";

  process.env.STRIPE_SECRET_KEY =
    "sk_test_local_signature_testing_only";

  process.env.STRIPE_WEBHOOK_SECRET =
    webhookSecret;
});

afterAll(() => {
  for (const [name, value] of [
    ["STRIPE_ENABLED", original.enabled],
    ["STRIPE_SECRET_KEY", original.key],
    ["STRIPE_WEBHOOK_SECRET", original.secret],
  ]) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
});

test("Accept a correctly signed Stripe webhook", async () => {
  const payload = JSON.stringify({
    id: "evt_local_test",

    type: "unhandled.test.event",

    livemode: false,

    data: {
      object: {},
    },
  });

  const stripe = new Stripe(
    "sk_test_local_signature_testing_only"
  );

  // Generate a legitimate signature using Stripe's SDK.
  const signature =
    stripe.webhooks.generateTestHeaderString({
      payload,

      secret: webhookSecret,
    });

  const response = await request(app)
    .post("/api/payments/stripe/webhook")
    .set("Content-Type", "application/json")
    .set("Stripe-Signature", signature)
    .send(payload);

  expect(response.status).toBe(200);
});

test("Reject a forged Stripe webhook signature", async () => {
  const response = await request(app)
    .post("/api/payments/stripe/webhook")
    .set("Content-Type", "application/json")
    .set("Stripe-Signature", "invalid-signature")
    .send("{}");

  expect(response.status).toBe(400);
});