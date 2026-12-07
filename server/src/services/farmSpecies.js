import { db } from "../config/db.js";

import { SPECIES } from "../config/livestock.js";

// Species a farm keeps, as chosen when it was created.
// Farms saved before categories existed fall back to every species.
export async function farmSpecies(farmId) {
  const farm = await db.farm.findUnique({
    where: { id: farmId },
    select: { categories: true },
  });

  return farm?.categories?.length
    ? farm.categories
    : SPECIES;
}
