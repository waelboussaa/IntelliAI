// The vitest shards .github/workflows/ci.yml runs on each platform (scripts/ci-workflow.test.ts checks the workflow
// matches). The split is by recorded seconds (scripts/testing/duration-sequencer.ts), so `pnpm exec vitest run
// --shard=<n>/<count>` with OMB_VITEST_E2E set as below reproduces a CI shard locally.
// Linux runs every e2e file, so it gets twice the shards: four Linux shards needed more than 30 minutes (CI run 45013038020).
export const VITEST_SHARDS = { "ubuntu-latest": 8, "windows-latest": 4 };

// Test files at once on each runner (OMB_VITEST_WORKERS, vite.config.ts). Both runners have 4 vCPU; a Windows shard
// runs two files at once, a Linux shard four (they mostly wait on real servers and fake engines).
export const VITEST_WORKERS = { "ubuntu-latest": 4, "windows-latest": 2 };

// Which e2e files each platform runs: Linux all of them, Windows only those that depend on the OS (scripts/testing/host-e2e.ts).
export const VITEST_E2E = { "ubuntu-latest": "all", "windows-latest": "host" };
