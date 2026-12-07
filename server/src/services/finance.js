import { db } from "../config/db.js";

// Calculate recorded income and expenditure.
//
// since is optional:
// - Without since: all recorded dates.
// - With since: a specific reporting period.
export async function financialSummary(farmId, since) {
  const records = await db.transaction.groupBy({
    by: [
      "type",
      "method",
    ],

    where: {
      farmId,

      ...(since
        ? {
            recordedAt: {
              gte: since,
            },
          }
        : {}),
    },

    _sum: {
      amountMinor: true,
    },
  });

  // Reusable aggregation helper.
  const sum = (predicate) =>
    records
      .filter(predicate)
      .reduce(
        (total, record) =>
          total + Number(
            record._sum.amountMinor || 0
          ),

        0
      );

  const incomeMinor = sum(
    (record) => record.type === "INCOME"
  );

  const expenseMinor = sum(
    (record) => record.type === "EXPENSE"
  );

  const mpesaMinor = sum(
    (record) =>
      record.type === "INCOME" &&
      record.method === "MPESA"
  );

  const stripeMinor = sum(
    (record) =>
      record.type === "INCOME" &&
      record.method === "STRIPE"
  );

  return {
    currency: "KES",

    incomeMinor,

    expenseMinor,

    netCashFlowMinor:
      incomeMinor - expenseMinor,

    // These collections are already included in total income.
    mpesaMinor,
    stripeMinor,
  };
}