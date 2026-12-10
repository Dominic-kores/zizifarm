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
import { env } from "../src/config/env.js";

import {
  createFixture,
  removeFixture,
} from "./fixtures.js";

let fixture;

let base;

// Create isolated data before this test suite.
beforeAll(async () => {
  fixture = await createFixture();

  base = `/api/farms/${fixture.farm.id}`;
});

// Remove only the records created by this suite.
afterAll(async () => {
  try {
    if (fixture) {
      await removeFixture(fixture);
    }
  } finally {
    await db.$disconnect();
  }
});

// Reusable authorization helper.
const bearer = (account) =>
  `Bearer ${account.token}`;

describe("System and authentication", () => {

  test("Backend health endpoint works", async () => {
    const response = await request(app)
      .get("/api/health");

    expect(response.status).toBe(200);

    expect(response.body.database)
      .toBe("connected");
  });

  test("Reject unauthenticated farm request", async () => {
    const response = await request(app)
      .get("/api/farms");

    expect(response.status).toBe(401);
  });

  test("Owner can log in using email", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email: fixture.owner.user.email,

        password: fixture.password,
      });

    expect(response.status).toBe(200);

    expect(response.body.token)
      .toBeDefined();

    expect(response.body.user.passwordHash)
      .toBeUndefined();
  });

  test("Reject incorrect password", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email: fixture.owner.user.email,

        password: "IncorrectPassword!",
      });

    expect(response.status).toBe(401);
  });
});

