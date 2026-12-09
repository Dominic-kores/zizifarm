import {
  beforeAll,
  afterAll,
  describe,
  test,
  expect,
} from "@jest/globals";

import request from "supertest";

import app from "../src/app.js";

import { db } from "../src/config/db.js";

import { prepareFinanceDraft } from "../src/services/financeDraft.js";

import {
  financeAlerts,
  trendAlerts,
} from "../src/services/financeTrends.js";

import {
  createFixture,
  removeFixture,
} from "./fixtures.js";

let fixture;

const bearer = (account) => `Bearer ${account.token}`;

// The minimum request shape the services read.
const fakeReq = (account, role) => ({
  farmId: fixture.farm.id,
  user: account.user,
  member: { role },
  app: { get: () => null },
});

// Store a validated draft the same way the AI route does,
// without calling Claude.
async function storeDraft(account, role, input) {
  const content = await prepareFinanceDraft(
    fakeReq(account, role),
    input
  );

  return db.aiInsight.create({
    data: {
      farmId: fixture.farm.id,
      userId: account.user.id,
      kind: "DRAFT",
      content,
      model: "test",
      inputTokens: 0,
      outputTokens: 0,
    },
  });
}

beforeAll(async () => {
  fixture = await createFixture();
});

afterAll(async () => {
  try {
    if (fixture) await removeFixture(fixture);
  } finally {
    await db.$disconnect();
  }
});

describe("AI sales and expense drafts", () => {
  test("Owner sale with M-Pesa becomes OTHER with the code kept", async () => {
    const draft = await prepareFinanceDraft(
      fakeReq(fixture.owner, "OWNER"),
      {
        type: "INCOME",
        amount: 4500,
        category: "Livestock sale",
        description: "3 pigs sold to Kamau",
        paymentMethod: "MPESA",
        reference: "QJK7XX12",
        livestock: {
          targetType: "GROUP",
          identifier: "TEST-PIGS",
          count: 3,
        },
      }
    );

    expect(draft.action).toBe("TRANSACTION");
    expect(draft.amountMinor).toBe(450000);
    expect(draft.method).toBe("OTHER");
    expect(draft.reference).toBe("M-Pesa QJK7XX12");
    expect(draft.livestock.movement).toBe("SALE");
  });

  test("Cannot sell more animals than the group has", async () => {
    await expect(prepareFinanceDraft(
      fakeReq(fixture.owner, "OWNER"),
      {
        type: "INCOME",
        amount: 1000,
        category: "Livestock sale",
        description: "Too many pigs",
        paymentMethod: "CASH",
        livestock: {
          targetType: "GROUP",
          identifier: "TEST-PIGS",
          count: 999,
        },
      }
    )).rejects.toMatchObject({ status: 400 });
  });

  test("Category must match the record type", async () => {
    await expect(prepareFinanceDraft(
      fakeReq(fixture.owner, "OWNER"),
      {
        type: "INCOME",
        amount: 1000,
        category: "Feed",
        description: "Wrong category",
        paymentMethod: "CASH",
      }
    )).rejects.toMatchObject({ status: 400 });
  });

  test("Workers cannot record sales", async () => {
    await expect(prepareFinanceDraft(
      fakeReq(fixture.worker, "WORKER"),
      {
        type: "INCOME",
        amount: 1000,
        category: "Egg sale",
        description: "Eggs",
        paymentMethod: "CASH",
      }
    )).rejects.toMatchObject({ status: 403 });
  });

  test("Worker purchase becomes an expense request without herd change", async () => {
    const draft = await prepareFinanceDraft(
      fakeReq(fixture.worker, "WORKER"),
      {
        type: "EXPENSE",
        amount: 2000,
        category: "Livestock purchase",
        description: "2 piglets",
        paymentMethod: "CASH",
        livestock: {
          targetType: "GROUP",
          identifier: "TEST-PIGS",
          count: 2,
        },
      }
    );

    expect(draft.action).toBe("EXPENSE_REQUEST");
    expect(draft.livestock).toBeNull();
    expect(draft.note).toMatch(/owner/);
  });

  test("Confirming a sale records income and lowers the herd once", async () => {
    const before = await db.animalGroup.findUnique({
      where: { id: fixture.pigs.id },
    });

    const insight = await storeDraft(fixture.owner, "OWNER", {
      type: "INCOME",
      amount: 6000,
      category: "Livestock sale",
      description: "2 pigs sold",
      paymentMethod: "CASH",
      livestock: { targetType: "GROUP", identifier: "TEST-PIGS", count: 2 },
    });

    const url =
      `/api/farms/${fixture.farm.id}/ai/drafts/${insight.id}/confirm`;

    const response = await request(app)
      .post(url)
      .set("Authorization", bearer(fixture.owner));

    expect(response.status).toBe(201);
    expect(response.body.transaction.type).toBe("INCOME");
    expect(response.body.transaction.amountMinor).toBe(600000);

    const after = await db.animalGroup.findUnique({
      where: { id: fixture.pigs.id },
    });

    expect(after.currentCount).toBe(before.currentCount - 2);

    const movement = await db.populationMovement.findFirst({
      where: { groupId: fixture.pigs.id, type: "SALE" },
    });

    expect(movement.count).toBe(2);

    // A second confirmation is refused and changes nothing.
    const again = await request(app)
      .post(url)
      .set("Authorization", bearer(fixture.owner));

    expect(again.status).toBe(409);

    const final = await db.animalGroup.findUnique({
      where: { id: fixture.pigs.id },
    });

    expect(final.currentCount).toBe(after.currentCount);
  });

  test("Worker expense draft creates an expense request", async () => {
    const insight = await storeDraft(fixture.worker, "WORKER", {
      type: "EXPENSE",
      amount: 1500,
      category: "Feed",
      description: "Layers mash",
      paymentMethod: "CASH",
    });

    const response = await request(app)
      .post(`/api/farms/${fixture.farm.id}/ai/drafts/${insight.id}/confirm`)
      .set("Authorization", bearer(fixture.worker));

    expect(response.status).toBe(201);
    expect(response.body.expense.status).toBe("PENDING");
    expect(response.body.expense.amountMinor).toBe(150000);
  });

  test("Users cannot confirm someone else's draft", async () => {
    const insight = await storeDraft(fixture.owner, "OWNER", {
      type: "EXPENSE",
      amount: 500,
      category: "Transport",
      description: "Boda boda",
      paymentMethod: "CASH",
    });

    const response = await request(app)
      .post(`/api/farms/${fixture.farm.id}/ai/drafts/${insight.id}/confirm`)
      .set("Authorization", bearer(fixture.worker));

    expect(response.status).toBe(404);
  });
});

