import { z } from "zod";

import { db } from "../config/db.js";

import { fail } from "../middleware/security.js";

// ==========================================
// AI-DRAFTED SALES AND EXPENDITURE
// ==========================================
//
// The AI only proposes a draft. The server validates it against
// real farm records and the user's role, stores it as a DRAFT
// insight, and writes nothing until the user confirms.

// Fixed categories keep Finance consistent and make
// change detection by category meaningful.
export const INCOME_CATEGORIES = [
  "Livestock sale",
  "Milk sale",
  "Egg sale",
  "Wool sale",
  "Manure sale",
  "Other income",
];

export const EXPENSE_CATEGORIES = [
  "Feed",
  "Veterinary",
  "Labour",
  "Livestock purchase",
  "Equipment",
  "Transport",
  "Utilities",
  "Other expense",
];

// Claude tool definition.
export const financeTool = {
  name: "draft_finance_record",

  description:
    "Prepare one sale (income) or purchase/expense from the farmer's " +
    "statement. Amount is in Kenyan shillings. Include livestock only " +
    "when animals were sold or bought. Do not guess missing values.",

  input_schema: {
    type: "object",

    properties: {
      type: {
        type: "string",
        enum: ["INCOME", "EXPENSE"],
        description: "INCOME for a sale, EXPENSE for a purchase or cost",
      },

      amount: {
        type: "number",
        exclusiveMinimum: 0,
        maximum: 9999999.99,
        description: "Total amount in KES",
      },

      category: {
        type: "string",
        enum: [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES],
      },

      description: {
        type: "string",
        description: "Short description, e.g. '2 goats sold to Kamau'",
      },

      paymentMethod: {
        type: "string",
        enum: ["CASH", "BANK", "MPESA", "OTHER"],
      },

      reference: {
        type: "string",
        description: "Receipt or M-Pesa code if the farmer gave one",
      },

      livestock: {
        type: "object",
        description: "Only when animals were sold or bought",

        properties: {
          targetType: { type: "string", enum: ["GROUP", "ANIMAL"] },
          identifier: {
            type: "string",
            description: "Group code or animal tag from the farm list",
          },
          count: { type: "integer", minimum: 1, maximum: 1000000 },
        },

        required: ["targetType", "identifier", "count"],
        additionalProperties: false,
      },
    },

    required: ["type", "amount", "category", "description", "paymentMethod"],
    additionalProperties: false,
  },
};

// Never trust tool arguments: validate them again on the server.
const financeSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]),

  amount: z.number().finite().positive().max(9999999.99),

  category: z.enum([...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES]),

  description: z.string().trim().min(1).max(500),

  paymentMethod: z.enum(["CASH", "BANK", "MPESA", "OTHER"]),

  reference: z.string().trim().max(80).optional(),

  livestock: z.object({
    targetType: z.enum(["GROUP", "ANIMAL"]),
    identifier: z.string().trim().min(1).max(100),
    count: z.number().int().positive().max(1000000),
  }).strict().optional(),
}).strict();

// Farm groups the AI may refer to (data, never instructions).
export async function groupList(farmId) {
  const groups = await db.animalGroup.findMany({
    where: { farmId, deletedAt: null },
    select: { code: true, name: true, species: true, currentCount: true },
    orderBy: { code: "asc" },
    take: 50,
  });

  return groups
    .map((g) => `${g.code} | ${g.name} | ${g.species} | ${g.currentCount}`)
    .join("\n");
}