describe("Farm isolation and roles", () => {

  test("Owner can retrieve the farm dashboard", async () => {
    const response = await request(app)
      .get(`${base}/dashboard`)
      .set(
        "Authorization",

        bearer(fixture.owner)
      );

    expect(response.status).toBe(200);

    // Only the species the farm keeps are reported.
    expect(
      response.body.population.map((item) => item.species)
    ).toEqual(["CATTLE", "POULTRY", "PIG"]);
  });

  test("Owner cannot register a species the farm does not keep", async () => {
    const response = await request(app)
      .post(`${base}/groups`)
      .set(
        "Authorization",

        bearer(fixture.owner)
      )
      .send({
        name: "Test Flock",

        code: "TEST-SHEEP",

        species: "SHEEP",

        breed: "Dorper",

        purpose: "MEAT",

        initialCount: 10,
      });

    expect(response.status).toBe(400);

    expect(response.body.error || response.body.message)
      .toMatch(/does not keep/);
  });

  test("Outsider cannot access private farm groups", async () => {
    const response = await request(app)
      .get(`${base}/groups`)
      .set(
        "Authorization",

        bearer(fixture.outsider)
      );

    expect(response.status).toBe(403);
  });

  test("Owner invitation is texted to the invited phone", async () => {
    const logs = [];
    const original = console.log;
    console.log = (...args) => logs.push(args.join(" "));

    let response;

    try {
      response = await request(app)
        .post(`${base}/invitations`)
        .set("Authorization", bearer(fixture.owner))
        .send({ phone: "0712000111", role: "WORKER" });
    } finally {
      console.log = original;
    }

    expect(response.status).toBe(201);
    expect(response.body.token).toMatch(/^[a-f0-9]{64}$/);
    expect(response.body.smsSent).toBe(true);

    // Console SMS mode logs the message instead of sending it.
    const sms = logs.find((line) => line.includes("[LOCAL INVITE]"));

    expect(sms).toContain("+254712000111");
    expect(sms).toContain(response.body.token);
    expect(sms).toContain("Automated Test Farm");
  });

  test("Demo member endpoint is off by default", async () => {
    const response = await request(app)
      .post(`${base}/demo-member`)
      .set("Authorization", bearer(fixture.owner))
      .send({ role: "VET" });

    expect(response.status).toBe(404);
  });

  test("Owner can add demo members of every role who can log in", async () => {
    env.DEMO_TOOLS_ENABLED = "true";

    const demoIds = [];

    const add = (account, role) =>
      request(app)
        .post(`${base}/demo-member`)
        .set("Authorization", bearer(account))
        .send({ role });

    try {
      // Only owners may add demo members.
      expect((await add(fixture.worker, "WORKER")).status).toBe(403);

      // OWNER cannot be handed out.
      expect((await add(fixture.owner, "OWNER")).status).toBe(400);

      const emails = new Set();

      for (const role of ["MANAGER", "WORKER", "VET", "VIEWER"]) {
        const response = await add(fixture.owner, role);

        expect(response.status).toBe(201);
        expect(response.body.role).toBe(role);
        expect(response.body.email).toContain(`demo.${role.toLowerCase()}.`);

        // Only workers get sample tasks.
        expect(response.body.tasksCreated).toBe(role === "WORKER" ? 2 : 0);

        emails.add(response.body.email);

        const demo = await db.user.findUnique({
          where: { email: response.body.email },
        });

        demoIds.push(demo.id);

        const login = await request(app)
          .post("/api/auth/login")
          .send({
            email: response.body.email,
            password: response.body.password,
          });

        expect(login.status).toBe(200);

        const member = await db.farmMember.findUnique({
          where: {
            farmId_userId: { farmId: fixture.farm.id, userId: demo.id },
          },
        });

        expect(member.role).toBe(role);
      }

      // Each role has its own login.
      expect(emails.size).toBe(4);

      // A real person's name sets the display name and the login.
      const named = await request(app)
        .post(`${base}/demo-member`)
        .set("Authorization", bearer(fixture.owner))
        .send({ role: "WORKER", name: "  Jane   Wanjiru " });

      expect(named.status).toBe(201);
      expect(named.body.name).toBe("Jane Wanjiru");
      expect(named.body.email).toBe(
        `jane.wanjiru.${fixture.farm.id.slice(0, 8)}@zizifarm.app`
      );
      expect(named.body.tasksCreated).toBe(2);

      demoIds.push(
        (await db.user.findUnique({ where: { email: named.body.email } })).id
      );

      // A second person with the same role gets a separate account.
      const second = await request(app)
        .post(`${base}/demo-member`)
        .set("Authorization", bearer(fixture.owner))
        .send({ role: "WORKER", name: "Otieno Ochieng" });

      expect(second.body.email).not.toBe(named.body.email);

      demoIds.push(
        (await db.user.findUnique({ where: { email: second.body.email } })).id
      );

      // Names with digits or symbols are refused.
      const invalid = await request(app)
        .post(`${base}/demo-member`)
        .set("Authorization", bearer(fixture.owner))
        .send({ role: "VET", name: "<script>" });

      expect(invalid.status).toBe(400);

      // A second click resets the password without duplicating tasks,
      // and the older demo-worker address still works.
      const again = await request(app)
        .post(`${base}/demo-worker`)
        .set("Authorization", bearer(fixture.owner));

      expect(again.status).toBe(201);
      expect(again.body.role).toBe("WORKER");
      expect(again.body.tasksCreated).toBe(0);
    } finally {
      env.DEMO_TOOLS_ENABLED = "false";

      for (const id of demoIds) {
        await db.task.deleteMany({ where: { assignedTo: id } });
        await db.session.deleteMany({ where: { userId: id } });
        await db.farmMember.deleteMany({ where: { userId: id } });
        await db.user.delete({ where: { id } });
      }
    }
  });

  test("Worker cannot create an animal", async () => {
    const response = await request(app)
      .post(`${base}/animals`)
      .set(
        "Authorization",

        bearer(fixture.worker)
      )
      .send({
        tag: "TEST-001",

        name: "Test Cow",

        species: "CATTLE",

        breed: "Friesian",

        sex: "FEMALE",
      });

    expect(response.status).toBe(403);
  });

  test("Worker cannot read farm finances", async () => {
    const response = await request(app)
      .get(`${base}/finance/summary`)
      .set(
        "Authorization",

        bearer(fixture.worker)
      );

    expect(response.status).toBe(403);
  });
});

