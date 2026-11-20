// Windows code signing for the IntelliAI installer (docs/releasing.md, "Code signing"). One switch, WIN_SIGNING:
//
//   (empty) or off  unsigned, exactly as before: `electron-builder --win --publish never` with electron-builder.yml as it is
//   esigner         SSL.com eSigner (the planned certificate: cloud key, no .pfx): CodeSignTool through scripts/win-sign-hook.cjs
//   azure           Azure Trusted Signing (optional), through electron-builder's win.azureSignOptions
//
// No .pfx mode: since June 2023 CAs keep code-signing keys on a hardware token or a cloud HSM, so a key file is not issued.
//   hook            any other signer (another CA's cloud HSM or KMS tool, a USB token on a self-hosted runner): scripts/win-sign-hook.cjs
//                   runs WIN_SIGN_COMMAND once for every file electron-builder signs
//
// A signed build writes WIN_PUBLISHER_NAME into app-update.yml as publisherName, so the installed app's updater accepts
// only updates signed by that publisher (electron-updater checks it with Get-AuthenticodeSignature). An unsigned build
// writes none, and its updater checks nothing: that is why an unsigned install can update to a signed release.
//
//   node scripts/win-signing.mjs build                        package:win:build, after package:win:stage
//   node scripts/win-signing.mjs verify <installer> <unpacked> the signature gate (CI)
//   node scripts/win-signing.mjs check-previous <installer>   would the newest published release's app accept this installer?
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const HOOK = join(ROOT, "scripts", "win-sign-hook.cjs");

export const MODES = ["off", "esigner", "azure", "hook"];

/** What each mode needs before it signs anything. Secrets are marked; the rest are repository variables. */
export const REQUIRED = {
  esigner: ["ES_USERNAME", "ES_PASSWORD", "ES_CREDENTIAL_ID", "ES_TOTP_SECRET", "WIN_PUBLISHER_NAME"],
  azure: ["AZURE_TENANT_ID", "AZURE_CLIENT_ID", "AZURE_CLIENT_SECRET", "AZURE_TRUSTED_SIGNING_ENDPOINT", "AZURE_TRUSTED_SIGNING_ACCOUNT", "AZURE_TRUSTED_SIGNING_PROFILE", "WIN_PUBLISHER_NAME"],
  hook: ["WIN_SIGN_COMMAND", "WIN_PUBLISHER_NAME"],
};

/** The mode WIN_SIGNING names, without checking that its secrets are there (the gates after the build have none). */
export function selectedMode(env = process.env) {
  const mode = (env.WIN_SIGNING ?? "").trim().toLowerCase() || "off";
  if (!MODES.includes(mode)) throw new Error(`WIN_SIGNING must be empty or one of ${MODES.join(", ")}, not "${env.WIN_SIGNING}"`);
  return mode;
}

/** The signing mode WIN_SIGNING selects. A mode with anything missing fails: never an unsigned build by accident. */
export function signingMode(env = process.env) {
  const mode = selectedMode(env);
  if (mode === "off") return mode;
  const missing = REQUIRED[mode].filter((name) => !(env[name] ?? "").trim());
  if (missing.length) throw new Error(`WIN_SIGNING=${mode} needs ${missing.join(", ")}; refusing to build an unsigned installer instead`);
  return mode;
}

/** WIN_PUBLISHER_NAME: one name per line (or separated by ";"). More than one only while moving to a new certificate. */
export function publisherNames(env = process.env) {
  return (env.WIN_PUBLISHER_NAME ?? "").split(/\r?\n|;/).map((name) => name.trim()).filter(Boolean);
}

/** What a signed build lays over electron-builder.yml (electron-builder deep-merges it, and applies `publish` to the
 * first publish entry), or null for an unsigned build. publish.publisherName is what app-update.yml carries, so it holds
 * every name; Azure's own publisherName takes one string. verifyUpdateCodeSignature is never turned off: without it
 * electron-builder would write no publisherName at all. */
export function signingOverlay(env = process.env) {
  const mode = signingMode(env);
  if (mode === "off") return null;
  const publisherName = publisherNames(env);
  const publish = { publisherName };
  if (mode === "azure") {
    return {
      win: {
        azureSignOptions: {
          publisherName: publisherName[0],
          endpoint: env.AZURE_TRUSTED_SIGNING_ENDPOINT.trim(),
          codeSigningAccountName: env.AZURE_TRUSTED_SIGNING_ACCOUNT.trim(),
          certificateProfileName: env.AZURE_TRUSTED_SIGNING_PROFILE.trim(),
        },
      },
      publish,
    };
  }
  // SHA-256 only: one signature per file, and one hook call per file.
  const signtoolOptions = { publisherName, signingHashAlgorithms: ["sha256"] };
  if (mode === "hook" || mode === "esigner") signtoolOptions.sign = HOOK;
  return { win: { signtoolOptions }, publish };
}

