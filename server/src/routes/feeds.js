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

router.get(
  "/",

  permit("OWNER", "MANAGER", "WORKER", "VIEWER"),

  async (req, res) => {
    const farmId = req.farmId;

    // Latest 7 local days (including today) and the 7 before.
    const since = kenyaMidnight(13);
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

        recordedAt: { gte: since },
      },

      include: {
        animal: {
          select: { id: true, name: true, tag: true, species: true },
        },
        group: {
          select: { id: true, name: true, code: true, species: true },
        },
      },

      orderBy: { recordedAt: "desc" },
    });

    // recordedBy is a plain user id, so look the names up once.
    const users = await db.user.findMany({
      where: { id: { in: [...new Set(records.map((item) => item.recordedBy))] } },
      select: { id: true, name: true },
    });

    const names = new Map(users.map((user) => [user.id, user.name]));

    const totals = { today: 0, week: 0, previousWeek: 0 };
    const byTarget = new Map();

    const list = records.map((record) => {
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

      byTarget: [...byTarget.values()]
        .map((item) => ({ ...item, kg: round(item.kg) }))
        .sort((a, b) => b.kg - a.kg),

      records: list,

      targets: { groups, animals },
    });
  }
);

export default router;