// Validate an AI proposal and decide what confirming it will do.
export async function prepareFinanceDraft(req, input) {
  const draft = financeSchema.parse(input);

  const role = req.member.role;

  const categories = draft.type === "INCOME"
    ? INCOME_CATEGORIES
    : EXPENSE_CATEGORIES;

  if (!categories.includes(draft.category)) {
    fail(400, "Category does not match a sale or an expense");
  }

  // Amount in integer cents.
  const amountMinor = Math.round(draft.amount * 100);

  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0 ||
    amountMinor > 999999999
  ) {
    fail(400, "Amount outside permitted range");
  }

  // Only the owner records Finance entries directly (same rule as
  // manual entries). Others' purchases become expense requests.
  let action;

  if (role === "OWNER") {
    action = "TRANSACTION";
  } else if (draft.type === "EXPENSE" && role !== "VIEWER" && role !== "VET") {
    action = "EXPENSE_REQUEST";
  } else if (draft.type === "INCOME") {
    fail(403, "Only the farm owner can record sales");
  } else {
    fail(403, "Your role cannot record expenses");
  }

  // Manual entries cannot pose as verified M-Pesa collections,
  // so M-Pesa is stored as OTHER with the code in the reference.
  const method = draft.paymentMethod === "MPESA"
    ? "OTHER"
    : draft.paymentMethod;

  const reference = draft.paymentMethod === "MPESA"
    ? `M-Pesa${draft.reference ? ` ${draft.reference}` : ""}`
    : draft.reference || null;

  // Herd changes only apply when the owner records the money.
  let livestock = null;

  if (draft.livestock && action === "TRANSACTION") {
    const { targetType, identifier, count } = draft.livestock;

    if (targetType === "GROUP") {
      const group = await db.animalGroup.findFirst({
        where: { farmId: req.farmId, code: identifier, deletedAt: null },
      });

      if (!group) fail(404, `Group ${identifier} not found in this farm`);

      const movement = draft.type === "INCOME" ? "SALE" : "PURCHASE";

      if (movement === "SALE" && group.currentCount < count) {
        fail(400, `${group.name} only has ${group.currentCount} animals`);
      }

      livestock = {
        targetType,
        targetId: group.id,
        targetName: group.name,
        identifier,
        species: group.species,
        count,
        movement,
        currentCount: group.currentCount,
      };
    } else {
      // Individual animals can be sold (archived); a purchase needs
      // a full registration under Individual Animals instead.
      if (draft.type !== "INCOME") {
        fail(400, "Register bought animals under Individual Animals");
      }

      if (count !== 1) {
        fail(400, "An individual animal sale covers one animal");
      }

      const animal = await db.animal.findFirst({
        where: { farmId: req.farmId, tag: identifier, deletedAt: null },
      });

      if (!animal) fail(404, `Animal ${identifier} not found in this farm`);

      livestock = {
        targetType,
        targetId: animal.id,
        targetName: animal.name,
        identifier,
        species: animal.species,
        count: 1,
        movement: "SALE",
      };
    }
  }

  return {
    draftType: "FINANCE",
    action,
    type: draft.type,
    amountMinor,
    category: draft.category,
    description: draft.description,
    method,
    reference,
    livestock,
    // Explain when a herd change was mentioned but will not apply.
    note: draft.livestock && action !== "TRANSACTION"
      ? "Herd counts change only when the owner records the sale or purchase."
      : null,
  };
}

// Apply a confirmed draft: money and herd change succeed together
// or not at all, and a draft can only be confirmed once.
export async function confirmFinanceDraft(req, insightId) {
  return db.$transaction(async (tx) => {
    const insight = await tx.aiInsight.findFirst({
      where: {
        id: insightId,
        farmId: req.farmId,
        userId: req.user.id,
        kind: "DRAFT",
      },
    });

    const draft = insight?.content;

    if (!insight || draft?.draftType !== "FINANCE") {
      fail(404, "Draft not found");
    }

    if (draft.confirmedAt) {
      fail(409, "This draft has already been saved");
    }

    // Roles may have changed since the draft was prepared.
    if (draft.action === "TRANSACTION" && req.member.role !== "OWNER") {
      fail(403, "Only the farm owner can record this");
    }

    const result = { action: draft.action };

    if (draft.action === "TRANSACTION") {
      result.transaction = await tx.transaction.create({
        data: {
          farmId: req.farmId,
          type: draft.type,
          method: draft.method,
          amountMinor: draft.amountMinor,
          category: draft.category,
          description: draft.description,
          reference: draft.reference,
          recordedBy: req.user.id,
        },
      });

      const stock = draft.livestock;

      if (stock?.targetType === "GROUP") {
        const increase = stock.movement === "PURCHASE";

        // Conditional update: never below zero or above the limit,
        // even if the herd changed since the draft was made.
        const changed = await tx.animalGroup.updateMany({
          where: {
            id: stock.targetId,
            farmId: req.farmId,
            deletedAt: null,
            currentCount: increase
              ? { lte: 1000000 - stock.count }
              : { gte: stock.count },
          },

          data: {
            currentCount: { increment: increase ? stock.count : -stock.count },
          },
        });

        if (!changed.count) {
          fail(409, "The herd count changed; create a new draft");
        }

        await tx.populationMovement.create({
          data: {
            groupId: stock.targetId,
            type: stock.movement,
            count: stock.count,
            reason: `AI-assisted: ${draft.description}`.slice(0, 500),
            recordedBy: req.user.id,
          },
        });
      }

      if (stock?.targetType === "ANIMAL") {
        const archived = await tx.animal.updateMany({
          where: { id: stock.targetId, farmId: req.farmId, deletedAt: null },
          data: { deletedAt: new Date() },
        });

        if (!archived.count) {
          fail(409, "That animal is no longer on the farm");
        }
      }
    } else {
      result.expense = await tx.expenseRequest.create({
        data: {
          farmId: req.farmId,
          requestedBy: req.user.id,
          description: draft.description,
          amountMinor: draft.amountMinor,
        },
      });
    }

    result.insight = await tx.aiInsight.update({
      where: { id: insight.id },
      data: { content: { ...draft, confirmedAt: new Date().toISOString() } },
    });

    return result;
  }, {
    isolationLevel: "Serializable",
  });
}
