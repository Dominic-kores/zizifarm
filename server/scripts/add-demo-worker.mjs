// Add a demo WORKER to an existing farm, with an email login (no SMS needed),
// plus two pending tasks so the Remote Owner flow can be shown end to end.
//
// Usage (from server/):
//   node scripts/add-demo-worker.mjs "<farm name or id>" [email] [password] [name]
//
// Against the Railway database:
//   DATABASE_URL="<DATABASE_PUBLIC_URL from Railway Postgres>" \
//     node scripts/add-demo-worker.mjs "Aspire-Zebu"
//
// Safe to run more than once: it reuses the user, membership and tasks.
import "dotenv/config";

import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const [
  farmArg,
  email = "demo.worker@zizifarm.app",
  password = "DemoWorker2026!",
  name = "Demo Worker",
] = process.argv.slice(2);

if (!farmArg) {
  console.error('Usage: node scripts/add-demo-worker.mjs "<farm name or id>" [email] [password] [name]');
  process.exit(1);
}

if (password.length < 10) {
  console.error("Password must be at least 10 characters (the login form requires it).");
  process.exit(1);
}

const db = new PrismaClient();

try {
  const isUuid = /^[0-9a-f-]{36}$/i.test(farmArg);

  const farms = await db.farm.findMany({
    where: isUuid ? { id: farmArg } : { name: farmArg },
    select: { id: true, name: true },
  });

  if (farms.length !== 1) {
    console.error(
      farms.length
        ? `Several farms are named "${farmArg}". Pass the farm id instead:\n` +
            farms.map((f) => `  ${f.id}`).join("\n")
        : `No farm found for "${farmArg}".`
    );
    process.exit(1);
  }

  const farm = farms[0];
  const normalizedEmail = email.trim().toLowerCase();

  const user = await db.user.upsert({
    where: { email: normalizedEmail },
    update: {},
    create: {
      name,
      email: normalizedEmail,
      passwordHash: await bcrypt.hash(password, 12),
    },
  });

  await db.farmMember.upsert({
    where: { farmId_userId: { farmId: farm.id, userId: user.id } },
    update: { role: "WORKER", revokedAt: null, expiresAt: null },
    create: { farmId: farm.id, userId: user.id, role: "WORKER" },
  });

  const demoTasks = [
    { title: "Morning milking and record yield", hours: 4 },
    { title: "Check water troughs and refill feed", hours: 8 },
  ];

  let created = 0;

  for (const task of demoTasks) {
    const exists = await db.task.findFirst({
      where: {
        farmId: farm.id,
        assignedTo: user.id,
        title: task.title,
        status: "PENDING",
      },
    });

    if (!exists) {
      await db.task.create({
        data: {
          farmId: farm.id,
          assignedTo: user.id,
          title: task.title,
          description: "Demo task: submit a photo as proof when done.",
          dueAt: new Date(Date.now() + task.hours * 3600000),
        },
      });

      created += 1;
    }
  }

  await db.activityLog.create({
    data: {
      farmId: farm.id,
      actorId: user.id,
      action: "Demo worker added to the farm",
    },
  });

  console.log(`Demo worker ready on "${farm.name}"`);
  console.log(`  Login email:    ${normalizedEmail}`);
  console.log(`  Login password: ${password}`);
  console.log(`  New tasks:      ${created} (existing ones kept)`);
} finally {
  await db.$disconnect();
}
