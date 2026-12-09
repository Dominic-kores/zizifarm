import AfricaTalking from "africastalking";

import { env } from "../config/env.js";

// Send one SMS through Africa's Talking.
// In console mode the message is only logged (no charges).
export async function sendSms(phone, message, logLabel = "SMS") {
  if (env.SMS_MODE === "console") {
    console.log(`[LOCAL ${logLabel}] ${phone}: ${message}`);

    return;
  }

  // Select sandbox or live SMS configuration.
  const username =
    env.SMS_MODE === "sandbox"
      ? "sandbox"
      : process.env.AT_USERNAME;

  const apiKey = process.env.AT_API_KEY;

  if (!username || !apiKey) {
    throw new Error("SMS credentials missing");
  }

  const client = AfricaTalking({
    username,
    apiKey,
  });

  const result = await client.SMS.send({
    to: [phone],
    message,
  });

  const recipients =
    result.SMSMessageData?.Recipients || [];

  // Verify that the SMS provider accepted the request.
  const accepted = recipients.some((recipient) =>
    [100, 101, 102].includes(
      Number(recipient.statusCode)
    )
  );

  if (!accepted) {
    throw new Error("SMS provider rejected request");
  }
}

// Send a six-digit temporary verification code.
export function sendOtp(phone, code) {
  return sendSms(
    phone,
    `Your Zizifarm verification code is ${code}. ` +
      "It expires in five minutes.",
    "OTP"
  );
}

// Send a farm invitation token to the invited phone.
export function sendInvitation(phone, { farmName, role, token }) {
  return sendSms(
    phone,
    `You're invited to join ${farmName} on Zizifarm as ` +
      `${role.toLowerCase()}. Sign up with this number, then ` +
      `paste this token under "Join an existing farm": ${token} ` +
      "(expires in 24 hours)",
    "INVITE"
  );
}
