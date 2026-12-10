import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

import { db } from "../config/db.js";

// ==========================================
// DEMO TEAM MEMBERS FOR SHOWCASES
// ==========================================

// Roles a demo account can have. OWNER is never handed out.
export const DEMO_ROLES = ["MANAGER", "WORKER", "VET", "VIEWER"];

const LABELS = {
  MANAGER: "Manager",
  WORKER: "Worker",
  VET: "Vet",
  VIEWER: "Viewer",
};

// Only workers get sample tasks, because only workers are assigned tasks.
const DEMO_TASKS = [
  { title: "Morning milking and record yield", hours: 4 },
  { title: "Check water troughs and refill feed", hours: 8 },
];

// A readable password that still meets the 10-character minimum.
export function demoPassword() {
  return `Demo-${randomBytes(4).toString("hex")}`;
}

// Each farm and role gets its own demo account, so farms never share
// a login. (Workers keep the original demo.worker.<farm> address.)
export function demoEmail(farmId, role = "WORKER") {
  return `demo.${role.toLowerCase()}.${farmId.slice(0, 8)}@zizifarm.app`;
}

// Create (or refresh) a demo member with an email login.
// Calling it again resets the password and reactivates the
// membership; workers get two pending tasks, never duplicated.
export async function ensureDemoMember({
  farmId,
  role = "WORKER",
  email = demoEmail(farmId, role),
  password = demoPassword(),
  name = `Demo ${LABELS[role]}`,
  actorId = null,
}) {
  if (!DEMO_ROLES.includes(role)) {
    throw Object.assign(new Error("Invalid demo role"), { status: 400 });
  }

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

  // Never turn an existing owner into a demo member.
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
    update: { role, revokedAt: null, expiresAt: null },
    create: { farmId, userId: user.id, role },
  });

  let tasksCreated = 0;

  for (const task of role === "WORKER" ? DEMO_TASKS : []) {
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
      action: `Demo ${LABELS[role].toLowerCase()} added to the farm`,
    },
  });

  return {
    role,
    name: user.name,
    email: normalizedEmail,
    password,
    tasksCreated,
  };
}