describe("Bulk animal registration", () => {
  const herd = (from, count) =>
    Array.from({ length: count }, (_, index) => ({
      tag: `BULK-${String(from + index).padStart(3, "0")}`,
      name: `BULK-${String(from + index).padStart(3, "0")}`,
      species: "CATTLE",
      breed: "Boran",
      purpose: "MEAT",
      sex: "FEMALE",
    }));

  const bulk = (account, animals) =>
    request(app)
      .post(`${base}/animals/bulk`)
      .set("Authorization", bearer(account))
      .send({ animals });

  const countBulk = () =>
    db.animal.count({
      where: {
        farmId: fixture.farm.id,
        tag: { startsWith: "BULK-" },
      },
    });

  test("Worker cannot bulk register animals", async () => {
    const response = await bulk(fixture.worker, herd(1, 2));

    expect(response.status).toBe(403);
  });

  test("Owner registers 100 animals in one request", async () => {
    const response = await bulk(fixture.owner, herd(1, 100));

    expect(response.status).toBe(201);
    expect(response.body.count).toBe(100);
    expect(await countBulk()).toBe(100);
  });

  test("Batch with bad rows saves nothing and lists every error", async () => {
    const animals = [
      ...herd(200, 2),
      // Already registered by the previous test.
      herd(1, 1)[0],
      // Repeated inside this batch.
      herd(200, 1)[0],
      // Species the farm does not keep.
      { ...herd(300, 1)[0], species: "SHEEP", purpose: "WOOL" },
    ];

    const response = await bulk(fixture.owner, animals);

    expect(response.status).toBe(400);
    expect(response.body.details.map((error) => error.row))
      .toEqual([3, 4, 5]);
    expect(await countBulk()).toBe(100);
  });

  test("Reject batches over the limit", async () => {
    const response = await bulk(fixture.owner, herd(500, 201));

    expect(response.status).toBe(400);
  });
});

