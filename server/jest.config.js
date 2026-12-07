export default {
  // Backend tests run in a Node.js environment.
  testEnvironment: "node",

  // Native JavaScript ES modules.
  transform: {},

  // Only run integration test files with Jest.
  // Node Test handles core.unit.js separately.
  testMatch: [
    "**/tests/*.test.js",
  ],

  // Load .env.test so tests never touch the dev database.
  setupFiles: ["<rootDir>/tests/setup-env.js"],

  testTimeout: 30000,

  clearMocks: true,

  collectCoverageFrom: [
    "src/routes/**/*.js",

    "src/services/**/*.js",

    "src/middleware/**/*.js",

    "src/utils/**/*.js",
  ],
};