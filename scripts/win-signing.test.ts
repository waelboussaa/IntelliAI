// The Windows signing switch (scripts/win-signing.mjs): unsigned unless WIN_SIGNING picks a path with everything it
// needs, settings electron-builder accepts, and updates that already-installed apps accept, from unsigned to signed.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import {
  appUpdatePublisherNames, authenticode, builderEnv, checkPrevious, CODESIGNTOOL, HOOK, installedAppAccepts, MODES, publisherNames, REQUIRED,
  SIGNING_SECRETS, signerSettings, signingMode, signingOverlay, unusedSigningSecrets, updaterVerifySignature,
} from "./win-signing.mjs";

const require = createRequire(import.meta.url);
const hook = require("./win-sign-hook.cjs") as {
  (configuration: { path: string }, env?: Record<string, string | undefined>): Promise<void>;
  signCommand(template: string, file: string): string;
  esignerCommand(env: Record<string, string | undefined>, file: string): { command: string; args: string[]; cwd: string };
};
const { NsisUpdater } = require("electron-updater") as { NsisUpdater: { prototype: { verifySignature(file: string): Promise<string | null> } } };
// electron-builder's own config loading (electron-builder.yml plus the overlay, as `build({ config })` does) and schema check
const { getConfig, validateConfiguration } = require(require.resolve("app-builder-lib/out/util/config/config.js", { paths: [require.resolve("electron-builder")] })) as {
  getConfig(projectDir: string, configPath: string | null, configFromOptions: object | null): Promise<Record<string, any>>;
  validateConfiguration(config: unknown, logger: unknown): Promise<void>;
};
const ROOT = fileURLToPath(new URL("..", import.meta.url));

