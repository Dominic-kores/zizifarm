import {
  beforeAll,
  afterAll,
  test,
  expect,
} from "@jest/globals";

import {
  randomUUID,
} from "node:crypto";

import request from "supertest";

import app from "../src/app.js";

import { db } from "../src/config/db.js";

import {
  createFixture,
  removeFixture,
} from "./fixtures.js";

let fixture;

let base;

beforeAll(async () => {
  fixture = await createFixture();

  base =
    `/api/farms/${fixture.farm.id}/reports`;
});

afterAll(async () => {
  try {
    if (fixture) {
      await removeFixture(fixture);
    }
  } finally {
    await db.$disconnect();
  }
});

// Convert a streamed HTTP response into a Buffer.
function binaryParser(response, callback) {
  const chunks = [];

  response.on("data", (chunk) => {
    chunks.push(chunk);
  });

  response.on("end", () => {
    callback(null, Buffer.concat(chunks));
  });

  response.on("error", callback);
}

// ==========================================
// VALID PDF GENERATION
// ==========================================

test("Owner downloads a valid farm PDF response", async () => {
  const response = await request(app)
    .get(`${base}/farm.pdf`)
    .set(
      "Authorization",

      `Bearer ${fixture.owner.token}`
    )
    .buffer(true)
    .parse(binaryParser);

  expect(response.status).toBe(200);

  expect(response.headers["content-type"])
    .toContain("application/pdf");

  // All PDF files begin with a PDF signature.
  expect(
    response.body.subarray(0, 4).toString()
  ).toBe("%PDF");

  expect(response.body.length)
    .toBeGreaterThan(100);
});

// ==========================================
// PRIVATE REPORT ACCESS
// ==========================================

test("Worker cannot download a financial statement", async () => {
  const response = await request(app)
    .get(`${base}/finance.pdf`)
    .set(
      "Authorization",

      `Bearer ${fixture.worker.token}`
    );

  expect(response.status).toBe(403);
});

// ==========================================
// PENDING PAYMENT RECEIPT RESTRICTION
// ==========================================

test("Pending payment cannot generate a receipt", async () => {
  const payment = await db.payment.create({
    data: {
      farmId: fixture.farm.id,

      provider: "STRIPE",

      status: "PENDING",

      amountMinor: 150000,

      description: "Pending test payment",

      requestedBy: fixture.owner.user.id,

      idempotencyKey: randomUUID(),
    },
  });

  const response = await request(app)
    .get(
      `${base}/receipts/${payment.id}.pdf`
    )
    .set(
      "Authorization",

      `Bearer ${fixture.owner.token}`
    );

  expect(response.status).toBe(404);
});