describe("Livestock production and population", () => {

  test("Worker can record egg production", async () => {
    const response = await request(app)
      .post(
        `${base}/groups/${fixture.poultry.id}/production`
      )
      .set(
        "Authorization",

        bearer(fixture.worker)
      )
      .send({
        type: "EGGS",

        quantity: 420,
      });

    expect(response.status).toBe(201);

    expect(Number(response.body.quantity))
      .toBe(420);

    expect(response.body.unit)
      .toBe("COUNT");
  });

  test("Dashboard shows daily production trends", async () => {
    const response = await request(app)
      .get(`${base}/dashboard`)
      .set("Authorization", bearer(fixture.owner));

    expect(response.status).toBe(200);

    const trends = response.body.productionTrends;

    expect(trends.daily).toHaveLength(14);

    // Today's eggs appear on the last day and in the current week.
    expect(trends.daily.at(-1).EGGS).toBeGreaterThanOrEqual(420);
    expect(trends.current.EGGS).toBeGreaterThanOrEqual(420);
    expect(trends.daily.at(-1).feedByType).toEqual(expect.any(Object));

    expect(
      trends.bySpecies.find((item) => item.species === "POULTRY").EGGS
    ).toBeGreaterThanOrEqual(420);
  });

  test("Production records can be corrected by the right people", async () => {
    const path = `${base}/groups/${fixture.poultry.id}/production`;

    const create = (account) =>
      request(app)
        .post(path)
        .set("Authorization", bearer(account))
        .send({ type: "EGGS", quantity: 20 });

    const edit = (account, id, body) =>
      request(app)
        .patch(`${path}/${id}`)
        .set("Authorization", bearer(account))
        .send(body);

    const workerRecord = (await create(fixture.worker)).body;
    const ownerRecord = (await create(fixture.owner)).body;

    // A worker can correct their own recent record.
    let response = await edit(fixture.worker, workerRecord.id, {
      quantity: 25,
      notes: "Recounted bags",
    });

    expect(response.status).toBe(200);
    expect(Number(response.body.quantity)).toBe(25);
    expect(response.body.type).toBe("EGGS");

    // ...but not someone else's.
    response = await edit(fixture.worker, ownerRecord.id, { quantity: 1 });
    expect(response.status).toBe(403);

    // ...and not after 24 hours.
    await db.productionLog.update({
      where: { id: workerRecord.id },
      data: { createdAt: new Date(Date.now() - 25 * 3600000) },
    });

    response = await edit(fixture.worker, workerRecord.id, { quantity: 30 });
    expect(response.status).toBe(403);

    // Owners and managers can correct any record at any time.
    response = await edit(fixture.owner, workerRecord.id, { quantity: 30 });
    expect(response.status).toBe(200);
    expect(Number(response.body.quantity)).toBe(30);

    // Quantities are still validated, and outsiders are refused.
    response = await edit(fixture.owner, workerRecord.id, { quantity: -1 });
    expect(response.status).toBe(400);

    response = await edit(fixture.outsider, workerRecord.id, { quantity: 5 });
    expect(response.status).toBe(403);

    // Every correction is in the activity log.
    const log = await db.activityLog.findFirst({
      where: {
        farmId: fixture.farm.id,
        action: { contains: "EGGS production record edited" },
      },
    });

    expect(log).not.toBeNull();
    expect(log.action).toContain("20 → 25");

    // Feed records are shared: a worker can correct anyone's,
    // even after 24 hours.
    const feed = (
      await request(app)
        .post(path)
        .set("Authorization", bearer(fixture.owner))
        .send({ type: "FEED", quantity: 40 })
    ).body;

    await db.productionLog.update({
      where: { id: feed.id },
      data: { createdAt: new Date(Date.now() - 48 * 3600000) },
    });

    response = await edit(fixture.worker, feed.id, { quantity: 45 });
    expect(response.status).toBe(200);
    expect(Number(response.body.quantity)).toBe(45);
  });

  test("Feeds page lists farm-wide feed consumption", async () => {
    await request(app)
      .post(`${base}/groups/${fixture.pigs.id}/production`)
      .set("Authorization", bearer(fixture.worker))
      .send({ type: "FEED", quantity: 12.5, notes: "Sow and weaner meal" });

    const response = await request(app)
      .get(`${base}/feeds`)
      .set("Authorization", bearer(fixture.worker));

    expect(response.status).toBe(200);

    const record = response.body.records.find(
      (item) => item.notes === "Sow and weaner meal"
    );

    expect(record.quantity).toBe(12.5);
    expect(record.target.kind).toBe("group");
    expect(record.target.id).toBe(fixture.pigs.id);
    expect(record.recordedByName).toBe("Test WORKER");

    expect(response.body.totals.today).toBeGreaterThanOrEqual(12.5);

    expect(
      response.body.byTarget.find((item) => item.id === fixture.pigs.id).kg
    ).toBeGreaterThanOrEqual(12.5);

    // Analytics: daily series, month totals and feed type from the notes.
    const { analytics } = response.body;

    expect(analytics.daily).toHaveLength(30);
    expect(analytics.daily.at(-1).kg).toBeGreaterThanOrEqual(12.5);
    expect(
      analytics.daily.at(-1).byType["Sow and weaner meal"]
    ).toBeGreaterThanOrEqual(12.5);
    expect(analytics.month.current).toBeGreaterThanOrEqual(12.5);

    expect(
      analytics.byType.find((item) => item.feed === "Sow and weaner meal").kg
    ).toBeGreaterThanOrEqual(12.5);

    const pigs = response.body.byTarget.find((item) => item.id === fixture.pigs.id);
    expect(pigs.perHeadDaily).toBeCloseTo(pigs.kg / 7 / pigs.currentCount, 3);

    // The form can pick from the farm's groups.
    expect(
      response.body.targets.groups.some((item) => item.id === fixture.pigs.id)
    ).toBe(true);

    // Only FEED records are listed.
    expect(
      response.body.records.every((item) => item.target && item.quantity >= 0)
    ).toBe(true);

    // Outsiders cannot read another farm's feed records.
    const outsider = await request(app)
      .get(`${base}/feeds`)
      .set("Authorization", bearer(fixture.outsider));

    expect(outsider.status).toBe(403);
  });

  test("Reject milk production for pigs", async () => {
    const response = await request(app)
      .post(
        `${base}/groups/${fixture.pigs.id}/production`
      )
      .set(
        "Authorization",

        bearer(fixture.owner)
      )
      .send({
        type: "MILK",

        quantity: 10,
      });

    expect(response.status).toBe(400);
  });

  test("Reject fractional egg quantities", async () => {
    const response = await request(app)
      .post(
        `${base}/groups/${fixture.poultry.id}/production`
      )
      .set(
        "Authorization",

        bearer(fixture.owner)
      )
      .send({
        type: "EGGS",

        quantity: 4.5,
      });

    expect(response.status).toBe(400);
  });

  test("Mortality reduces the group population", async () => {
    const response = await request(app)
      .post(
        `${base}/groups/${fixture.poultry.id}/movements`
      )
      .set(
        "Authorization",

        bearer(fixture.worker)
      )
      .send({
        type: "DEATH",

        count: 2,
      });

    expect(response.status).toBe(201);

    expect(response.body.group.currentCount)
      .toBe(498);
  });

  test("Reject mortality exceeding population", async () => {
    const response = await request(app)
      .post(
        `${base}/groups/${fixture.pigs.id}/movements`
      )
      .set(
        "Authorization",

        bearer(fixture.worker)
      )
      .send({
        type: "DEATH",

        count: 100,
      });

    expect(response.status).toBe(400);
  });
});

