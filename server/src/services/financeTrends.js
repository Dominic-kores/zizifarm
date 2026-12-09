import { db } from "../config/db.js";

import { activity } from "./activity.js";

// ==========================================
// SALES AND EXPENDITURE CHANGE DETECTION
// ==========================================

const DAY = 86400000;

// Compare the latest 30 days with the 30 days before.
export const PERIOD_DAYS = 30;

// An alert needs a large relative change and a meaningful amount,
// so small farms are not flooded with notifications.
export const ALERT_CHANGE_PCT = 30;
export const ALERT_MIN_MINOR = 100000; // KES 1,000

// The same alert is not repeated within this window.
const ALERT_REPEAT_DAYS = 7;

// At most this many alerts are raised at once.
const MAX_ALERTS = 3;

function changePct(current, previous) {
  if (!previous) return null;

  return Math.round(((current - previous) / previous) * 100);
}

// Sum transactions for one period, by type and by category.
async function periodTotals(farmId, from, to) {
  const rows = await db.transaction.groupBy({
    by: ["type", "category"],

    where: {
      farmId,
      recordedAt: { gte: from, lt: to },
    },

    _sum: { amountMinor: true },
  });

  return rows.map((row) => ({
    type: row.type,
    category: row.category,
    amountMinor: Number(row._sum.amountMinor || 0),
  }));
}

// Build a comparison of the latest period against the previous one.
// Amounts are integer minor units (cents).
export async function financeTrends(farmId, now = new Date()) {
  const end = new Date(now.getTime() + 1);
  const middle = new Date(end.getTime() - PERIOD_DAYS * DAY);
  const start = new Date(middle.getTime() - PERIOD_DAYS * DAY);

  const [current, previous] = await Promise.all([
    periodTotals(farmId, middle, end),
    periodTotals(farmId, start, middle),
  ]);

  const total = (rows, type) =>
    rows
      .filter((row) => row.type === type)
      .reduce((sum, row) => sum + row.amountMinor, 0);

  const totals = ["INCOME", "EXPENSE"].map((type) => {
    const now = total(current, type);
    const before = total(previous, type);

    return {
      type,
      currentMinor: now,
      previousMinor: before,
      changePct: changePct(now, before),
    };
  });

  // Every category seen in either period.
  const keys = new Map();

  for (const row of [...current, ...previous]) {
    keys.set(`${row.type}|${row.category}`, {
      type: row.type,
      category: row.category,
    });
  }

  const categories = [...keys.values()].map(({ type, category }) => {
    const pick = (rows) =>
      rows.find(
        (row) => row.type === type && row.category === category
      )?.amountMinor || 0;

    const now = pick(current);
    const before = pick(previous);

    return {
      type,
      category,
      currentMinor: now,
      previousMinor: before,
      changePct: changePct(now, before),
    };
  });

  return {
    periodDays: PERIOD_DAYS,
    totals,
    categories,
  };
}

// Plain amounts for messages, e.g. "KES 12,500".
function kes(minor) {
  return "KES " + Math.round(minor / 100).toLocaleString("en-KE");
}

// Turn trends into alert messages. Pure function, easy to test.
// Each alert has a stable key so it is not repeated too often.
export function trendAlerts(trends) {
  const rows = [
    ...trends.totals.map((row) => ({
      ...row,
      label: row.type === "INCOME" ? "Total sales" : "Total spending",
    })),

    ...trends.categories.map((row) => ({
      ...row,
      label: `${row.category} ${
        row.type === "INCOME" ? "sales" : "spending"
      }`,
    })),
  ];

  return rows
    .filter((row) =>
      row.changePct !== null &&
      Math.abs(row.changePct) >= ALERT_CHANGE_PCT &&
      Math.max(row.currentMinor, row.previousMinor) >= ALERT_MIN_MINOR
    )
    // Largest swings first.
    .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))
    .slice(0, MAX_ALERTS)
    .map((row) => {
      const direction = row.changePct > 0 ? "up" : "down";

      const key = `Finance alert: ${row.label} ${direction}`;

      return {
        key,

        message:
          `${key} ${Math.abs(row.changePct)}% in the last ` +
          `${trends.periodDays} days (${kes(row.currentMinor)} vs ` +
          `${kes(row.previousMinor)} the 30 days before)`,
      };
    });
}

// Check for notable changes after money is recorded, and notify
// owners and managers. Never throws: a failed check must not undo
// or repeat the financial operation that triggered it.
export async function financeAlerts(req) {
  try {
    const alerts = trendAlerts(await financeTrends(req.farmId));

    const since = new Date(Date.now() - ALERT_REPEAT_DAYS * DAY);

    for (const alert of alerts) {
      const recent = await db.activityLog.findFirst({
        where: {
          farmId: req.farmId,
          action: { startsWith: alert.key },
          createdAt: { gte: since },
        },

        select: { id: true },
      });

      if (!recent) {
        // activity() logs it for Remote Owner and notifies leaders.
        await activity(req, alert.message);
      }
    }
  } catch (error) {
    console.error("Finance alert check failed", error.name);
  }
}
