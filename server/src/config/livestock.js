import { z } from "zod";

// Supported species match the Prisma enums.
export const SPECIES = [
  "CATTLE",
  "GOAT",
  "SHEEP",
  "POULTRY",
  "PIG",
];

export const PURPOSES = [
  "DAIRY",
  "MEAT",
  "BREEDING",
  "LAYERS",
  "BROILERS",
  "KIENYEJI",
  "WOOL",
  "MIXED",
  "OTHER",
];

// Each farming enterprise supports appropriate production.
export const PRODUCTION_RULES = {
  CATTLE: ["MILK", "WEIGHT", "FEED"],

  GOAT: ["MILK", "WEIGHT", "FEED"],

  SHEEP: ["MILK", "WEIGHT", "FEED", "WOOL"],

  POULTRY: ["EGGS", "WEIGHT", "FEED"],

  PIG: ["WEIGHT", "FEED"],
};

// Prevent invalid farming objectives.
export const PURPOSE_RULES = {
  CATTLE: [
    "DAIRY", "MEAT", "BREEDING", "MIXED", "OTHER",
  ],

  GOAT: [
    "DAIRY", "MEAT", "BREEDING", "MIXED", "OTHER",
  ],

  SHEEP: [
    "DAIRY", "MEAT", "WOOL",
    "BREEDING", "MIXED", "OTHER",
  ],

  POULTRY: [
    "LAYERS", "BROILERS", "KIENYEJI",
    "BREEDING", "MIXED", "OTHER",
  ],

  PIG: [
    "MEAT", "BREEDING", "MIXED", "OTHER",
  ],
};

// Measurement units are controlled by the server.
export const UNITS = {
  MILK: "LITRES",
  EGGS: "COUNT",
  WEIGHT: "KILOGRAMS",
  FEED: "KILOGRAMS",
  WOOL: "KILOGRAMS",
};

// Reusable Zod schema for production requests.
export const productionSchema = z.object({
  type: z.enum([
    "MILK",
    "EGGS",
    "WEIGHT",
    "FEED",
    "WOOL",
  ]),

  quantity: z.number()
    .finite()
    .nonnegative()
    .max(10000000),

  notes: z.string().max(500).optional(),
});

// Check whether a farming purpose matches the species.
export function validPurpose(species, purpose) {
  return PURPOSE_RULES[species]?.includes(purpose) || false;
}

// Shared business validation.
//
// Used by both ordinary production records and AI drafts.
// Return null when the record is valid.
export function productionError(target, type, quantity) {
  if (!PRODUCTION_RULES[target.species]?.includes(type)) {
    return `Invalid production type for ${target.species}`;
  }

  if (
    typeof quantity !== "number" ||
    !Number.isFinite(quantity) ||
    quantity < 0 ||
    quantity > 10000000
  ) {
    return "Invalid production quantity";
  }

  // The database supports a maximum of three decimal places.
  if (
    Math.abs(
      quantity * 1000 - Math.round(quantity * 1000)
    ) > 0.00001
  ) {
    return "Use a maximum of three decimal places";
  }

  // Eggs are counted as whole items.
  if (type === "EGGS" && !Number.isInteger(quantity)) {
    return "Egg counts must be whole numbers";
  }

  if (type === "WEIGHT" && quantity <= 0) {
    return "Weight must be greater than zero";
  }

  // Individual milk and egg records require a female animal.
  if (
    target.sex !== undefined &&
    ["MILK", "EGGS"].includes(type) &&
    target.sex !== "FEMALE"
  ) {
    return "This production type requires a female animal";
  }

  // Do not record production for an empty group.
  if (target.currentCount === 0) {
    return "Group has no living animals";
  }

  return null;
}