import "dotenv/config";
import { z } from "zod";

// Validate essential application configuration at startup.
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  PORT: z.coerce.number()
    .int()
    .min(1)
    .max(65535)
    .default(5001),

  CLIENT_URL: z.string().url(),

  DATABASE_URL: z.string().min(1),

  JWT_SECRET: z.string().min(32),

  OTP_SECRET: z.string().min(32),

  SMS_MODE: z
    .enum(["console", "sandbox", "live"])
    .default("console"),

  // Selects the Safaricom Daraja environment.
  MPESA_ENV: z
    .enum(["sandbox", "production"])
    .default("sandbox"),

  // Paybill uses MPESA_SHORTCODE as the receiving account.
  // Till (Buy Goods) sends money to MPESA_TILL_NUMBER, while
  // MPESA_SHORTCODE holds the store number used for the password.
  MPESA_TRANSACTION_TYPE: z
    .enum(["paybill", "till"])
    .default("paybill"),

  MPESA_TILL_NUMBER: z.string().optional(),

  // Enables the owner-only "Add demo worker" button.
  DEMO_TOOLS_ENABLED: z
    .enum(["true", "false"])
    .default("false"),

  // Live mode accepts real card payments.
  STRIPE_MODE: z
    .enum(["test", "live"])
    .default("test"),

  ANTHROPIC_MODEL: z
    .literal("claude-haiku-5-5")
    .default("claude-haiku-5-5"),

  TRUST_PROXY: z.coerce.number()
    .int()
    .nonnegative()
    .default(0),
});

// Fail early rather than starting with invalid configuration.
export const env = schema.parse(process.env);

// Prevent accidentally publishing OTP codes in production logs.
if (
  env.NODE_ENV === "production" &&
  env.SMS_MODE === "console"
) {
  throw new Error(
    "Production requires a configured SMS provider"
  );
}

// A till payment needs the till number that receives the money.
if (
  env.MPESA_TRANSACTION_TYPE === "till" &&
  !env.MPESA_TILL_NUMBER
) {
  throw new Error(
    "MPESA_TILL_NUMBER is required when MPESA_TRANSACTION_TYPE=till"
  );
}

// Keep authentication secrets independent.
if (env.JWT_SECRET === env.OTP_SECRET) {
  throw new Error("JWT and OTP secrets must be different");
}