// electron-builder signs with a certificate file on its own whenever one of these is set, whatever the config says.
const CERTIFICATE_ENV = ["WIN_CSC_LINK", "WIN_CSC_KEY_PASSWORD", "CSC_LINK", "CSC_KEY_PASSWORD"];

// Every signing secret, and the ones each mode's signer needs.
export const SIGNING_SECRETS = ["ES_USERNAME", "ES_PASSWORD", "ES_CREDENTIAL_ID", "ES_TOTP_SECRET", "AZURE_TENANT_ID", "AZURE_CLIENT_ID", "AZURE_CLIENT_SECRET", "WIN_SIGN_CREDENTIALS"];
export const MODE_SECRETS = {
  off: [],
  esigner: ["ES_USERNAME", "ES_PASSWORD", "ES_CREDENTIAL_ID", "ES_TOTP_SECRET"],
  azure: ["AZURE_TENANT_ID", "AZURE_CLIENT_ID", "AZURE_CLIENT_SECRET"],
  hook: ["WIN_SIGN_CREDENTIALS"],
};

/** The environment electron-builder and its child processes run with. No certificate-file variables, and no signing
 * secret at all, except Azure's: electron-builder runs Invoke-TrustedSigning itself, and Azure's login reads them from
 * the environment. eSigner's and the hook's secrets go to the sign hook's own store (signerSettings). */
export function builderEnv(env = process.env) {
  const mode = signingMode(env);
  const out = { ...env };
  for (const name of [...CERTIFICATE_ENV, ...SIGNING_SECRETS]) {
    if (!(mode === "azure" && MODE_SECRETS.azure.includes(name))) delete out[name];
  }
  return out;
}

/** What scripts/win-sign-hook.cjs reads in eSigner and hook mode: the mode's own secrets and settings, nothing else. */
export function signerSettings(env = process.env) {
  const mode = signingMode(env);
  const names = ["WIN_SIGNING", "WIN_SIGN_COMMAND", "CODE_SIGN_TOOL_PATH", ...MODE_SECRETS[mode]];
  return Object.fromEntries(names.filter((name) => env[name] != null).map((name) => [name, env[name]]));
}

// SSL.com CodeSignTool, as SSL.com's own GitHub Action downloads it. Its release publishes no checksum, so the hash of the
// zip read on 2026-11-20 is pinned here; a changed file stops the build.
export const CODESIGNTOOL = {
  url: "https://github.com/SSLcom/CodeSignTool/releases/download/v1.3.2/CodeSignTool-v1.3.2-windows.zip",
  sha256: "4afc32e8b7f79bbe1de7e4e7049aaad4e0f754357613b9bbec0e3052f06fd36b",
};

