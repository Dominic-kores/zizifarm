import { env } from "../config/env.js";
import { fail } from "../middleware/security.js";

// Daraja environments. Sandbox is the default so that
// live charges require an explicit MPESA_ENV=production.
const DARAJA_URLS = {
  sandbox: "https://sandbox.safaricom.co.ke",
  production: "https://api.safaricom.co.ke",
};

const BASE_URL = DARAJA_URLS[env.MPESA_ENV];

// Cache the OAuth access token until shortly before expiration.
let cachedToken = null;
let tokenExpiresAt = 0;

// ==========================================
// VALIDATE DARAJA CONFIGURATION
// ==========================================

function mpesaConfig() {
  const config = {
    key: process.env.MPESA_CONSUMER_KEY,
    secret: process.env.MPESA_CONSUMER_SECRET,
    shortcode: process.env.MPESA_SHORTCODE,
    passkey: process.env.MPESA_PASSKEY,
    callbackBase: process.env.MPESA_CALLBACK_BASE_URL,
    callbackSecret: process.env.MPESA_CALLBACK_SECRET,
  };

  if (
    process.env.MPESA_ENABLED !== "true" ||
    Object.values(config).some((value) => !value) ||
    !config.callbackBase.startsWith("https://") ||
    config.callbackSecret.length < 32
  ) {
    fail(503, "M-Pesa not configured");
  }

  return config;
}

// ==========================================
// DARAJA OAUTH AUTHENTICATION
// ==========================================

export async function getAccessToken() {
  const config = mpesaConfig();

  // Reuse a valid cached token.
  if (
    cachedToken &&
    Date.now() < tokenExpiresAt
  ) {
    return cachedToken;
  }

  // Basic authentication uses the consumer key and secret.
  const basic = Buffer.from(
    `${config.key}:${config.secret}`
  ).toString("base64");

  const response = await fetch(
    `${BASE_URL}/oauth/v1/generate?grant_type=client_credentials`,

    {
      headers: {
        Authorization: `Basic ${basic}`,
      },

      signal: AbortSignal.timeout(15000),
    }
  );

  const data = await response.json();

  if (!response.ok || !data.access_token) {
    throw new Error("Daraja OAuth failed");
  }

  cachedToken = data.access_token;

  // Refresh the token 60 seconds before expiration.
  tokenExpiresAt =
    Date.now() +
    Math.max(
      0,
      Number(data.expires_in || 3600) - 60
    ) * 1000;

  return cachedToken;
}

// ==========================================
// GENERATE DARAJA REQUEST CREDENTIALS
// ==========================================

function credentials() {
  const config = mpesaConfig();

  // Generate the timestamp using Kenya's local time.
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",

    year: "numeric",
    month: "2-digit",
    day: "2-digit",

    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",

    hourCycle: "h23",
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value])
  );

  const Timestamp =
    values.year +
    values.month +
    values.day +
    values.hour +
    values.minute +
    values.second;

  return {
    BusinessShortCode: config.shortcode,

    Timestamp,

    Password: Buffer.from(
      config.shortcode +
      config.passkey +
      Timestamp
    ).toString("base64"),
  };
}

// ==========================================
// REUSABLE DARAJA POST REQUEST
// ==========================================

async function post(path, payload) {
  const token = await getAccessToken();

  const response = await fetch(
    `${BASE_URL}${path}`,

    {
      method: "POST",

      headers: {
        Authorization: `Bearer ${token}`,

        "Content-Type": "application/json",
      },

      body: JSON.stringify(payload),

      signal: AbortSignal.timeout(20000),
    }
  );

  const data = await response.json();

  if (!response.ok) {
    // Daraja explains rejections in errorCode / errorMessage.
    console.error(
      "Daraja request failed",
      path,
      response.status,
      data?.errorCode,
      data?.errorMessage
    );

    throw new Error("Daraja API request failed");
  }

  return data;
}

// ==========================================
// INITIATE M-PESA STK PUSH
// ==========================================

export async function initiateMpesa(payment) {
  const config = mpesaConfig();

  const phone = payment.phone.replace("+", "");

  // M-Pesa Express accepts whole shilling amounts.
  if (payment.amountMinor % 100 !== 0) {
    fail(400, "M-Pesa requires whole shillings");
  }

  // Callback associates the event with an internal payment.
  const callback =
    config.callbackBase.replace(/\/$/, "") +
    `/api/payments/mpesa/callback/` +
    `${config.callbackSecret}/${payment.id}`;

  return post(
    "/mpesa/stkpush/v1/processrequest",

    {
      ...credentials(),

      TransactionType:
        env.MPESA_TRANSACTION_TYPE === "till"
          ? "CustomerBuyGoodsOnline"
          : "CustomerPayBillOnline",

      Amount: payment.amountMinor / 100,

      PartyA: phone,

      PartyB:
        env.MPESA_TRANSACTION_TYPE === "till"
          ? env.MPESA_TILL_NUMBER
          : config.shortcode,

      PhoneNumber: phone,

      CallBackURL: callback,

      AccountReference:
        `ZF${payment.id.replace(/-/g, "").slice(0, 10)}`,

      TransactionDesc: "Zizifarm sale",
    }
  );
}

// ==========================================
// QUERY PAYMENT STATUS
// ==========================================

// The callback alone does not prove payment success.
// Perform an authenticated request to Daraja.
export function queryMpesa(providerId) {
  return post(
    "/mpesa/stkpushquery/v1/query",

    {
      ...credentials(),

      CheckoutRequestID: providerId,
    }
  );
}