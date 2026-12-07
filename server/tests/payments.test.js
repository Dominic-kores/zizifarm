import {
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
  test,
  expect,
  jest,
} from "@jest/globals";

import {
  randomUUID,
} from "node:crypto";

import request from "supertest";

import app from "../src/app.js";

import { db } from "../src/config/db.js";

import {
  gateways,
} from "../src/services/payment.js";

import {
  createFixture,
  removeFixture,
} from "./fixtures.js";

let fixture;

let base;

const originalGateways = {
  ...gateways,
};

const originalMpesa =
  process.env.MPESA_ENABLED;

const originalStripe =
  process.env.STRIPE_ENABLED;

beforeAll(async () => {
  fixture = await createFixture();

  base = `/api/farms/${fixture.farm.id}/payments`;

  // Enable only mocked payment workflows.
  process.env.MPESA_ENABLED = "true";

  process.env.STRIPE_ENABLED = "true";
});

beforeEach(() => {
  // Fail closed if a test accidentally invokes
  // a provider that it has not explicitly mocked.
  for (const name of Object.keys(gateways)) {
    gateways[name] = jest.fn(async () => {
      throw new Error("Unexpected provider request");
    });
  }
});

afterEach(() => {
  Object.assign(
    gateways,

    originalGateways
  );
});

afterAll(async () => {
  process.env.MPESA_ENABLED =
    originalMpesa || "false";

  process.env.STRIPE_ENABLED =
    originalStripe || "false";

  try {
    if (fixture) {
      await removeFixture(fixture);
    }
  } finally {
    await db.$disconnect();
  }
});

function ownerRequest(method, endpoint) {
  return request(app)[method](endpoint)
    .set(
      "Authorization",

      `Bearer ${fixture.owner.token}`
    );
}

// ==========================================
// STRIPE PAYMENT RECONCILIATION
// ==========================================

test("Stripe payment creates exactly one income record", async () => {
  const sessionId =
    `cs_test_${randomUUID()}`;

  // Simulate Stripe accepting a Checkout request.
  gateways.initiateStripe.mockResolvedValue({
    id: sessionId,

    url: "https://checkout.stripe.com/test",
  });

  const created = await ownerRequest(
    "post",

    `${base}/stripe`
  ).send({
    amount: "1500.25",

    description: "Stripe egg sale",

    idempotencyKey: randomUUID(),
  });

  expect(created.status).toBe(202);

  expect(created.body.status)
    .toBe("PENDING");

  // Simulate independently retrieving a paid session.
  gateways.retrieveStripe.mockResolvedValue({
    id: sessionId,

    mode: "payment",

    livemode: false,

    payment_status: "paid",

    currency: "kes",

    amount_total: 150025,

    metadata: {
      paymentId: created.body.id,

      farmId: fixture.farm.id,
    },

    client_reference_id: created.body.id,
  });

  // Verify the same payment concurrently.
  const results = await Promise.all([
    ownerRequest(
      "post",

      `${base}/${created.body.id}/verify`
    ),

    ownerRequest(
      "post",

      `${base}/${created.body.id}/verify`
    ),
  ]);

  expect(
    results.every(
      (response) => response.status === 200
    )
  ).toBe(true);

  const transactions = await db.transaction.findMany({
    where: {
      paymentId: created.body.id,
    },
  });

  expect(transactions).toHaveLength(1);

  expect(transactions[0].amountMinor)
    .toBe(150025);

  expect(transactions[0].method)
    .toBe("STRIPE");
});

// ==========================================
// M-PESA PAYMENT RECONCILIATION
// ==========================================

test("M-Pesa verifies and records one income transaction", async () => {
  const checkoutId =
    `checkout-${randomUUID()}`;

  const merchantId =
    `merchant-${randomUUID()}`;

  gateways.initiateMpesa.mockResolvedValue({
    ResponseCode: "0",

    CheckoutRequestID: checkoutId,

    MerchantRequestID: merchantId,
  });

  const created = await ownerRequest(
    "post",

    `${base}/mpesa`
  ).send({
    phone: "0712345678",

    amount: "1200",

    description: "M-Pesa milk sale",

    idempotencyKey: randomUUID(),
  });

  expect(created.status).toBe(202);

  gateways.queryMpesa.mockResolvedValue({
    ResponseCode: "0",

    ResultCode: "0",

    CheckoutRequestID: checkoutId,

    MerchantRequestID: merchantId,
  });

  const verified = await ownerRequest(
    "post",

    `${base}/${created.body.id}/verify`
  );

  expect(verified.status).toBe(200);

  expect(verified.body.status)
    .toBe("SUCCEEDED");

  // Repeated verification must remain idempotent.
  await ownerRequest(
    "post",

    `${base}/${created.body.id}/verify`
  );

  const count = await db.transaction.count({
    where: {
      paymentId: created.body.id,
    },
  });

  expect(count).toBe(1);
});

// ==========================================
// IDEMPOTENCY TEST
// ==========================================

test("Repeated payment initiation uses the original request", async () => {
  gateways.initiateStripe.mockResolvedValue({
    id: `cs_test_${randomUUID()}`,

    url: "https://checkout.stripe.com/test",
  });

  const payload = {
    amount: "2000",

    description: "Goat sale",

    idempotencyKey: randomUUID(),
  };

  const first = await ownerRequest(
    "post",

    `${base}/stripe`
  ).send(payload);

  const second = await ownerRequest(
    "post",

    `${base}/stripe`
  ).send(payload);

  expect(first.status).toBe(202);

  expect(second.status).toBe(202);

  expect(second.body.id).toBe(first.body.id);

  expect(gateways.initiateStripe)
    .toHaveBeenCalledTimes(1);

  // Reuse of the same key for a different amount is rejected.
  const conflict = await ownerRequest(
    "post",

    `${base}/stripe`
  ).send({
    ...payload,

    amount: "3000",
  });

  expect(conflict.status).toBe(409);
});

// ==========================================
// UNKNOWN PAYMENT OUTCOME
// ==========================================

test("M-Pesa timeout does not create automatic duplicate charges", async () => {
  gateways.initiateMpesa.mockRejectedValue(
    new Error("Simulated network timeout")
  );

  const payload = {
    phone: "0712345678",

    amount: "500",

    description: "Milk purchase",

    idempotencyKey: randomUUID(),
  };

  const response = await ownerRequest(
    "post",

    `${base}/mpesa`
  ).send(payload);

  expect(response.status).toBe(202);

  expect(response.body.status)
    .toBe("UNKNOWN");

  const repeated = await ownerRequest(
    "post",

    `${base}/mpesa`
  ).send(payload);

  expect(repeated.body.id)
    .toBe(response.body.id);

  expect(gateways.initiateMpesa)
    .toHaveBeenCalledTimes(1);

  const transactions = await db.transaction.count({
    where: {
      paymentId: response.body.id,
    },
  });

  expect(transactions).toBe(0);
});

// ==========================================
// INVALID CALLBACK
// ==========================================

test("Reject an invalid M-Pesa callback secret", async () => {
  const response = await request(app)
    .post(
      `/api/payments/mpesa/callback/invalid/${randomUUID()}`
    )
    .send({});

  expect(response.status).toBe(404);
});