/** Download, check and unpack CodeSignTool (it brings its own Java); returns the folder for CODE_SIGN_TOOL_PATH. */
async function installCodeSignTool() {
  const dir = join(process.env.RUNNER_TEMP || tmpdir(), "codesigntool-v1.3.2");
  const zip = `${dir}.zip`;
  const response = await fetch(CODESIGNTOOL.url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`CodeSignTool download failed: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (hash !== CODESIGNTOOL.sha256) throw new Error(`CodeSignTool zip has sha256 ${hash}, expected ${CODESIGNTOOL.sha256}`);
  writeFileSync(zip, bytes);
  mkdirSync(dir, { recursive: true });
  // Windows' own bsdtar reads zip files; Git's GNU tar, earlier on PATH on a runner, does not.
  const tar = process.platform === "win32" ? join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
  execFileSync(tar, ["-xf", zip, "-C", dir], { stdio: "inherit" });
  return dir;
}

/** Repository secrets present while WIN_SIGNING is off: worth a warning, never a silent signed or unsigned surprise. */
export function unusedSigningSecrets(env = process.env) {
  if (signingMode(env) !== "off") return [];
  return ["ES_PASSWORD", "AZURE_CLIENT_SECRET", "WIN_SIGN_CREDENTIALS"].filter((name) => (env[name] ?? "").trim());
}

async function build() {
  const overlay = signingOverlay();
  if (overlay == null) {
    for (const name of unusedSigningSecrets()) console.log(`::warning title=Windows signing is off::${name} is set but WIN_SIGNING is empty, so the installer is unsigned.`);
    // Unsigned: the same command as before signing could be switched on.
    const result = spawnSync("electron-builder", ["--win", "--publish", "never"], { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32", env: builderEnv() });
    process.exit(result.status ?? 1);
  }
  console.log(`Windows signing: ${signingMode()}, publisher ${publisherNames().join(" | ")}`);
  if (signingMode() === "esigner" && !process.env.CODE_SIGN_TOOL_PATH) process.env.CODE_SIGN_TOOL_PATH = await installCodeSignTool();
  // The sign hook runs in this process; electron-builder's children inherit process.env. So the secrets move out of it.
  globalThis[Symbol.for("intelliai.win-signing.secrets")] = signerSettings();
  const env = builderEnv();
  for (const name of Object.keys(process.env)) if (!(name in env)) delete process.env[name];
  const { build: electronBuilder, Platform } = await import("electron-builder");
  // electron-builder reads electron-builder.yml and lays `config` over it (app-builder-lib getConfig, mergePublish).
  await electronBuilder({ targets: Platform.WINDOWS.createTarget(), config: overlay, publish: "never", projectDir: ROOT });
}

// ── checks ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const updaterRequire = createRequire(createRequire(import.meta.url).resolve("electron-updater"));
/** electron-updater's own check, the one an installed app runs on a downloaded update: null when it accepts the file. */
export const updaterVerifySignature = updaterRequire("./windowsExecutableCodeSignatureVerifier.js").verifySignature;
const quietLogger = { info() {}, warn: (message) => console.log(String(message).split("\n")[0]), error: (message) => console.error(message) };

/** The publisherName an app-update.yml carries (what that install's updater will demand), or null when it has none. */
export function appUpdatePublisherNames(text) {
  const names = parse(text)?.publisherName;
  if (names == null) return null;
  return Array.isArray(names) ? names.map(String) : [String(names)];
}

/** Would an app installed with `installedPublisherNames` accept `installer` as its update? null when yes, else why not. */
export async function installedAppAccepts(installedPublisherNames, installer, verify = updaterVerifySignature) {
  // NsisUpdater.verifySignature: an app-update.yml without publisherName verifies nothing.
  if (installedPublisherNames == null) return null;
  return await verify(installedPublisherNames, installer, quietLogger);
}

function powershellJson(command) {
  return JSON.parse(execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { encoding: "utf8" }));
}

const quoted = (path) => `'${path.replace(/'/g, "''")}'`;

/** Status, signer and timestamp of a file's Authenticode signature. */
export function authenticode(file) {
  return powershellJson(`$s = Get-AuthenticodeSignature -LiteralPath ${quoted(file)}; [pscustomobject]@{ status = "$($s.Status)"; subject = "$($s.SignerCertificate.Subject)"; timestamper = "$($s.TimeStamperCertificate.Subject)" } | ConvertTo-Json -Compress`);
}

function signtool() {
  if (process.env.SIGNTOOL_PATH) return process.env.SIGNTOOL_PATH;
  const kits = join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "Windows Kits", "10", "bin");
  const versions = existsSync(kits) ? readdirSync(kits).filter((name) => /^\d+\./.test(name)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).reverse() : [];
  for (const version of versions) {
    const candidate = join(kits, version, "x64", "signtool.exe");
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`signtool.exe not found under ${kits}; set SIGNTOOL_PATH`);
}

/** The gate after the build. Unsigned: app-update.yml must carry no publisherName (or every update is rejected).
 * Signed: signtool's default policy accepts the installer and the app, both carry a timestamp, electron-updater's own
 * check accepts the installer for WIN_PUBLISHER_NAME, and app-update.yml carries exactly those names. */
export async function verify(installer, unpacked, env = process.env) {
  const problems = [];
  const updateConfig = join(unpacked, "resources", "app-update.yml");
  const written = appUpdatePublisherNames(readFileSync(updateConfig, "utf8"));
  if (selectedMode(env) === "off") {
    if (written != null) problems.push(`app-update.yml carries publisherName ${written.join(" | ")} on an unsigned build: every update would be rejected`);
    return problems;
  }
  const names = publisherNames(env);
  if (JSON.stringify(written) !== JSON.stringify(names)) problems.push(`app-update.yml publisherName is ${JSON.stringify(written)}, not ${JSON.stringify(names)}`);
  const app = readdirSync(unpacked).find((name) => /^IntelliAI\.exe$/i.test(name));
  if (!app) problems.push(`no IntelliAI.exe in ${unpacked}`);
  for (const file of [installer, ...(app ? [join(unpacked, app)] : [])]) {
    const result = spawnSync(signtool(), ["verify", "/pa", "/v", file], { encoding: "utf8" });
    if (result.status !== 0) problems.push(`signtool verify /pa rejects ${file}: ${(result.stdout + result.stderr).trim().split("\n").slice(-3).join(" ")}`);
    const signature = authenticode(file);
    if (signature.status !== "Valid") problems.push(`${file}: signature status ${signature.status}`);
    // without a timestamp the signature dies with the certificate (Azure Trusted Signing certificates last three days)
    if (!signature.timestamper) problems.push(`${file}: no timestamp`);
  }
  const refused = await installedAppAccepts(names, installer);
  if (refused != null) problems.push(`electron-updater would refuse this installer for ${names.join(" | ")}: ${refused.split("\n")[0]}`);
  return problems;
}

