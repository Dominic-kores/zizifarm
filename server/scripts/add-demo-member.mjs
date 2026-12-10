// Add a demo team member (MANAGER, WORKER, VET or VIEWER) to an existing farm,
// with an email login (no SMS needed). Workers also get two pending tasks so
// the Remote Owner flow can be shown end to end.
// The same logic powers the owner-only "Add demo member" button.
//
// Usage (from server/):
//   node scripts/add-demo-member.mjs "<farm name or id>" [role] [email] [password] [name]
//   Leave email as "" to build it from the name (e.g. jane.wanjiru.<farm>@zizifarm.app).
//   role defaults to WORKER
//
// Safe to run more than once: it reuses the user, membership and tasks,
// and resets the password to the one given (or a new random one).
import "dotenv/config";

import { db } from "../src/config/db.js";
import { ensureDemoMember, DEMO_ROLES } from "../src/services/demoMember.js";

const [farmArg, roleArg = "WORKER", email, password, name] = process.argv.slice(2);
const role = roleArg.toUpperCase();

if (!farmArg) {
  console.error('Usage: node scripts/add-demo-member.mjs "<farm name or id>" [role] [email] [password] [name]');
  process.exit(1);
}

if (!DEMO_ROLES.includes(role)) {
  console.error(`Role must be one of: ${DEMO_ROLES.join(", ")}`);
  process.exit(1);
}

if (password && password.length < 10) {
  console.error("Password must be at least 10 characters (the login form requires it).");
  process.exit(1);
}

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

  const member = await ensureDemoMember({
    farmId: farms[0].id,
    role,
    ...(email ? { email } : {}),
    // A typed name builds the login email when none is given.
    ...(password ? { password } : {}),
    ...(name ? { name } : {}),
  });

  console.log(`Demo ${role.toLowerCase()} ready on "${farms[0].name}"`);
  console.log(`  Login email:    ${member.email}`);
  console.log(`  Login password: ${member.password}`);

  if (role === "WORKER") {
    console.log(`  New tasks:      ${member.tasksCreated} (existing ones kept)`);
  }
} finally {
  await db.$disconnect();
}
