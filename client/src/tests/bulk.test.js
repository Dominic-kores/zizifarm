import { describe, it, expect } from "vitest";

import { generateTags } from "../utils/bulk.js";

describe("generateTags", () => {
  it("pads numbers to the width of the largest tag", () => {
    const tags = generateTags("SHP-", 1, 100);

    expect(tags).toHaveLength(100);
    expect(tags[0]).toBe("SHP-001");
    expect(tags[99]).toBe("SHP-100");
  });

  it("continues from a later starting number", () => {
    expect(generateTags("EWE", 98, 3))
      .toEqual(["EWE098", "EWE099", "EWE100"]);
  });
});