/** The newest published release's own app-update.yml, read from its installer (7-Zip opens the NSIS installer and the
 * app archive inside it). null when nothing is published yet. */
export function previousReleasePublisherNames(repository, work) {
  const tag = spawnSync("gh", ["release", "view", "--repo", repository, "--json", "tagName", "--jq", ".tagName"], { encoding: "utf8" });
  if (tag.status !== 0) {
    if (/release not found|no releases/i.test(tag.stderr)) return { tag: null, names: null };
    throw new Error(`gh release view failed: ${tag.stderr.trim()}`);
  }
  const version = tag.stdout.trim();
  execFileSync("gh", ["release", "download", version, "--repo", repository, "--pattern", "IntelliAI-setup.exe", "--dir", work, "--clobber"], { stdio: "inherit" });
  const sevenZip = process.env.SEVEN_ZIP_PATH || "7z";
  execFileSync(sevenZip, ["x", "-y", `-o${join(work, "nsis")}`, join(work, "IntelliAI-setup.exe")], { stdio: "ignore" });
  const archive = readdirSync(join(work, "nsis", "$PLUGINSDIR")).find((name) => /^app-64\.7z$/i.test(name));
  if (!archive) throw new Error(`${version}: no app-64.7z in the installer`);
  // "e" with -r: the one file, whatever the archive calls its folder separator
  execFileSync(sevenZip, ["e", "-y", "-r", `-o${join(work, "app")}`, join(work, "nsis", "$PLUGINSDIR", archive), "app-update.yml"], { stdio: "ignore" });
  return { tag: version, names: appUpdatePublisherNames(readFileSync(join(work, "app", "app-update.yml"), "utf8")) };
}

/** The previous-release gate's verdict. Unsigned releases only warn when the previous release cannot be read (no asset,
 * a download or 7-Zip failure); a signed release, or a previous release that IS signed, must be readable and accept. */
export async function checkPrevious({ mode, installer, readPrevious, accepts = installedAppAccepts }) {
  let previous;
  try {
    previous = await readPrevious();
  } catch (error) {
    const message = `could not read the newest published release's publisher name: ${String(error?.message ?? error).split("\n")[0]}`;
    return mode === "off" ? { level: "warning", message: `${message}. Continuing: this release is unsigned.` } : { level: "error", message };
  }
  if (previous.tag == null) return { level: "ok", message: "no published release yet: nothing installed to update" };
  const refused = await accepts(previous.names, installer);
  if (refused != null) {
    return { level: "error", message: `${previous.tag} expects an installer signed by ${previous.names.join(" | ")}; installed apps would refuse this one. ${refused.split("\n")[0]}` };
  }
  return { level: "ok", message: previous.names == null ? `${previous.tag} is unsigned: its updater accepts any installer` : `${previous.tag}'s updater (publisher ${previous.names.join(" | ")}) accepts this installer` };
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "build") return build();
  if (command === "verify") {
    const [installer, unpacked] = args;
    if (!installer || !unpacked) throw new Error("usage: win-signing.mjs verify <installer.exe> <win-unpacked>");
    const problems = await verify(installer, unpacked);
    for (const problem of problems) console.log(`::error title=Windows signature::${problem}`);
    if (problems.length) process.exit(1);
    console.log(selectedMode() === "off" ? "unsigned build: app-update.yml carries no publisherName" : `signed for ${publisherNames().join(" | ")}: signtool, timestamp and electron-updater accept it`);
    return;
  }
  if (command === "check-previous") {
    const [installer] = args;
    if (!installer || !process.env.GITHUB_REPOSITORY) throw new Error("usage: GITHUB_REPOSITORY=owner/repo win-signing.mjs check-previous <installer.exe>");
    const work = mkdtempSync(join(tmpdir(), "intelliai-previous-"));
    try {
      const verdict = await checkPrevious({ mode: selectedMode(), installer, readPrevious: () => previousReleasePublisherNames(process.env.GITHUB_REPOSITORY, work) });
      if (verdict.level === "ok") console.log(verdict.message);
      else console.log(`::${verdict.level} title=Installed apps and this update::${verdict.message}`);
      if (verdict.level === "error") process.exit(1);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
    return;
  }
  throw new Error("usage: win-signing.mjs build | verify <installer> <win-unpacked> | check-previous <installer>");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message ?? error);
    process.exit(1);
  });
}
