import { Prisma } from "@prisma/client";

import { db } from "../config/db.js";

import { feedType } from "./feedTypes.js";

// Cumulative production types. WEIGHT is an observation, not output,
// so it is never summed.
export const TREND_TYPES = ["MILK", "EGGS", "FEED", "WOOL"];

const DAY = 86400000;

// Kenya has no daylight saving: a fixed UTC+3 offset gives the local day.
const EAT_OFFSET = 3 * 3600000;

const kenyaDay = (date) =>
  new Date(date.getTime() + EAT_OFFSET).toISOString().slice(0, 10);

// Daily production totals for the last `days` Kenya-local days,
// split by type and species.
export async function productionTrends(farmId, days = 14) {
  // Start at Kenya-local midnight, `days - 1` days ago.
  const today = kenyaDay(new Date());
  const since = new Date(
    Date.parse(`${today}T00:00:00+03:00`) - (days - 1) * DAY
  );

  const rows = await db.$queryRaw`
    SELECT
      to_char(p."recordedAt" + interval '3 hours', 'YYYY-MM-DD') AS day,
      p.type::text AS type,
      COALESCE(a.species, g.species)::text AS species,
      SUM(p.quantity)::float8 AS total
    FROM "ProductionLog" p
    LEFT JOIN "Animal" a ON a.id = p."animalId"
    LEFT JOIN "AnimalGroup" g ON g.id = p."groupId"
    WHERE (a."farmId" = ${farmId}::uuid OR g."farmId" = ${farmId}::uuid)
      AND p."recordedAt" >= ${since}
      AND p.type::text IN (${Prisma.join(TREND_TYPES)})
    GROUP BY 1, 2, 3
  `;

  // Feed split by feed type for each day (the type lives in the notes).
  const feeds = await db.productionLog.findMany({
    where: {
      type: "FEED",
      OR: [{ animal: { farmId } }, { group: { farmId } }],
      recordedAt: { gte: since },
    },
    select: { quantity: true, notes: true, recordedAt: true },
  });

  const empty = () =>
    Object.fromEntries(TREND_TYPES.map((type) => [type, 0]));

  // One entry per day, including days with no records.
  const daily = Array.from({ length: days }, (_, index) => ({
    date: kenyaDay(new Date(since.getTime() + index * DAY)),
    ...empty(),
  }));

  const byDate = new Map(daily.map((item) => [item.date, item]));

  // Totals for the latest 7 days against the 7 days before.
  const half = days - 7;
  const currentStart = daily[Math.max(half, 0)].date;
  const bySpecies = {};
  const current = empty();
  const previous = empty();

  for (const row of rows) {
    const total = Number(row.total) || 0;
    const day = byDate.get(row.day);

    if (!day) continue;

    day[row.type] += total;

    if (row.day >= currentStart) {
      current[row.type] += total;

      bySpecies[row.species] ??= empty();
      bySpecies[row.species][row.type] += total;
    } else {
      previous[row.type] += total;
    }
  }

  const round = (value) => Math.round(value * 1000) / 1000;

  // feedByType: { "Hay": 12.5, "Dairy meal": 4 } on each day.
  for (const item of daily) item.feedByType = {};

  for (const feed of feeds) {
    const day = byDate.get(kenyaDay(feed.recordedAt));

    if (!day) continue;

    const type = feedType(feed.notes);

    day.feedByType[type] = round(
      (day.feedByType[type] || 0) + Number(feed.quantity)
    );
  }

  for (const item of daily) {
    for (const type of TREND_TYPES) item[type] = round(item[type]);
  }

  return {
    since: since.toISOString(),
    daily,
    current,
    previous,
    bySpecies: Object.entries(bySpecies).map(([species, totals]) => ({
      species,
      ...totals,
    })),
  };
}