const FULL: Record<string, Record<string, string>> = {
  azure: {
    WIN_SIGNING: "azure", AZURE_TENANT_ID: "t", AZURE_CLIENT_ID: "c", AZURE_CLIENT_SECRET: "s",
    AZURE_TRUSTED_SIGNING_ENDPOINT: "https://weu.codesigning.azure.net/", AZURE_TRUSTED_SIGNING_ACCOUNT: "intelliai",
    AZURE_TRUSTED_SIGNING_PROFILE: "public", WIN_PUBLISHER_NAME: "IntelliAI SARL",
  },
  esigner: { WIN_SIGNING: "esigner", ES_USERNAME: "u", ES_PASSWORD: "s", ES_CREDENTIAL_ID: "c", ES_TOTP_SECRET: "t", WIN_PUBLISHER_NAME: "IntelliAI SARL" },
  hook: { WIN_SIGNING: "hook", WIN_SIGN_COMMAND: "signer --in {file}", WIN_PUBLISHER_NAME: "IntelliAI SARL" },
};
const builderYml = parse(readFileSync(new URL("../electron-builder.yml", import.meta.url), "utf8"));
const temporary: string[] = [];
afterEach(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("the signing switch", () => {
  it("is off, with no electron-builder settings, when WIN_SIGNING is empty, even with signing secrets present", () => {
    for (const env of [{}, { WIN_SIGNING: "" }, { WIN_SIGNING: " off " }, { ...FULL.azure, WIN_SIGNING: "" }, { ...FULL.esigner, WIN_SIGNING: "" }]) {
      expect(signingMode(env)).toBe("off");
      expect(signingOverlay(env)).toBeNull();
    }
    expect(unusedSigningSecrets({ ...FULL.azure, ...FULL.esigner, WIN_SIGNING: "" })).toEqual(["ES_PASSWORD", "AZURE_CLIENT_SECRET"]);
    expect(unusedSigningSecrets(FULL.azure)).toEqual([]);
  });

  it("never hands electron-builder a certificate file, so only the selected mode signs", () => {
    const stored = { WIN_CSC_LINK: "MIIK", WIN_CSC_KEY_PASSWORD: "p", CSC_LINK: "MIIK", CSC_KEY_PASSWORD: "p", PATH: "x" };
    const names = Object.keys(stored).filter((name) => name !== "PATH");
    for (const env of [stored, { ...FULL.azure, ...stored }, { ...FULL.esigner, ...stored }, { ...FULL.hook, ...stored }]) {
      const out = builderEnv(env);
      for (const name of names) expect(out, name).not.toHaveProperty(name);
      expect(out.PATH).toBe("x");
    }
  });

  it("keeps signing secrets away from electron-builder's child processes; each signer gets only its own mode's", () => {
    const all = { ...FULL.azure, ...FULL.esigner, ...FULL.hook, WIN_SIGN_CREDENTIALS: "k", PATH: "x" };
    const kept = (mode: string) => SIGNING_SECRETS.filter((name) => name in builderEnv({ ...all, WIN_SIGNING: mode }));
    expect(kept("off")).toEqual([]);
    expect(kept("esigner")).toEqual([]);
    expect(kept("hook")).toEqual([]);
    // Azure's login is run by electron-builder itself and reads them from the environment
    expect(kept("azure")).toEqual(["AZURE_TENANT_ID", "AZURE_CLIENT_ID", "AZURE_CLIENT_SECRET"]);
    expect(signerSettings({ ...all, WIN_SIGNING: "esigner" })).toEqual({ WIN_SIGNING: "esigner", WIN_SIGN_COMMAND: "signer --in {file}", ES_USERNAME: "u", ES_PASSWORD: "s", ES_CREDENTIAL_ID: "c", ES_TOTP_SECRET: "t" });
    expect(signerSettings({ ...all, WIN_SIGNING: "hook" })).toEqual({ WIN_SIGNING: "hook", WIN_SIGN_COMMAND: "signer --in {file}", WIN_SIGN_CREDENTIALS: "k" });
  });

  it("refuses an unknown mode", () => {
    expect(() => signingMode({ WIN_SIGNING: "yes" })).toThrow(/one of off, esigner, azure, hook/);
  });

  it.each(Object.keys(REQUIRED))("refuses %s with anything missing, instead of building unsigned", (mode) => {
    expect(signingMode(FULL[mode]!)).toBe(mode);
    for (const name of REQUIRED[mode as keyof typeof REQUIRED]) {
      expect(() => signingMode({ ...FULL[mode], [name]: " " }), name).toThrow(new RegExp(`WIN_SIGNING=${mode} needs ${name}`));
    }
  });

  it("reads one publisher name per line, or several separated by semicolons while moving to a new certificate", () => {
    expect(publisherNames({ WIN_PUBLISHER_NAME: "IntelliAI SARL" })).toEqual(["IntelliAI SARL"]);
    expect(publisherNames({ WIN_PUBLISHER_NAME: "Old Name\r\nNew Name\n" })).toEqual(["Old Name", "New Name"]);
    expect(publisherNames({ WIN_PUBLISHER_NAME: "Old Name; New Name" })).toEqual(["Old Name", "New Name"]);
  });

  it("gives each path its own electron-builder settings, always with the publisher name and never without update checks", () => {
    const publish = { publisherName: ["IntelliAI SARL"] };
    expect(signingOverlay(FULL.azure)).toEqual({
      win: { azureSignOptions: { publisherName: "IntelliAI SARL", endpoint: "https://weu.codesigning.azure.net/", codeSigningAccountName: "intelliai", certificateProfileName: "public" } },
      publish,
    });
    // eSigner signs through the same hook; its credentials stay in the environment, never in a config
    expect(signingOverlay(FULL.esigner)).toEqual({ win: { signtoolOptions: { publisherName: ["IntelliAI SARL"], signingHashAlgorithms: ["sha256"], sign: HOOK } }, publish });
    expect(signingOverlay(FULL.hook)).toEqual({ win: { signtoolOptions: { publisherName: ["IntelliAI SARL"], signingHashAlgorithms: ["sha256"], sign: HOOK } }, publish });
    // while moving to a new certificate, app-update.yml lists both names; Azure signs as the first
    const moving = signingOverlay({ ...FULL.azure, WIN_PUBLISHER_NAME: "New Name\nOld Name" })!;
    expect(moving.publish.publisherName).toEqual(["New Name", "Old Name"]);
    expect(moving.win.azureSignOptions.publisherName).toBe("New Name");
    for (const mode of Object.keys(FULL)) {
      expect(JSON.stringify(signingOverlay(FULL[mode]))).not.toMatch(/verifyUpdateCodeSignature|MIIK|"p"|"s"/);
    }
    expect(builderYml.win.verifyUpdateCodeSignature).toBeUndefined();
  });

  it("leaves electron-builder.yml unsigned, so the default build writes no publisherName", () => {
    expect(builderYml.win.signtoolOptions).toBeUndefined();
    expect(builderYml.win.azureSignOptions).toBeUndefined();
    expect(JSON.stringify(builderYml)).not.toContain("publisherName");
  });

  it.each(["off", ...Object.keys(FULL)])("merges into electron-builder.yml as electron-builder does, into a configuration it accepts (%s)", async (mode) => {
    const overlay = mode === "off" ? null : signingOverlay(FULL[mode]!);
    const config = await getConfig(ROOT, null, overlay == null ? null : structuredClone(overlay));
    await expect(validateConfiguration(config, { isEnabled: false, add() {} })).resolves.toBeUndefined();
    // the feed still points at this repository, and carries the publisher names only when signed
    expect(config.publish).toEqual([{ provider: "github", owner: "waelboussaa", repo: "IntelliAI", ...(overlay ? { publisherName: ["IntelliAI SARL"] } : {}) }]);
    expect(config.win.extraResources).toEqual(builderYml.win.extraResources);
    expect(config.win.verifyUpdateCodeSignature).toBeUndefined();
    if (mode === "off") expect(JSON.stringify(config.win)).not.toMatch(/azureSignOptions|signtoolOptions|publisherName/);
  });

  it("knows every mode it documents", () => {
    expect(MODES).toEqual(["off", ...Object.keys(REQUIRED)]);
    const docs = readFileSync(new URL("../docs/releasing.md", import.meta.url), "utf8");
    for (const name of new Set(Object.values(REQUIRED).flat())) expect(docs, name).toContain(name);
  });
});

describe("the custom sign hook", () => {
  it("runs SSL.com CodeSignTool with its bundled Java, credentials as separate arguments, signing in place", () => {
    const dir = mkdtempSync(join(tmpdir(), "intelliai-cst-"));
    temporary.push(dir);
    for (const path of ["jdk-11.0.2/bin", "jar"]) mkdirSync(join(dir, path), { recursive: true });
    writeFileSync(join(dir, "jar", "code_sign_tool-1.3.2.jar"), "");
    const env = { ...FULL.esigner, CODE_SIGN_TOOL_PATH: dir };
    const { command, args, cwd } = hook.esignerCommand(env, "C:\\a b\\IntelliAI.exe");
    expect(command).toBe(join(dir, "jdk-11.0.2", "bin", process.platform === "win32" ? "java.exe" : "java"));
    expect(cwd).toBe(dir);
    expect(args).toEqual([
      "-jar", join(dir, "jar", "code_sign_tool-1.3.2.jar"), "sign", "-username=u", "-password=s", "-credential_id=c", "-totp_secret=t",
      "-input_file_path=C:\\a b\\IntelliAI.exe", "-override=true",
    ]);
    expect(() => hook.esignerCommand({ ...env, ES_TOTP_SECRET: "" }, "x.exe")).toThrow(/needs ES_TOTP_SECRET/);
    expect(() => hook.esignerCommand({ ...env, CODE_SIGN_TOOL_PATH: "" }, "x.exe")).toThrow(/CODE_SIGN_TOOL_PATH/);
    expect(CODESIGNTOOL.url).toMatch(/^https:\/\/github\.com\/SSLcom\/CodeSignTool\/releases\/download\/v[\d.]+\//);
    expect(CODESIGNTOOL.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("puts the quoted path where {file} is, and needs {file}", () => {
    expect(hook.signCommand("signer sign --input {file} --again {file}", "C:\\a b\\IntelliAI.exe")).toBe('signer sign --input "C:\\a b\\IntelliAI.exe" --again "C:\\a b\\IntelliAI.exe"');
    expect(() => hook.signCommand("signer sign", "x.exe")).toThrow(/must contain \{file\}/);
    expect(() => hook.signCommand("signer {file}", 'a"b.exe')).toThrow(/double quote/);
  });

  it("runs the command once for the file, and fails the build when the signer fails", async () => {
    const dir = mkdtempSync(join(tmpdir(), "intelliai-hook-"));
    temporary.push(dir);
    const log = join(dir, "signed.log");
    const file = join(dir, "My App.exe");
    writeFileSync(file, "");
    // a secret in this process's environment, and another mode's in the settings: the command sees neither
    vi.stubEnv("ES_PASSWORD", "leak");
    const settings = {
      WIN_SIGNING: "hook", WIN_SIGN_CREDENTIALS: "cred", AZURE_CLIENT_SECRET: "other",
      WIN_SIGN_COMMAND: `node -e "const e = process.env; require('fs').appendFileSync(process.argv[1], [process.argv[2], e.WIN_SIGN_FILE, e.WIN_SIGN_CREDENTIALS, e.ES_PASSWORD ?? '-', e.AZURE_CLIENT_SECRET ?? '-'].join('|'))" "${log}" {file}`,
    };
    await hook({ path: file }, settings);
    expect(readFileSync(log, "utf8")).toBe(`${file}|${file}|cred|-|-`);
    await expect(hook({ path: file }, { ...settings, WIN_SIGN_COMMAND: "node -e \"process.exit(3)\" {file}" })).rejects.toThrow(/WIN_SIGN_COMMAND failed .* \(exit 3\)/);
    vi.unstubAllEnvs();
  });
});

describe("the previous-release gate", () => {
  const installer = "C:\\IntelliAI-2.0.0-setup.exe";
  const unreadable = async () => { throw new Error("no asset matching IntelliAI-setup.exe\nmore"); };
  const refuse = async () => "publisherNames: Wael Boussaa, raw info: unsigned";
  const accept = async () => null;

  it("only warns on an unsigned release when the previous release cannot be read", async () => {
    expect(await checkPrevious({ mode: "off", installer, readPrevious: unreadable, accepts: accept }))
      .toEqual({ level: "warning", message: "could not read the newest published release's publisher name: no asset matching IntelliAI-setup.exe. Continuing: this release is unsigned." });
  });

  it("fails a signed release when the previous release cannot be read", async () => {
    expect((await checkPrevious({ mode: "esigner", installer, readPrevious: unreadable, accepts: accept })).level).toBe("error");
  });

  it("fails an unsigned release after a signed one, and a release signed by another publisher", async () => {
    const signed = async () => ({ tag: "v1.0.0", names: ["Wael Boussaa"] });
    const off = await checkPrevious({ mode: "off", installer, readPrevious: signed, accepts: refuse });
    expect(off.level).toBe("error");
    expect(off.message).toMatch(/^v1\.0\.0 expects an installer signed by Wael Boussaa; installed apps would refuse this one/);
    expect((await checkPrevious({ mode: "esigner", installer, readPrevious: signed, accepts: refuse })).level).toBe("error");
    expect((await checkPrevious({ mode: "esigner", installer, readPrevious: signed, accepts: accept })).level).toBe("ok");
  });

  it("passes with nothing published, and after an unsigned release", async () => {
    expect(await checkPrevious({ mode: "off", installer, readPrevious: async () => ({ tag: null, names: null }) }))
      .toEqual({ level: "ok", message: "no published release yet: nothing installed to update" });
    // the real rule: an unsigned previous release accepts anything, without asking Windows
    for (const mode of ["off", "esigner"]) {
      expect(await checkPrevious({ mode, installer, readPrevious: async () => ({ tag: "v1.0.0", names: null }) }))
        .toEqual({ level: "ok", message: "v1.0.0 is unsigned: its updater accepts any installer" });
    }
  });
});

describe("updates for already-installed apps", () => {
  it("reads the publisher names an install will demand from its app-update.yml", () => {
    expect(appUpdatePublisherNames("owner: waelboussaa\nrepo: IntelliAI\nprovider: github\n")).toBeNull();
    expect(appUpdatePublisherNames("provider: github\npublisherName:\n  - IntelliAI SARL\n")).toEqual(["IntelliAI SARL"]);
    expect(appUpdatePublisherNames("provider: github\npublisherName: IntelliAI SARL\n")).toEqual(["IntelliAI SARL"]);
  });

  it("follows electron-updater's own rule: an app-update.yml without publisherName checks nothing", async () => {
    // NsisUpdater.verifySignature, the method an installed app runs on every downloaded update
    const verify = vi.fn(async () => "refused");
    const updater = (config: object) => ({ configOnDisk: { value: Promise.resolve(config) }, _verifyUpdateCodeSignature: verify });
    await expect(NsisUpdater.prototype.verifySignature.call(updater({ provider: "github" }), "C:\\update.exe")).resolves.toBeNull();
    expect(verify).not.toHaveBeenCalled();
    await expect(NsisUpdater.prototype.verifySignature.call(updater({ provider: "github", publisherName: "IntelliAI SARL" }), "C:\\update.exe")).resolves.toBe("refused");
    expect(verify).toHaveBeenCalledWith(["IntelliAI SARL"], "C:\\update.exe");
    // and the release gate applies the same rule
    const gate = vi.fn(async () => null);
    await expect(installedAppAccepts(null, "C:\\update.exe", gate)).resolves.toBeNull();
    expect(gate).not.toHaveBeenCalled();
    await installedAppAccepts(["IntelliAI SARL"], "C:\\update.exe", gate);
    expect(gate).toHaveBeenCalledWith(["IntelliAI SARL"], "C:\\update.exe", expect.anything());
  });

  // electron-updater's real check, through PowerShell's Get-AuthenticodeSignature, on real files.
  it.skipIf(process.platform !== "win32")("accepts unsigned→signed, keeps signed→signed to the same publisher, and refuses signed→unsigned or another publisher", { timeout: 60_000 }, async () => {
    const node = authenticode(process.execPath);
    const cn = /(?:^|,\s*)CN=("?)([^",]+)\1/.exec(node.subject)?.[2];
    if (node.status !== "Valid" || !cn) return; // this Node build is unsigned: nothing signed to try
    const dir = mkdtempSync(join(tmpdir(), "intelliai-updates-"));
    temporary.push(dir);
    const signed = join(dir, "IntelliAI-2.0.0-setup.exe");
    copyFileSync(process.execPath, signed);
    const unsigned = join(dir, "IntelliAI-2.0.1-setup.exe");
    writeFileSync(unsigned, "MZ not a signed installer");
    // an unsigned install (no publisherName) takes the first signed release
    expect(await installedAppAccepts(null, signed)).toBeNull();
    // a signed install takes the next release signed by the same publisher, by name or by full DN
    expect(await installedAppAccepts([cn], signed)).toBeNull();
    expect(await updaterVerifySignature([node.subject], signed, { info() {}, warn() {}, error() {} })).toBeNull();
    // while moving to a new certificate, a list with both names takes either
    expect(await installedAppAccepts(["Some Future Publisher", cn], signed)).toBeNull();
    // but a signed install refuses an unsigned release, and one signed by a publisher it does not list
    expect(await installedAppAccepts([cn], unsigned)).toMatch(/publisherNames/);
    expect(await installedAppAccepts(["Some Other Publisher"], signed)).toMatch(/publisherNames/);
  });
});

describe("the CLI", () => {
  it("refuses a half-configured signing mode before electron-builder starts", () => {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL("./win-signing.mjs", import.meta.url)), "build"], {
      env: { ...process.env, WIN_SIGNING: "azure", AZURE_TENANT_ID: "", AZURE_CLIENT_ID: "", AZURE_CLIENT_SECRET: "" },
      encoding: "utf8",
      timeout: 30_000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("WIN_SIGNING=azure needs AZURE_TENANT_ID");
  });
});