describe("Remote Owner Mode", () => {

  test("Owner can assign a worker task", async () => {
    const response = await request(app)
      .post(`${base}/owner/tasks`)
      .set(
        "Authorization",

        bearer(fixture.owner)
      )
      .send({
        title: "Feed poultry flock",

        assignedTo: fixture.worker.user.id,

        dueAt: new Date(
          Date.now() + 86400000
        ).toISOString(),
      });

    expect(response.status).toBe(201);

    expect(response.body.status)
      .toBe("PENDING");
  });

  test("Worker can request but cannot approve an expense", async () => {
    const created = await request(app)
      .post(`${base}/owner/expenses`)
      .set(
        "Authorization",

        bearer(fixture.worker)
      )
      .send({
        description: "Purchase animal feed",

        amount: "2500.00",
      });

    expect(created.status).toBe(201);

    expect(created.body.amountMinor)
      .toBe(250000);

    const denied = await request(app)
      .patch(
        `${base}/owner/expenses/${created.body.id}`
      )
      .set(
        "Authorization",

        bearer(fixture.worker)
      )
      .send({
        status: "APPROVED",

        credential: fixture.password,
      });

    expect(denied.status).toBe(403);

    // The owner can authorize the same request.
    const approved = await request(app)
      .patch(
        `${base}/owner/expenses/${created.body.id}`
      )
      .set(
        "Authorization",

        bearer(fixture.owner)
      )
      .send({
        status: "APPROVED",

        credential: fixture.password,
      });

    expect(approved.status).toBe(200);

    // Approval alone must not create a financial transaction.
    const transactions = await db.transaction.count({
      where: {
        expenseId: created.body.id,
      },
    });

    expect(transactions).toBe(0);
  });
});

describe("Payment access control", () => {

  test("Worker cannot initiate a payment", async () => {
    const response = await request(app)
      .post(`${base}/payments/stripe`)
      .set(
        "Authorization",

        bearer(fixture.worker)
      )
      .send({
        amount: "1500",

        description: "Egg sale",
      });

    expect(response.status).toBe(403);
  });
});