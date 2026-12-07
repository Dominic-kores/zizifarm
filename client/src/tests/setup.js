import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// Reset the simulated browser after each component test.
afterEach(() => {
  cleanup();
});