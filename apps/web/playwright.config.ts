import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3001";
const apiUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:3000";
const skipWebServer =
  Boolean(process.env.E2E_SKIP_WEBSERVER) &&
  process.env.E2E_SKIP_WEBSERVER !== "0" &&
  process.env.E2E_SKIP_WEBSERVER !== "false";

const workspaceRoot = path.resolve(__dirname, "../..");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: skipWebServer
    ? undefined
    : [
        {
          command: "pnpm --filter @upc/api dev",
          url: `${apiUrl}/health`,
          cwd: workspaceRoot,
          reuseExistingServer: true,
          timeout: 60_000,
        },
        {
          command: "pnpm --filter @upc/web dev",
          url: `${baseURL}/login`,
          cwd: workspaceRoot,
          reuseExistingServer: true,
          timeout: 60_000,
        },
      ],
});
