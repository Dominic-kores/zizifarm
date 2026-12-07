import "dotenv/config";

import bcrypt from "bcryptjs";

import jwt from "jsonwebtoken";

import {
  randomUUID,
} from "node:crypto";

import { db } from "../src/config/db.js";

// ==========================================
// TEST DATABASE SAFETY GUARD
// ==========================================

export function assertTestDatabase() {
  const url = new URL(
    process.env.DATABASE_URL
  );

  // Refuse to execute destructive test cleanup
  // against the development or production database.
  if (
    process.env.NODE_ENV !== "test" ||

    url.pathname !== "/zizifarm_test" ||

    ![
      "localhost",
      "127.0.0.1",
      "[::1]",
    ].includes(url.hostname)
  ) {
    throw new Error(
      "Integration tests require the isolated local test database"
    );
  }
}

// ==========================================
// GENERATE A VALID AUTHENTICATED TEST SESSION
// ==========================================

async function createToken(userId) {
  const session = await db.session.create({
    data: {
      userId,

      expiresAt: new Date(
        Date.now() + 3600000
      ),
    },
  });

  return jwt.sign(
    {
      sid: session.id,
    },

    process.env.JWT_SECRET,

    {
      subject: userId,

      expiresIn: "1h",

      algorithm: "HS256",
    }
  );
}

// ==========================================
// CREATE TEMPORARY TEST DATA
// ==========================================

export async function createFixture() {
  assertTestDatabase();

  const suffix = randomUUID();

  const password = "ZiziTest2026!";

  // Lower hashing cost is used only for test fixtures.
  const passwordHash = await bcrypt.hash(
    password,

    4
  );

  async function createUser(role) {
    const user = await db.user.create({
      data: {
        name: `Test ${role}`,

        email:
          `${role.toLowerCase()}-${suffix}@example.com`,

        passwordHash,
      },
    });

    return {
      user,

      token: await createToken(user.id),
    };
  }

  const owner = await createUser("OWNER");

  const worker = await createUser("WORKER");

  const outsider = await createUser("OUTSIDER");

  const farm = await db.farm.create({
    data: {
      name: "Automated Test Farm",

      location: "Isinya",

      categories: [
        "POULTRY",
        "PIG",
        "CATTLE",
      ],

      members: {
        create: [
          {
            userId: owner.user.id,

            role: "OWNER",
          },
          {
            userId: worker.user.id,

            role: "WORKER",
          },
        ],
      },
    },
  });

  // Create a poultry group for production tests.
  const poultry = await db.animalGroup.create({
    data: {
      farmId: farm.id,

      name: "Test Layers",

      code: "TEST-LAYERS",

      species: "POULTRY",

      breed: "ISA Brown",

      purpose: "LAYERS",

      initialCount: 500,

      currentCount: 500,
    },
  });

  // Create a pig batch for invalid production tests.
  const pigs = await db.animalGroup.create({
    data: {
      farmId: farm.id,

      name: "Test Pigs",

      code: "TEST-PIGS",

      species: "PIG",

      breed: "Large White",

      purpose: "MEAT",

      initialCount: 30,

      currentCount: 30,
    },
  });

  return {
    farm,

    owner,

    worker,

    outsider,

    poultry,

    pigs,

    password,
  };
}

// ==========================================
// CLEAN UP TEMPORARY TEST RECORDS
// ==========================================

export async function removeFixture(fixture) {
  assertTestDatabase();

  const farmId = fixture.farm.id;

  const users = [
    fixture.owner.user.id,

    fixture.worker.user.id,

    fixture.outsider.user.id,
  ];

  // Remove dependent records before parent records.
  // Every deletion is restricted to this test fixture.
  await db.$transaction([
    db.transaction.deleteMany({
      where: { farmId },
    }),

    db.payment.deleteMany({
      where: { farmId },
    }),

    db.productionLog.deleteMany({
      where: {
        OR: [
          { animal: { farmId } },

          { group: { farmId } },
        ],
      },
    }),

    db.healthRecord.deleteMany({
      where: {
        OR: [
          { animal: { farmId } },

          { group: { farmId } },
        ],
      },
    }),

    db.populationMovement.deleteMany({
      where: {
        group: { farmId },
      },
    }),

    db.animal.deleteMany({
      where: { farmId },
    }),

    db.animalGroup.deleteMany({
      where: { farmId },
    }),

    db.task.deleteMany({
      where: { farmId },
    }),

    db.expenseRequest.deleteMany({
      where: { farmId },
    }),

    db.aiInsight.deleteMany({
      where: { farmId },
    }),

    db.activityLog.deleteMany({
      where: { farmId },
    }),

    db.notification.deleteMany({
      where: { farmId },
    }),

    db.farmInvitation.deleteMany({
      where: { farmId },
    }),

    db.farmMember.deleteMany({
      where: { farmId },
    }),

    db.farm.delete({
      where: { id: farmId },
    }),

    db.session.deleteMany({
      where: {
        userId: { in: users },
      },
    }),

    db.user.deleteMany({
      where: {
        id: { in: users },
      },
    }),
  ]);
}