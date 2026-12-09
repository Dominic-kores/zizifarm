import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

import { db } from "../config/db.js";

// ==========================================
// DEMO WORKER FOR SHOWCASES
// ==========================================

const DEMO_TASKS = [
  { title: "Morning milking and record yield", hours: 4 },
  { title: "Check water troughs and refill feed", hours: 8 },
];

// A readable password that still meets the 10-character minimum.
export function demoPassword() {
  return `Demo-${randomBytes(4).toString("hex")}`;
}

// Each farm gets its own demo account so farms never share a login.
export function demoEmail(farmId) {
  return `demo.worker.${farmId.slice(0, 8)}@zizifarm.app`;
}

// Create (or refresh) a WORKER with an email login and two
// pending tasks. Calling it again resets the password and
// reactivates the membership without duplicating tasks.
export async function ensureDemoWorker({
  farmId,
  email = demoEmail(farmId),
  password = demoPassword(),
  name = "Demo Worker",
  actorId = null,
}) {
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 12);

  const user = await db.user.upsert({
    where: { email: normalizedEmail },
    update: {
      passwordHash,
      failedAttempts: 0,
      lockedUntil: null,
    },
    create: {
      name,
      email: normalizedEmail,
      passwordHash,
    },
  });

  // Never turn an existing owner into a demo worker.
  const existing = await db.farmMember.findUnique({
    where: { farmId_userId: { farmId, userId: user.id } },
  });

  if (existing?.role === "OWNER") {
    throw Object.assign(
      new Error("That account already owns this farm"),
      { status: 409 }
    );
  }

  await db.farmMember.upsert({
    where: { farmId_userId: { farmId, userId: user.id } },
    update: { role: "WORKER", revokedAt: null, expiresAt: null },
    create: { farmId, userId: user.id, role: "WORKER" },
  });

  let tasksCreated = 0;

  for (const task of DEMO_TASKS) {
    const pending = await db.task.findFirst({
      where: {
        farmId,
        assignedTo: user.id,
        title: task.title,
        status: "PENDING",
      },
    });

    if (!pending) {
      await db.task.create({
        data: {
          farmId,
          assignedTo: user.id,
          title: task.title,
          description: "Demo task: submit a photo as proof when done.",
          dueAt: new Date(Date.now() + task.hours * 3600000),
        },
      });

      tasksCreated += 1;
    }
  }

  await db.activityLog.create({
    data: {
      farmId,
      actorId,
      action: "Demo worker added to the farm",
    },
  });

  return {
    name: user.name,
    email: normalizedEmail,
    password,
    tasksCreated,
  };
}
