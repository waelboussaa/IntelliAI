# CI

IntelliAI's GitHub Actions setup: five workflows in `.github/workflows/`. They were retargeted
from the upstream OpenMausBot project, whose CI ran on Boat VMs, a merge queue, macOS runners and
the upstream cloud services. IntelliAI v1 is a private, Windows-first, local-only desktop app, so
none of those remain. `scripts/ci-workflow.test.ts` checks the rules below on every run.

| Workflow | Starts | What it does |
|---|---|---|
| `ci.yml` (**CI**) | pull request, push to `main`, by hand, called by `release.yml` | the checks below |
| `package-win.yml` (**Package Windows**) | by hand | builds and checks the NSIS installer; keeps it as an artifact for 14 days, with its SHA-256 |
| `prepare-release.yml` (**Prepare next release**) | by hand | opens the version-bump pull request; see [releasing.md](releasing.md) |
| `release.yml` (**Release**) | by hand | see [releasing.md](releasing.md) |
| `windows-defender-check.yml` | by hand, or the `defender-check` label on a PR | installs the real installer on a Windows runner with Defender on, and reports what Windows Security did |

No workflow reads a repository secret or variable; the only token is the run's own `GITHUB_TOKEN`.
Every external action is pinned to a full commit SHA with its version in a comment; update both
together.

## The CI jobs

- **preflight** (`static`): the workflow test, `pnpm i18n:check`, the model-manifest and
  announcements checks, `pnpm check:contrast`, `pnpm lint` and the source guards. The other jobs
  wait for it.
- **secrets scan (gitleaks)**: scans the commits of the push or pull request (a manual run scans
  the whole history) with `.gitleaks.toml`. See [Secrets scan](#secrets-scan).
- **typecheck + build**: `pnpm typecheck`, `pnpm check:electron`, a production UI build.
- **vitest (ubuntu-latest, shard n/4)**: every test file.
- **vitest (windows-latest, shard n/4)**: the files that depend on Windows.
- **behavior evals**: the offline tiers. CI never sets a live-model key, and the last step checks
  that the live tier skipped.
- **packaged server smoke**: `pnpm test:packaged-server` on Linux.
- **Windows smokes**: the packaged server on Windows, and the staged CUA host started the way the
  installed app starts it (no computer actions).
- **open-source edition**: there is no `enterprise/` folder, and the server reports the open-source
  edition even with a license key set.
- **CI**: the one required check. It passes only when every job passed, with the two Windows jobs
  skipped only where they were not selected.

### Windows jobs and Actions minutes

GitHub counts Actions minutes on a private repository, and a Windows minute counts double. So a
pull request runs the Linux jobs only. The Windows jobs (vitest on Windows, Windows smokes) run on
pushes to `main`, on manual runs, when `release.yml` calls CI, and on a pull request with the
`windows` label (add the label, then re-run the workflow).

Dropped from upstream: Boat VMs, the merge queue, the nightly run, macOS and Linux packaging, the
macOS Electron smokes, the browser driver, browser identity and renderer smokes, the control-plane
and relay checks, the Composio broker deploy, Docker images, the npm package, the server
installers and the connector images. Most of them can come back as jobs here if a later version
needs them.

## Vitest shards

The shard counts live in `scripts/ci-matrix.mjs` (4 on Linux, 4 on Windows), and the workflow test
checks that `ci.yml` uses the same numbers. `scripts/testing/duration-sequencer.ts` splits the files
by the seconds recorded in `scripts/testing/vitest-shard-weights.json`, so the shard number alone
picks the same files only with the same settings. To reproduce a failing shard, check out the
job's commit and run, for example on Windows:

```sh
OMB_VITEST_E2E=host OMB_VITEST_WORKERS=2 pnpm exec vitest run --shard=3/4
```

On Linux use `OMB_VITEST_E2E=all OMB_VITEST_WORKERS=4`. Known flaky tests
(`scripts/testing/ci-retry-list.json`) get two retries in CI. A pass after a retry is listed in the
job summary.

## Secrets scan

`.gitleaks.toml` keeps gitleaks' default rules and allows only what was checked by hand:

- test fixtures with fake keys, listed **file by file**: a new file with a key-shaped string fails
  the scan until someone checks it and adds its path;
- `src/locales/source-hashes.json` (hashes of the English strings);
- two PEM-shaped validation regexes in `cloudflare/control-plane/src`;
- a speech model name and an `aria-keyshortcuts` value that look like keys.

A real key added to one of the listed fixture files would not be reported, so review fixture
changes. Run the same scan locally with gitleaks 8.30.x:

```sh
gitleaks git . --config .gitleaks.toml --redact     # the history
gitleaks dir . --config .gitleaks.toml --redact     # the working tree
```

The action needs no licence key while the repository belongs to a personal account. If it moves to
an organization, add a `GITLEAKS_LICENSE` repository secret (free from gitleaks.io).
