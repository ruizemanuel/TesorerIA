import { defineConfig } from "vitest/config";

export default defineConfig({
  // The i18n dictionaries are .tsx, and the tests import them.
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    // Above the defaults (10 s a hook, 5 s a test): the first database a file opens runs PGlite's initdb, often in a
    // beforeEach, and on a busy machine (CI's runners, a sandbox) that alone can pass 10 s.
    hookTimeout: 60_000,
    testTimeout: 60_000,
  },
});
