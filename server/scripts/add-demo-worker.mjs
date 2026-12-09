// Add a demo WORKER to an existing farm, with an email login (no SMS needed),
// plus two pending tasks so the Remote Owner flow can be shown end to end.
// The same logic powers the owner-only "Add demo worker" button.
//
// Usage (from server/):
//   node scripts/add-demo-worker.mjs "<farm name or id>" [email] [password] [name]
//
// Safe to run more than once: it reuses the user, membership and tasks,
// and resets the password to the one given (or a new random one).
import "dotenv/config";

import { db } from "../src/config/db.js";
import { ensureDemoWorker } from "../src/services/demoWorker.js";

const [farmArg, email, password, name] = process.argv.slice(2);

if (!farmArg) {
  console.error('Usage: node scripts/add-demo-worker.mjs "<farm name or id>" [email] [password] [name]');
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

  const worker = await ensureDemoWorker({
    farmId: farms[0].id,
    ...(email ? { email } : {}),
    ...(password ? { password } : {}),
    ...(name ? { name } : {}),
  });

  console.log(`Demo worker ready on "${farms[0].name}"`);
  console.log(`  Login email:    ${worker.email}`);
  console.log(`  Login password: ${worker.password}`);
  console.log(`  New tasks:      ${worker.tasksCreated} (existing ones kept)`);
} finally {
  await db.$disconnect();
}
