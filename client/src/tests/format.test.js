import { describe, it, expect } from "vitest";

import {
  money,
  number,
  dateTime,
  kenyaToISO,
  readable,
  farmPath,
} from "../utils/format";

describe("Zizifarm formatting utilities", () => {
  // Currency and production formatting.
  it("converts minor units into Kenyan shillings", () => {
    expect(money(150025)).toContain("1,500.25");
  });

  it("formats zero financial amounts", () => {
    expect(money(0)).toContain("0.00");
  });

  it("formats negative financial amounts", () => {
    expect(money(-150000)).toMatch(/[-−]/);
  });

  it("formats livestock populations", () => {
    expect(number(1500)).toBe("1,500");
  });

  it("preserves production decimal values", () => {
    expect(number(12.345)).toBe("12.345");
  });

  // Date conversion and farm navigation.
  it("handles missing dates", () => {
    expect(dateTime(null)).toBe("—");
  });

  it("converts Kenya-local deadlines into UTC", () => {
    expect(kenyaToISO("2027-01-15T09:00"))
      .toBe("2027-01-15T06:00:00.000Z");
  });

  it("formats database enum labels", () => {
    expect(readable("TRANSFER_OUT")).toBe("Transfer Out");
  });

  it("generates farm-specific routes", () => {
    expect(farmPath("farm-123", "dashboard"))
      .toBe("/farms/farm-123/dashboard");
  });
});