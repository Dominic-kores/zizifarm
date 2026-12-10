import { Router } from "express";

import { db } from "../config/db.js";

import { authenticate, permit } from "../middleware/security.js";

// Farm-wide view of feed consumption.
//
// Feed records are ordinary FEED production records on a group
// or an animal, so they are created and edited through the
// existing /groups/:id/production and /animals/:id/production routes.
const router = Router({ mergeParams: true });

router.use(authenticate);

const DAY = 86400000;

// Kenya has no daylight saving, so local midnight is a fixed offset.
const kenyaMidnight = (daysAgo = 0) => {
  const today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);

  return new Date(Date.parse(`${today}T00:00:00+03:00`) - daysAgo * DAY);
};

// Common feeds on Kenyan livestock farms, offered as suggestions.
// The Feeds form saves the chosen name at the start of the notes,
// as "<feed> — <notes>", which is how analytics finds the feed type.
export const FEED_TYPES = [
  "Dairy meal",
  "Hay",
  "Napier grass",
  "Silage",
  "Maize germ",
  "Mineral lick",
  "Chick mash",
  "Growers mash",
  "Layers mash",
  "Broiler starter",
  "Broiler finisher",
  "Pig creep feed",
  "Sow and weaner meal",
  "Pig finisher",
];

const known = new Map(FEED_TYPES.map((name) => [name.toLowerCase(), name]));

// Work out the feed type from a record's notes.
export function feedType(notes) {
  const text = (notes || "").trim();

  if (!text) return "Not specified";

  const head = text.split(" — ")[0].trim();

  if (known.has(head.toLowerCase())) return known.get(head.toLowerCase());

  // A typed feed name from the Feeds form, e.g. "Brewers waste — ...".
  if (text.includes(" — ") && head.length <= 80) return head;

  return "Not specified";
}

router.get(
  "/",

  permit("OWNER", "MANAGER", "WORKER", "VIEWER"),

  async (req, res) => {
    const farmId = req.farmId;

    // Latest 7 local days (including today) and the 7 before.
    const since = kenyaMidnight(13);

    // Analytics: latest 30 local days and the 30 before.
    const analyticsSince = kenyaMidnight(59);
    const monthStart = kenyaMidnight(29);
    const weekStart = kenyaMidnight(6);
    const todayStart = kenyaMidnight(0);

    // Groups and animals that feed can be recorded against.
    const [groups, animals] = await Promise.all([
      db.animalGroup.findMany({
        where: { farmId, deletedAt: null, currentCount: { gt: 0 } },
        select: { id: true, name: true, code: true, species: true, currentCount: true },
        orderBy: { name: "asc" },
      }),

      db.animal.findMany({
        where: { farmId, deletedAt: null },
        select: { id: true, name: true, tag: true, species: true },
        orderBy: { name: "asc" },
        take: 500,
      }),
    ]);

    const records = await db.productionLog.findMany({
      where: {
        type: "FEED",

        OR: [
          { animal: { farmId } },
          { group: { farmId } },
        ],

        recordedAt: { gte: analyticsSince },
      },

      include: {
        animal: {
          select: { id: true, name: true, tag: true, species: true },
        },
        group: {
          select: { id: true, name: true, code: true, species: true, currentCount: true },
        },
      },

      orderBy: { recordedAt: "desc" },
    });

    // Recent records (last 14 days) are listed individually.
    const recent = records.filter((record) => record.recordedAt >= since);

    // recordedBy is a plain user id, so look the names up once.
    const users = await db.user.findMany({
      where: { id: { in: [...new Set(recent.map((item) => item.recordedBy))] } },
      select: { id: true, name: true },
    });

    const names = new Map(users.map((user) => [user.id, user.name]));

    const totals = { today: 0, week: 0, previousWeek: 0 };
    const byTarget = new Map();

    // ---------- Analytics over 60 days ----------

    const dayKey = (date) =>
      new Date(date.getTime() + 3 * 3600000).toISOString().slice(0, 10);

    const daily = Array.from({ length: 30 }, (_, index) => ({
      date: dayKey(new Date(monthStart.getTime() + index * DAY)),
      kg: 0,
      byType: {},
    }));

    const byDay = new Map(daily.map((item) => [item.date, item]));
    const month = { current: 0, previous: 0 };
    const byType = new Map();

    for (const record of records) {
      const kg = Number(record.quantity);

      if (record.recordedAt >= monthStart) {
        month.current += kg;

        const type = feedType(record.notes);

        const day = byDay.get(dayKey(record.recordedAt));

        if (day) {
          day.kg += kg;
          day.byType[type] = (day.byType[type] || 0) + kg;
        }

        byType.set(type, (byType.get(type) || 0) + kg);
      } else {
        month.previous += kg;
      }
    }

    const list = recent.map((record) => {
      const kg = Number(record.quantity);
      const target = record.group
        ? { kind: "group", ...record.group, label: `${record.group.name} (${record.group.code})` }
        : { kind: "animal", ...record.animal, label: `${record.animal.name} (${record.animal.tag})` };

      if (record.recordedAt >= weekStart) {
        totals.week += kg;

        if (record.recordedAt >= todayStart) totals.today += kg;

        const entry = byTarget.get(target.id) || { ...target, kg: 0 };
        entry.kg += kg;
        byTarget.set(target.id, entry);
      } else {
        totals.previousWeek += kg;
      }

      return {
        id: record.id,
        quantity: kg,
        notes: record.notes,
        recordedAt: record.recordedAt,
        createdAt: record.createdAt,
        recordedBy: record.recordedBy,
        recordedByName: names.get(record.recordedBy) || "Former member",
        target,
      };
    });

    const round = (value) => Math.round(value * 1000) / 1000;

    res.json({
      totals: {
        today: round(totals.today),
        week: round(totals.week),
        previousWeek: round(totals.previousWeek),
      },

      // perHeadDaily: average kg per animal per day over the last 7 days,
      // using the group's current size.
      byTarget: [...byTarget.values()]
        .map((item) => ({
          ...item,
          kg: round(item.kg),
          perHeadDaily: round(item.kg / 7 / (item.kind === "group" ? item.currentCount || 1 : 1)),
        }))
        .sort((a, b) => b.kg - a.kg),

      analytics: {
        daily: daily.map((item) => ({
          ...item,
          kg: round(item.kg),
          byType: Object.fromEntries(
            Object.entries(item.byType).map(([type, kg]) => [type, round(kg)])
          ),
        })),

        month: {
          current: round(month.current),
          previous: round(month.previous),
          dailyAverage: round(month.current / 30),
        },

        byType: [...byType.entries()]
          .map(([feed, kg]) => ({ feed, kg: round(kg) }))
          .sort((a, b) => b.kg - a.kg),
      },

      feedTypes: FEED_TYPES,

      records: list,

      targets: { groups, animals },
    });
  }
);

export default router;
