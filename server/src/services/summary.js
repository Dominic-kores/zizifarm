import { db } from "../config/db.js";

import { SPECIES } from "../config/livestock.js";

import { farmSpecies } from "./farmSpecies.js";

import {
  financialSummary,
} from "./finance.js";

import { financeTrends } from "./financeTrends.js";

import { productionTrends } from "./productionTrends.js";

// Generate current population and recent operational statistics.
export async function farmSummary(farmId) {
  // Use a rolling seven-day reporting period.
  const since = new Date(
    Date.now() - 7 * 86400000
  );

  // Execute independent database queries concurrently.
  // Promise.all reduces unnecessary sequential waiting.
  const [
    individuals,
    groups,
    production,
    mortality,
    totalTasks,
    verifiedTasks,
    pendingExpenses,
    healthDatesDue,
    finances,
    kept,
    trends,
    productionTrend,
  ] = await Promise.all([

    // --------------------------------------
    // INDIVIDUAL ANIMAL POPULATION
    // --------------------------------------

    db.animal.groupBy({
      by: ["species"],

      where: {
        farmId,
        deletedAt: null,
      },

      _count: {
        _all: true,
      },
    }),

    // --------------------------------------
    // GROUP AND BATCH POPULATION
    // --------------------------------------

    db.animalGroup.groupBy({
      by: ["species"],

      where: {
        farmId,
        deletedAt: null,
      },

      _sum: {
        currentCount: true,
      },

      _count: {
        _all: true,
      },
    }),

    // --------------------------------------
    // PRODUCTION TOTALS
    // --------------------------------------

    db.productionLog.groupBy({
      by: ["type"],

      where: {
        OR: [
          {
            animal: { farmId },
          },
          {
            group: { farmId },
          },
        ],

        recordedAt: {
          gte: since,
        },

        // Weight observations are not cumulative production.
        // Never add average group weights together.
        type: {
          in: [
            "MILK",
            "EGGS",
            "FEED",
            "WOOL",
          ],
        },
      },

      _sum: {
        quantity: true,
      },
    }),

    // --------------------------------------
    // RECENT GROUP MORTALITY
    // --------------------------------------

    db.populationMovement.aggregate({
      where: {
        group: { farmId },

        type: "DEATH",

        recordedAt: {
          gte: since,
        },
      },

      _sum: {
        count: true,
      },
    }),

    // --------------------------------------
    // WORKER TASK STATISTICS
    // --------------------------------------

    db.task.count({
      where: {
        farmId,
      },
    }),

    db.task.count({
      where: {
        farmId,
        status: "VERIFIED",
      },
    }),

    // --------------------------------------
    // PENDING EXPENSE REQUESTS
    // --------------------------------------

    db.expenseRequest.count({
      where: {
        farmId,
        status: "PENDING",
      },
    }),

    // --------------------------------------
    // HEALTH FOLLOW-UP DATES REACHED
    // --------------------------------------

    db.healthRecord.count({
      where: {
        OR: [
          {
            animal: {
              farmId,
              deletedAt: null,
            },
          },
          {
            group: {
              farmId,
              deletedAt: null,
            },
          },
        ],

        dueAt: {
          lte: new Date(),
        },
      },
    }),

    // --------------------------------------
    // FINANCIAL SUMMARY
    // --------------------------------------

    financialSummary(
      farmId,
      since
    ),

    farmSpecies(farmId),

    // --------------------------------------
    // SALES AND EXPENDITURE: LAST 30 DAYS
    // VERSUS THE 30 DAYS BEFORE
    // --------------------------------------

    financeTrends(farmId),

    // --------------------------------------
    // DAILY PRODUCTION: LAST 14 DAYS
    // --------------------------------------

    productionTrends(farmId),
  ]);

  // Return every species the farm keeps, even before any are
  // registered, plus any other species that still has animals.
  const hasAnimals = (species) =>
    individuals.some((item) => item.species === species) ||
    groups.some((item) => item.species === species);

  const population = SPECIES.filter(
    (species) => kept.includes(species) || hasAnimals(species)
  ).map((species) => ({
    species,

    individualCount:
      individuals.find(
        (item) => item.species === species
      )?._count._all || 0,

    groupCount:
      groups.find(
        (item) => item.species === species
      )?._count._all || 0,

    groupPopulation:
      groups.find(
        (item) => item.species === species
      )?._sum.currentCount || 0,
  }));

  // Retrieve the total quantity for each production category.
  const total = (type) =>
    Number(
      production.find(
        (record) => record.type === type
      )?._sum.quantity || 0
    );

  // Keep the response compatible with the existing React UI.
  return {
    periodStart: since.toISOString(),

    population,

    totalIndividualAnimals: population.reduce(
      (sum, item) =>
        sum + item.individualCount,

      0
    ),

    totalGroupAnimals: population.reduce(
      (sum, item) =>
        sum + item.groupPopulation,

      0
    ),

    production: {
      milkLitres: total("MILK"),

      eggs: total("EGGS"),

      feedKg: total("FEED"),

      woolKg: total("WOOL"),

      groupDeaths:
        mortality._sum.count || 0,
    },

    operations: {
      totalTasks,
      verifiedTasks,
      pendingExpenses,
      healthDatesDue,
    },

    finances,

    financeTrends: trends,

    productionTrends: productionTrend,
  };
}