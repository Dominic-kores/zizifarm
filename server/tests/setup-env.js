import dotenv from "dotenv";

// Point integration tests at the isolated test database.
// Loaded before any test module, so it wins over .env.
dotenv.config({ path: ".env.test", override: true });
