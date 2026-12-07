import { configDefaults, defineConfig } from "vitest/config";

// `setup.spec.ts` calls `cleanDb()`, which deletes every user. Running it
// alongside the rest of the integration suite causes a race where a spec
// seeds a user and then hits an auth endpoint only to find the user deleted
// (`404 USER_NOT_FOUND`). Run it in its own group first, so it can never
// overlap with the other files. Any future project must use a strictly higher
// `groupOrder` to keep this guarantee.
const setupSpec = "./tests/integration/v1/auth/setup.spec.ts";

// The EE project is only available when the EE submodule is checked out.
const includeEE = process.env.SKIP_EE_TESTS !== "true";

// Each edition is a separate project: the directory decides which routes are
// mounted (see `tests/utils/app.ts` and `tests/ee/utils/app.ts`).
// All projects share one database, so each uses a distinct `groupOrder` to run
// sequentially.
export default defineConfig({
  test: {
    projects: [
      {
        extends: "./vitest.config.base.ts",
        test: {
          name: "setup",
          include: [setupSpec],
          setupFiles: ["./tests/integration/setup.ce.ts"],
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: "./vitest.config.base.ts",
        test: {
          name: "integration-ce",
          include: ["./tests/integration/**/*.{test,spec}.?(c|m)[jt]s?(x)"],
          exclude: [...configDefaults.exclude, setupSpec],
          setupFiles: ["./tests/integration/setup.ce.ts"],
          sequence: { groupOrder: 1 },
        },
      },
      ...(includeEE
        ? [
            {
              extends: "./vitest.config.base.ts",
              test: {
                name: "integration-ee",
                include: [
                  "./tests/ee/integration/**/*.{test,spec}.?(c|m)[jt]s?(x)",
                ],
                setupFiles: ["./tests/ee/integration/setup.ee.ts"],
                sequence: { groupOrder: 2 },
              },
            },
          ]
        : []),
    ],
  },
});
