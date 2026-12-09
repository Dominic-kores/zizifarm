import dotenv from "dotenv";

// Point integration tests at the isolated test database.
// Loaded before any test module, so it wins over .env.
dotenv.config({ path: ".env.test", override: true });

// Tests must never send real SMS, whatever the local .env says.
process.env.SMS_MODE = "console";

// Demo tools start off; individual tests turn them on.
process.env.DEMO_TOOLS_ENABLED = "false";
