import "dotenv/config";

import bcrypt from "bcryptjs";

import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const FARM_ID =
  "11111111-1111-4111-8111-111111111111";

// ==========================================
// PROTECT PRODUCTION DATABASES
// ==========================================

function validateSeedEnvironment() {
  const database = new URL(
    process.env.DATABASE_URL
  );

  // Demo credentials must never be published
  // to a production database.
  if (
    process.env.NODE_ENV !== "development" ||

    process.env.SEED_DEMO_DATA !== "true" ||

    database.pathname !== "/zizifarm" ||

    ![
      "localhost",
      "127.0.0.1",
      "[::1]",
    ].includes(database.hostname)
  ) {
    throw new Error(
      "Demo seeding is restricted to the local development database"
    );
  }
}

// ==========================================
// CREATE DEMONSTRATION USERS AND FARM
// ==========================================

async function main() {
  validateSeedEnvironment();

  const passwordHash = await bcrypt.hash(
    "ZiziDemo2026!",

    12
  );

  const users = [
    {
      name: "Demo Farm Owner",

      email: "owner@example.com",

      role: "OWNER",
    },
    {
      name: "Demo Farm Manager",

      email: "manager@example.com",

      role: "MANAGER",
    },
    {
      name: "Demo Farm Worker",

      email: "worker@example.com",

      role: "WORKER",
    },
    {
      name: "Demo Veterinarian",

      email: "vet@example.com",

      role: "VET",
    },
    {
      name: "Demo Farm Viewer",

      email: "viewer@example.com",

      role: "VIEWER",
    },
  ];

  // Create or retrieve the demo farm.
  const farm = await db.farm.upsert({
    where: {
      id: FARM_ID,
    },

    update: {},

    create: {
      id: FARM_ID,

      name: "Zizi Integrated Farm",

      location: "Isinya",

      county: "Kajiado",

      categories: [
        "CATTLE",
        "GOAT",
        "SHEEP",
        "POULTRY",
        "PIG",
      ],
    },
  });

  // Create users with hashed demo credentials.
  for (const item of users) {
    const user = await db.user.upsert({
      where: {
        email: item.email,
      },

      update: {},

      create: {
        name: item.name,

        email: item.email,

        passwordHash,
      },
    });

    // Give the user a farm-specific role.
    const membership = {
      role: item.role,

      revokedAt: null,

      expiresAt: item.role === "VET"
        ? new Date(Date.now() + 7 * 86400000)
        : null,
    };

    await db.farmMember.upsert({
      where: {
        farmId_userId: {
          farmId: farm.id,

          userId: user.id,
        },
      },

      create: {
        farmId: farm.id,

        userId: user.id,

        ...membership,
      },

      // Refresh demo membership and veterinary access.
      update: membership,
    });
  }

  // ========================================
  // INDIVIDUAL LIVESTOCK
  // ========================================

  const animals = [
    {
      tag: "CT-001",
      name: "Bahati",
      species: "CATTLE",
      breed: "Friesian",
      purpose: "DAIRY",
      sex: "FEMALE",
    },
    {
      tag: "GT-001",
      name: "Neema",
      species: "GOAT",
      breed: "Galla",
      purpose: "BREEDING",
      sex: "FEMALE",
    },
    {
      tag: "SH-001",
      name: "Baraka",
      species: "SHEEP",
      breed: "Dorper",
      purpose: "BREEDING",
      sex: "MALE",
    },
    {
      tag: "PG-001",
      name: "Pendo",
      species: "PIG",
      breed: "Large White",
      purpose: "BREEDING",
      sex: "FEMALE",
    },
    {
      tag: "PL-001",
      name: "Kuku One",
      species: "POULTRY",
      breed: "Kienyeji",
      purpose: "KIENYEJI",
      sex: "FEMALE",
    },
  ];

  for (const animal of animals) {
    // Composite unique key prevents duplicate animal tags.
    await db.animal.upsert({
      where: {
        farmId_tag: {
          farmId: farm.id,

          tag: animal.tag,
        },
      },

      update: {},

      create: {
        farmId: farm.id,

        ...animal,
      },
    });
  }

  // ========================================
  // HERDS, FLOCKS AND BATCHES
  // ========================================

  const groups = [
    {
      code: "HERD-001",
      name: "Boran Cattle Herd",
      species: "CATTLE",
      breed: "Boran",
      purpose: "MEAT",
      initialCount: 20,
    },
    {
      code: "GOATS-001",
      name: "Boer Goat Herd",
      species: "GOAT",
      breed: "Boer",
      purpose: "MEAT",
      initialCount: 50,
    },
    {
      code: "SHEEP-001",
      name: "Dorper Sheep Flock",
      species: "SHEEP",
      breed: "Dorper",
      purpose: "MEAT",
      initialCount: 35,
    },
    {
      code: "LAYERS-001",
      name: "Layer House A",
      species: "POULTRY",
      breed: "ISA Brown",
      purpose: "LAYERS",
      initialCount: 500,
    },
    {
      code: "BROILERS-001",
      name: "Broiler House B",
      species: "POULTRY",
      breed: "Ross 308",
      purpose: "BROILERS",
      initialCount: 300,
    },
    {
      code: "PIGS-001",
      name: "Pig Grower Batch",
      species: "PIG",
      breed: "Landrace",
      purpose: "MEAT",
      initialCount: 30,
    },
  ];

  for (const group of groups) {
    await db.animalGroup.upsert({
      where: {
        farmId_code: {
          farmId: farm.id,

          code: group.code,
        },
      },

      // Do not overwrite existing group populations
      // when the seed command is executed again.
      update: {},

      create: {
        farmId: farm.id,

        ...group,

        currentCount: group.initialCount,
      },
    });
  }

  console.log("Demo database seeded successfully");

  console.log(`Demo farm ID: ${farm.id}`);
}

// ==========================================
// EXECUTE SEED SCRIPT
// ==========================================

main()
  .catch((error) => {
    console.error("Seed failed:", error.message);

    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });