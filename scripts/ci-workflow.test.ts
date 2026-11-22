// The IntelliAI workflows (.github/workflows, docs/ci.md): what they run, that they never reach the upstream project's
// accounts or services, and that a release ships only checked, checksummed bytes.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { VITEST_E2E, VITEST_SHARDS, VITEST_WORKERS } from "./ci-matrix.mjs";
import { REQUIRED } from "./win-signing.mjs";

const SIGN_STEP = "Installer (signed when WIN_SIGNING is set)";
const VERIFY_STEP = "Gate: signature, timestamp and app-update.yml publisherName";
const PREVIOUS_STEP = "Gate: installed apps will accept this update";
// every name the signing switch reads (scripts/win-signing.mjs), and the ones that are secrets
const SIGNING_NAMES = [...new Set(["WIN_SIGNING", ...Object.values(REQUIRED).flat(), "WIN_SIGN_CREDENTIALS"])];
const SIGNING_SECRETS = ["ES_USERNAME", "ES_PASSWORD", "ES_CREDENTIAL_ID", "ES_TOTP_SECRET", "AZURE_TENANT_ID", "AZURE_CLIENT_ID", "AZURE_CLIENT_SECRET", "WIN_SIGN_CREDENTIALS"];

const DIRECTORY = new URL("../.github/workflows/", import.meta.url);
const FILES = readdirSync(DIRECTORY).filter((file) => /\.ya?ml$/.test(file)).sort();
const text = (file: string) => readFileSync(new URL(file, DIRECTORY), "utf8");
const load = (file: string) => parse(text(file));
const ci = load("ci.yml");
const release = load("release.yml");

type Step = { id?: string; name?: string; if?: string; run?: string; uses?: string; shell?: string; with?: Record<string, unknown>; env?: Record<string, string> };
type Job = { name?: string; needs?: string | string[]; if?: string; "runs-on"?: string; uses?: string; permissions?: unknown; steps?: Step[]; strategy?: { matrix?: { shard?: number[] } } };
const jobs = (workflow: { jobs: Record<string, Job> }) => workflow.jobs;
const steps = (job: Job) => job.steps ?? [];

function runGate(needs: Record<string, { result: string }>, windowsSelected: boolean) {
  const command = steps(ci.jobs.gate)[0]!.run!;
  const script = command.match(/node --input-type=module -e '([\s\S]+)'/);
  expect(script).not.toBeNull();
  const check = spawnSync(process.execPath, ["--input-type=module", "-e", script![1]!], {
    env: { ...process.env, NEEDS: JSON.stringify(needs), WINDOWS_SELECTED: String(windowsSelected) },
    encoding: "utf8",
    timeout: 5_000,
  });
  expect(check.error).toBeUndefined();
  return check;
}

const WINDOWS_JOBS = ["vitest-windows", "windows-smoke"];
const allNeeds = (result = "success") => Object.fromEntries((ci.jobs.gate.needs as string[]).map((job) => [job, { result }]));

describe("the workflow set", () => {
  it("is CI, the Windows package, the version bump, the release and the Defender check, nothing more", () => {
    expect(FILES).toEqual(["ci.yml", "package-linux.yml", "package-win.yml", "prepare-release.yml", "release.yml", "windows-defender-check.yml"]);
  });

  it.each(FILES)("%s never names the upstream project, its hosts or its registry", (file) => {
    expect(text(file)).not.toMatch(/milind-soni|openmausbot\.com|mausbot\.page|ghcr\.io|workers\.dev|posthog/i);
    expect(text(file)).not.toMatch(/OpenMausBot-/);
  });

  it.each(FILES)("%s reads repository secrets and variables only for code signing, and only in the steps that sign or check it", (file) => {
    for (const [name, job] of Object.entries(jobs(load(file)))) {
      for (const step of steps(job)) {
        const where = `${file} ${name} ${step.name ?? step.run}`;
        const used = [...JSON.stringify(step).matchAll(/\$\{\{\s*(secrets|vars)\.(\w+)/g)].map((match) => [match[1]!, match[2]!] as const);
        if (!used.length) continue;
        expect(["package-win.yml", "release.yml"], where).toContain(file);
        expect([SIGN_STEP, VERIFY_STEP, PREVIOUS_STEP], where).toContain(step.name);
        for (const [kind, key] of used) {
          expect(SIGNING_NAMES, where).toContain(key);
          // only these are secrets; the rest are plain repository variables
          expect(kind === "secrets", `${where}: ${key}`).toBe(SIGNING_SECRETS.includes(key));
        }
      }
    }
  });

  it.each(FILES)("%s builds nothing for macOS, and Linux packages only in package-linux.yml", (file) => {
    expect(text(file)).not.toMatch(/macos-|package:mac|\.dmg|notar/);
    if (file !== "package-linux.yml") expect(text(file)).not.toMatch(/package:linux|--linux|\.AppImage|\.deb\b/);
  });

  it.each(FILES)("%s pins every external action to a full commit SHA with a version comment", (file) => {
    const workflow = load(file);
    const uses = Object.values(jobs(workflow)).flatMap((job) => steps(job)).flatMap((step) => (step.uses && !step.uses.startsWith("./") ? [step.uses] : []));
    expect(uses.length).toBeGreaterThan(0);
    for (const action of uses) expect(action).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
    for (const line of text(file).split(/\r?\n/).filter((candidate) => /uses: [\w.-]+\/[\w./-]+@[0-9a-f]{40}/.test(candidate))) {
      expect(line, line).toMatch(/@[0-9a-f]{40} # v\d+(\.\d+)*$/);
    }
  });

  it.each(FILES)("%s starts with read-only permissions", (file) => {
    expect(load(file).permissions).toEqual({ contents: "read" });
  });
});

describe("CI", () => {
  it("runs on pull requests, pushes to main, by hand and from the release", () => {
    expect(Object.keys(ci.on).sort()).toEqual(["pull_request", "push", "workflow_call", "workflow_dispatch"]);
    expect(ci.on.push.branches).toEqual(["main"]);
    expect(ci.concurrency["cancel-in-progress"]).toBe("${{ github.event_name == 'pull_request' }}");
    // the release's call runs under the Release workflow's name, so a push to main never cancels or replaces it
    expect(ci.concurrency.group).toContain("${{ github.workflow }}");
  });

  it("keeps lint, typecheck, the build, the locale check and the tests", () => {
    const runs = Object.values(jobs(ci)).flatMap((job) => steps(job)).map((step) => step.run ?? "");
    for (const command of ["pnpm lint", "pnpm typecheck", "pnpm check:electron", "pnpm exec vite build", "pnpm i18n:check", "pnpm check:contrast", "pnpm test:packaged-server"]) {
      expect(runs, command).toContain(command);
    }
  });

  it("runs the quick source checks first, and every other job after them", () => {
    for (const [name, job] of Object.entries(jobs(ci))) {
      if (name === "gate") continue;
      if (["static", "secrets-scan"].includes(name)) expect(job.needs, name).toBeUndefined();
      else expect(job.needs, name).toBe("static");
    }
    const guards = steps(ci.jobs.static).find((step) => step.name === "Source guards")!.run!;
    const named = guards.split(" ").filter((word) => /\.test\.ts$|\/$/.test(word));
    // a name vitest cannot match would silently drop that guard
    for (const path of named) expect(existsSync(new URL(`../${path}`, import.meta.url)), path).toBe(true);
    expect(named).toContain("scripts/testing/duration-sequencer.test.ts");
  });

  it("splits each platform's tests into the shards scripts/ci-matrix.mjs names", () => {
    for (const [job, os] of [["vitest-linux", "ubuntu-latest"], ["vitest-windows", "windows-latest"]] as const) {
      const count = VITEST_SHARDS[os];
      expect(ci.jobs[job].strategy.matrix.shard).toEqual(Array.from({ length: count }, (_, i) => i + 1));
      const run = steps(ci.jobs[job]).find((step) => step.name === "Run tests")!;
      expect(run.run).toContain(`--shard=\${{ matrix.shard }}/${count} `);
      expect(ci.jobs[job].name).toBe(`vitest (${os}, shard \${{ matrix.shard }}/${count})`);
      expect(run.env).toEqual({
        OMB_VITEST_RETRY_LOG: "${{ runner.temp }}/vitest-retries.jsonl",
        OMB_VITEST_E2E: VITEST_E2E[os],
        OMB_VITEST_WORKERS: VITEST_WORKERS[os],
      });
      const report = steps(ci.jobs[job]).findIndex((step) => step.run === "node scripts/testing/ci-retry-summary.mjs");
      expect(report).toBe(steps(ci.jobs[job]).indexOf(run) + 1);
      expect(steps(ci.jobs[job])[report]!.if).toBe("${{ !cancelled() }}");
      expect(steps(ci.jobs[job]).find((step) => step.name === "Broker and Electron unit tests")!.if).toBe("matrix.shard == 1");
    }
    expect(ci.jobs["vitest-windows"]["runs-on"]).toBe("windows-latest");
    expect(readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8")).toContain('runner: "./scripts/testing/ci-retry-runner.ts"');
  });

  it("runs the Windows jobs on main, by hand and for a release, and on a pull request only with the windows label", () => {
    const condition = "github.event_name != 'pull_request' || contains(github.event.pull_request.labels.*.name, 'windows')";
    for (const job of WINDOWS_JOBS) {
      expect(ci.jobs[job].if, job).toBe(condition);
      expect(ci.jobs[job]["runs-on"], job).toBe("windows-latest");
    }
    expect(ci.jobs.gate.steps[0].env.WINDOWS_SELECTED).toBe(`\${{ ${condition} }}`);
    const windowsOnly = Object.entries(jobs(ci)).filter(([, job]) => String(job["runs-on"]).startsWith("windows")).map(([name]) => name);
    expect(windowsOnly.sort()).toEqual([...WINDOWS_JOBS].sort());
  });

  it("scans for secrets with gitleaks, pinned, using the repository's allowlist and no licence secret", () => {
    const scan = steps(ci.jobs["secrets-scan"]);
    expect(scan[0]!.with).toMatchObject({ "fetch-depth": 0, "persist-credentials": false });
    const gitleaks = scan.find((step) => step.uses?.startsWith("gitleaks/gitleaks-action@"))!;
    expect(gitleaks.env).toEqual({
      GITHUB_TOKEN: "${{ github.token }}",
      GITLEAKS_CONFIG: ".gitleaks.toml",
      GITLEAKS_VERSION: expect.stringMatching(/^\d+\.\d+\.\d+$/),
      GITLEAKS_ENABLE_COMMENTS: false,
    });
    const config = readFileSync(new URL("../.gitleaks.toml", import.meta.url), "utf8");
    expect(config).toContain("useDefault = true");
    // the allowlist names files one by one (each an existing file), never a pattern such as every test file
    const paths = [...config.matchAll(/^paths = \[([\s\S]*?)^\]|^paths = \[([^\n]*)\]$/gm)].flatMap((block) => [...(block[1] ?? block[2] ?? "").matchAll(/'''([^']+)'''/g)].map((match) => match[1]!));
    expect(paths.length).toBeGreaterThan(10);
    for (const path of paths) {
      expect(path, path).toMatch(/^\^[\w./-]+(\\\.[\w-]+)*\$$/);
      const file = path.slice(1, -1).replaceAll("\\.", ".");
      expect(existsSync(new URL(`../${file}`, import.meta.url)), file).toBe(true);
    }
  });

  it("gates on every job, with the Windows jobs skipped only where they were not selected", () => {
    expect(ci.jobs.gate.name).toBe("CI");
    expect(ci.jobs.gate.if).toBe("${{ !cancelled() }}");
    expect([...(ci.jobs.gate.needs as string[])].sort()).toEqual(Object.keys(jobs(ci)).filter((name) => name !== "gate").sort());
    expect(runGate(allNeeds(), true).status).toBe(0);
    expect(runGate({ ...allNeeds(), "vitest-windows": { result: "skipped" }, "windows-smoke": { result: "skipped" } }, false).status).toBe(0);
    for (const job of WINDOWS_JOBS) {
      // skipped where it should have run, or run where it was not selected
      expect(runGate({ ...allNeeds(), [job]: { result: "skipped" } }, true).status, job).toBe(1);
      expect(runGate({ ...allNeeds(), [job]: { result: "success" } }, false).status, job).toBe(1);
    }
    for (const job of ci.jobs.gate.needs as string[]) {
      for (const result of ["failure", "cancelled"]) {
        expect(runGate({ ...allNeeds(), [job]: { result } }, true).status, `${job} ${result}`).toBe(1);
      }
      if (!WINDOWS_JOBS.includes(job)) expect(runGate({ ...allNeeds(), [job]: { result: "skipped" } }, false).status, `${job} skipped`).toBe(1);
    }
  });

  it("gives write access to no job", () => {
    for (const [name, job] of Object.entries(jobs(ci))) expect(job.permissions, name).toBeUndefined();
  });
});

describe("Prepare next release", () => {
  const prepare = load("prepare-release.yml");

  it("records the ratchets, the released data format and the locale hashes on the bump branch, then opens a PR", () => {
    const commit = steps(prepare.jobs.prepare).find((step) => step.name === "Commit the version bump")!.run!;
    const order = ["git switch -c", "node scripts/tighten-ratchets.mjs", "node scripts/record-data-format.mjs", "node scripts/generate-locale.mjs --record-hashes", "git commit"]
      .map((command) => commit.indexOf(command));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(steps(prepare.jobs.prepare).map((step) => step.name)).toContain("Open the release PR");
  });

  it("writes only from its one job", () => {
    expect(prepare.jobs.prepare.permissions).toEqual({ actions: "write", contents: "write", "pull-requests": "write" });
  });
});

describe("Release", () => {
  it("is started by hand only, and publishes only when asked", () => {
    expect(Object.keys(release.on)).toEqual(["workflow_dispatch"]);
    expect(release.on.workflow_dispatch.inputs.publish).toMatchObject({ type: "boolean", default: false });
    const publish = steps(release.jobs.assemble).find((step) => step.name === "Publish (only when asked to)")!;
    expect(publish.if).toBe("${{ inputs.publish }}");
  });

  it("runs the whole CI workflow on the release commit before anything is assembled", () => {
    expect(release.jobs.ci).toMatchObject({ needs: "prepare", uses: "./.github/workflows/ci.yml" });
    expect(release.jobs.assemble.needs).toEqual(["prepare", "ci", "windows"]);
  });

  it("builds Windows only, and only the assemble job may write", () => {
    expect(Object.keys(jobs(release)).sort()).toEqual(["assemble", "ci", "prepare", "windows"]);
    expect(release.jobs.windows["runs-on"]).toBe("windows-latest");
    expect(release.jobs.assemble.permissions).toEqual({ contents: "write" });
    for (const name of ["prepare", "ci", "windows"]) expect(release.jobs[name].permissions, name).toBeUndefined();
  });

  it.each(["release.yml", "package-win.yml"])("%s builds the app without signing secrets, then signs, checks, and only then uploads", (file) => {
    const list = steps(file === "release.yml" ? release.jobs.windows : load(file).jobs.package);
    const at = (predicate: (step: Step) => boolean) => list.findIndex(predicate);
    const stage = at((step) => step.run === "pnpm package:win:stage");
    const sign = at((step) => step.name === SIGN_STEP);
    const verify = at((step) => step.name === VERIFY_STEP);
    const upload = at((step) => step.uses?.startsWith("actions/upload-artifact@") ?? false);
    expect([sign, verify]).toEqual([stage + 1, stage + 2]);
    expect(upload).toBeGreaterThan(verify);
    // only a bigger heap for vite build; no signing secret or variable
    expect(list[stage]!.env).toEqual({ NODE_OPTIONS: "--max-old-space-size=6144" });
    expect(list[sign]!.run).toBe("pnpm package:win:build");
    // off by default: WIN_SIGNING is a repository variable, and unset it builds unsigned with no secret
    expect(list[sign]!.env!.WIN_SIGNING).toBe("${{ vars.WIN_SIGNING }}");
    expect(Object.keys(list[sign]!.env!).sort()).toEqual([...SIGNING_NAMES].sort());
    expect(list[verify]!.env).toEqual({ WIN_SIGNING: "${{ vars.WIN_SIGNING }}", WIN_PUBLISHER_NAME: "${{ vars.WIN_PUBLISHER_NAME }}" });
    expect(list[verify]!.run).toMatch(/^node scripts\/win-signing\.mjs verify "release\/IntelliAI-.*-setup\.exe" release\/win-unpacked$/);
    if (file === "release.yml") {
      const previous = at((step) => step.name === PREVIOUS_STEP);
      expect(previous).toBeGreaterThan(verify);
      expect(previous).toBeLessThan(upload);
      expect(list[previous]!.run).toContain("node scripts/win-signing.mjs check-previous");
      // it knows whether this release is signed: unsigned only warns when the previous release cannot be read
      expect(list[previous]!.env).toEqual({ GH_TOKEN: "${{ github.token }}", WIN_SIGNING: "${{ vars.WIN_SIGNING }}" });
    }
  });

  it("checks the feed in the packaged tree, and keeps electron-builder.yml unsigned", () => {
    const verify = steps(release.jobs.windows).find((step) => step.name === "Verify the packaged tree and start the packaged server")!.run!;
    expect(verify).toContain("grep -Eq '^owner: waelboussaa$'");
    expect(verify).toContain("grep -Eq '^repo: IntelliAI$'");
    const builder = readFileSync(new URL("../electron-builder.yml", import.meta.url), "utf8");
    expect(builder).toMatch(/owner: waelboussaa/);
    expect(builder).toMatch(/repo: IntelliAI/);
    expect(builder).not.toMatch(/^\s*publisherName:/m);
    expect(builder).toMatch(/artifactName: IntelliAI-\$\{version\}-setup\.\$\{ext\}/);
  });

  it("checks latest.yml against the installer bytes, then checksums exactly what it uploads", () => {
    const assemble = steps(release.jobs.assemble);
    const names = assemble.map((step) => step.name);
    const feed = names.indexOf("Gate: latest.yml matches the installer bytes");
    const sums = names.indexOf("SHA256SUMS.txt from the exact files to upload");
    const upload = names.indexOf("Create or update the draft, with the checksums in its notes");
    const proof = names.indexOf("Prove the draft holds the exact staged bytes");
    expect(feed).toBeGreaterThan(-1);
    const order = [feed, sums, upload, proof];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(assemble[feed]!.run).toContain('createHash("sha512")');
    expect(assemble[sums]!.run).toContain("sha256sum -c SHA256SUMS.txt");
    expect(assemble[upload]!.run).toContain("cat assets/SHA256SUMS.txt");
    expect(assemble[upload]!.run).toContain('for file in assets/*; do');
    expect(assemble[proof]!.run).toContain('createHash("sha256")');
  });

  it("builds the installer exactly as the Defender check and the package workflow do", () => {
    const toolchainToInstaller = (list: Step[]) => list.slice(1, list.findIndex((step) => step.run === "pnpm package:win:build") + 1)
      .map(({ uses, with: inputs, run, shell }) => ({ uses, with: inputs, run, shell }));
    const windows = toolchainToInstaller(steps(release.jobs.windows));
    expect(windows.at(-1)?.run).toBe("pnpm package:win:build");
    expect(toolchainToInstaller(steps(load("windows-defender-check.yml").jobs.check))).toEqual(windows);
    expect(toolchainToInstaller(steps(load("package-win.yml").jobs.package))).toEqual(windows);
    expect(load("windows-defender-check.yml").jobs.check["runs-on"]).toBe(release.jobs.windows["runs-on"]);
  });
});

describe("Package Linux (beta)", () => {
  const linux = load("package-linux.yml");

  it("only builds and uploads: no release, tag or publish, and no secrets", () => {
    expect(text("package-linux.yml")).not.toMatch(/gh release|git tag|--publish always|contents: write/);
    const build = steps(linux.jobs.package).find((step) => step.name === "AppImage and deb")!;
    expect(build.run).toBe("pnpm exec electron-builder --linux --x64 --publish never");
    expect(steps(linux.jobs.package).find((step) => step.name === "Build the app and stage the Linux runtimes")!.env)
      .toEqual({ NODE_OPTIONS: "--max-old-space-size=6144" });
  });

  it("runs by hand (on main), or on a push to its own branch that changes this file", () => {
    expect(linux.on.workflow_dispatch).toBeDefined();
    if (linux.on.push) expect(linux.on.push).toEqual({ branches: ["agent/oss-linux-package"], paths: [".github/workflows/package-linux.yml"] });
    expect(Object.keys(linux.on).filter((event) => !["workflow_dispatch", "push"].includes(event))).toEqual([]);
  });
});
