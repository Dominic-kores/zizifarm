// Supported species and their display information.
export const speciesOptions = [
  { value: "CATTLE", label: "Cattle", icon: "🐄" },
  { value: "GOAT", label: "Goats", icon: "🐐" },
  { value: "SHEEP", label: "Sheep", icon: "🐑" },
  { value: "POULTRY", label: "Poultry", icon: "🐔" },
  { value: "PIG", label: "Pigs", icon: "🐖" },
];

// Suggested breeds for each farming enterprise.
export const breeds = {
  CATTLE: [
    "Friesian", "Ayrshire", "Jersey",
    "Boran", "Sahiwal", "Simmental",
  ],

  GOAT: [
    "Galla", "Boer", "Kalahari Red",
    "Saanen", "Toggenburg", "Alpine",
  ],

  SHEEP: [
    "Dorper", "Red Maasai", "Merino",
    "Blackhead Persian",
  ],

  POULTRY: [
    "Kienyeji", "Improved Kienyeji",
    "ISA Brown", "Lohmann Brown",
    "Ross 308", "Cobb 500",
  ],

  PIG: [
    "Large White", "Landrace",
    "Duroc", "Hampshire", "Berkshire",
  ],
};

// Farming objectives and production rules by species.
export const purposes = {
  CATTLE: ["DAIRY", "MEAT", "BREEDING", "MIXED", "OTHER"],
  GOAT: ["DAIRY", "MEAT", "BREEDING", "MIXED", "OTHER"],
  SHEEP: ["DAIRY", "MEAT", "BREEDING", "WOOL", "MIXED", "OTHER"],
  POULTRY: ["LAYERS", "BROILERS", "KIENYEJI", "BREEDING", "MIXED", "OTHER"],
  PIG: ["MEAT", "BREEDING", "MIXED", "OTHER"],
};

export const productionTypes = {
  CATTLE: ["MILK", "WEIGHT", "FEED"],
  GOAT: ["MILK", "WEIGHT", "FEED"],
  SHEEP: ["MILK", "WEIGHT", "FEED", "WOOL"],
  POULTRY: ["EGGS", "WEIGHT", "FEED"],
  PIG: ["WEIGHT", "FEED"],
};

export const units = {
  LITRES: "L",
  KILOGRAMS: "kg",
  COUNT: "eggs",
};

// Supported population movements and health records.
export const movementTypes = [
  "BIRTH", "PURCHASE", "SALE",
  "DEATH", "TRANSFER_IN", "TRANSFER_OUT",
];

export const healthTypes = [
  "OBSERVATION", "VACCINATION", "TREATMENT", "CHECKUP",
];

// Reusable permission groups for role-based interfaces.
export const LEADERS = ["OWNER", "MANAGER"];

export const STAFF = [...LEADERS, "WORKER"];

export const ALL_ROLES = [...STAFF, "VET", "VIEWER"];

export const assignableRoles = [
  "MANAGER", "WORKER", "VET", "VIEWER",
];
// Species shown inside a farm: only those it keeps (a mixed farm keeps
// several). Farms saved without categories see every species.
export function farmSpeciesOptions(farm) {
  const kept = farm?.categories || [];

  return kept.length
    ? speciesOptions.filter((item) => kept.includes(item.value))
    : speciesOptions;
}