describe("Sales and expenditure change alerts", () => {
  test("Alert rules ignore small amounts and small changes", () => {
    const alerts = trendAlerts({
      periodDays: 30,
      totals: [],
      categories: [
        // Large rise: alert.
        { type: "EXPENSE", category: "Feed", currentMinor: 2000000, previousMinor: 1000000, changePct: 100 },
        // Small change: no alert.
        { type: "EXPENSE", category: "Labour", currentMinor: 1100000, previousMinor: 1000000, changePct: 10 },
        // Tiny amounts: no alert.
        { type: "INCOME", category: "Egg sale", currentMinor: 50000, previousMinor: 10000, changePct: 400 },
        // New category (no previous): no alert.
        { type: "EXPENSE", category: "Transport", currentMinor: 500000, previousMinor: 0, changePct: null },
      ],
    });

    expect(alerts).toHaveLength(1);
    expect(alerts[0].message).toMatch(/^Finance alert: Feed spending up 100%/);
  });

  test("A big change notifies leaders once a week", async () => {
    const recordedAt = (daysAgo) =>
      new Date(Date.now() - daysAgo * 86400000);

    await db.transaction.createMany({
      data: [
        { daysAgo: 45, amount: 1000000 },
        { daysAgo: 5, amount: 3000000 },
      ].map(({ daysAgo, amount }) => ({
        farmId: fixture.farm.id,
        type: "EXPENSE",
        method: "CASH",
        amountMinor: amount,
        category: "Veterinary",
        description: "Vet costs",
        recordedAt: recordedAt(daysAgo),
      })),
    });

    const req = fakeReq(fixture.owner, "OWNER");

    await financeAlerts(req);
    await financeAlerts(req);

    const alerts = await db.activityLog.findMany({
      where: {
        farmId: fixture.farm.id,
        action: { startsWith: "Finance alert: Veterinary spending up" },
      },
    });

    expect(alerts).toHaveLength(1);
    expect(alerts[0].action).toMatch(/up 200%/);

    // The owner received a notification for it.
    const note = await db.notification.findFirst({
      where: {
        farmId: fixture.farm.id,
        userId: fixture.owner.user.id,
        message: { startsWith: "Finance alert: Veterinary" },
      },
    });

    expect(note).not.toBeNull();
  });
});
