import AfricaTalking from "africastalking";

import { env } from "../config/env.js";

// Send a six-digit temporary verification code.
export async function sendOtp(phone, code) {
  // Development mode avoids external SMS charges.
  if (env.SMS_MODE === "console") {
    console.log(`[LOCAL OTP] ${phone}: ${code}`);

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

    message:
      `Your Zizifarm verification code is ${code}. ` +
      "It expires in five minutes.",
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