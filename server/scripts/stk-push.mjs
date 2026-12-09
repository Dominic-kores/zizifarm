// Send one Daraja SANDBOX STK push and then poll its status.
// Usage (from server/): node scripts/stk-push.mjs .env <phone> [amount]
import fs from "node:fs";

const [envPath, rawPhone, amount = "1"] = process.argv.slice(2);
// Accept 07…, 01…, +2547…, 2547… and convert to 2547XXXXXXXX.
const phone = String(rawPhone || "").replace(/[\s-]/g, "").replace(/^\+/, "").replace(/^0/, "254");
const env = Object.fromEntries(
  fs.readFileSync(envPath, "utf8").split("\n")
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")])
);

if (env.MPESA_ENV !== "sandbox") throw new Error("Refusing: this script is sandbox-only");
if (!/^2547\d{8}$|^2541\d{8}$/.test(phone)) throw new Error("Phone must look like 2547XXXXXXXX");

const BASE = "https://sandbox.safaricom.co.ke";
const basic = Buffer.from(`${env.MPESA_CONSUMER_KEY}:${env.MPESA_CONSUMER_SECRET}`).toString("base64");
const tok = await (await fetch(`${BASE}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: `Basic ${basic}` } })).json();
if (!tok.access_token) throw new Error("OAuth failed: " + JSON.stringify(tok));

const ts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
  .formatToParts(new Date()).filter((p) => p.type !== "literal").map((p) => p.value).join("");
const password = Buffer.from(env.MPESA_SHORTCODE + env.MPESA_PASSKEY + ts).toString("base64");
const post = async (path, body) => (await fetch(BASE + path, { method: "POST", headers: { Authorization: `Bearer ${tok.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();

const push = await post("/mpesa/stkpush/v1/processrequest", {
  BusinessShortCode: env.MPESA_SHORTCODE, Password: password, Timestamp: ts,
  TransactionType: "CustomerPayBillOnline", Amount: Number(amount),
  PartyA: phone, PartyB: env.MPESA_SHORTCODE, PhoneNumber: phone,
  CallBackURL: "https://zizifarm-production.up.railway.app/api/health",
  AccountReference: "ZizifarmTest", TransactionDesc: "Zizifarm test",
});
console.log("STK push:", push.ResponseCode === "0" ? "accepted — check the phone" : JSON.stringify(push));
if (push.ResponseCode !== "0") process.exit(1);

// Poll for up to ~90 seconds.
for (let i = 0; i < 9; i++) {
  await new Promise((r) => setTimeout(r, 10000));
  const q = await post("/mpesa/stkpushquery/v1/query", { BusinessShortCode: env.MPESA_SHORTCODE, Password: password, Timestamp: ts, CheckoutRequestID: push.CheckoutRequestID });
  if (q.ResultCode !== undefined) { console.log("Result:", q.ResultCode, q.ResultDesc); process.exit(0); }
  console.log("…", q.errorMessage || "waiting");
}
console.log("No final result yet.");
