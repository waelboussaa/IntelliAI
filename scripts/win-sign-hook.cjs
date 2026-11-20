// electron-builder's win.signtoolOptions.sign hook (scripts/win-signing.mjs, docs/releasing.md). electron-builder calls
// it once for every file it signs (the app, the uninstaller, the installer), before it hashes the installer for
// latest.yml, so the update feed matches the signed bytes.
//
//   WIN_SIGNING=esigner  SSL.com eSigner (cloud key): CodeSignTool, installed by win-signing.mjs at CODE_SIGN_TOOL_PATH,
//                        signs the file in place with ES_USERNAME, ES_PASSWORD, ES_CREDENTIAL_ID and ES_TOTP_SECRET.
//   WIN_SIGNING=hook     any other signer: WIN_SIGN_COMMAND with {file} replaced by the quoted path (a cloud HSM or KMS
//                        tool, or signtool with a USB token on a self-hosted runner). The command must timestamp.
//
// The secrets: win-signing.mjs takes them out of process.env before electron-builder starts (so its own child processes
// never see them) and leaves them in SECRETS_KEY. Each signer runs with a minimal environment holding only its own.
"use strict";
const { spawnSync } = require("node:child_process");
const { existsSync, readdirSync } = require("node:fs");
const { join } = require("node:path");

const SECRETS_KEY = Symbol.for("intelliai.win-signing.secrets");

/** The signing settings: what win-signing.mjs stored, else the environment (a direct call, as in the tests). */
function settings() {
  return globalThis[SECRETS_KEY] ?? process.env;
}

/** Just what a Windows process needs to start, find programs and write temporary files. */
function baseEnv(from = process.env) {
  const out = {};
  for (const name of ["PATH", "Path", "PATHEXT", "SystemRoot", "SYSTEMROOT", "windir", "ComSpec", "TEMP", "TMP"]) {
    if (from[name] != null) out[name] = from[name];
  }
  return out;
}

/** The command line for one file. Paths cannot contain a double quote on Windows, so quoting is enough. */
function signCommand(template, file) {
  if (!template || !template.includes("{file}")) throw new Error("WIN_SIGN_COMMAND must contain {file}, where the path to sign goes");
  if (file.includes('"')) throw new Error(`cannot sign a path with a double quote: ${file}`);
  return template.split("{file}").join(`"${file}"`);
}

/** CodeSignTool as SSL.com's own GitHub Action runs it: its bundled Java, its jar, `sign ... -override=true`. Arguments
 * go straight to Java, never through a shell. CodeSignTool takes the credentials only as arguments, so they are visible
 * to other processes on the same (ephemeral) runner while it runs; the workflow never prints the command. */
function esignerCommand(env, file) {
  const root = env.CODE_SIGN_TOOL_PATH;
  if (!root || !existsSync(root)) throw new Error("CODE_SIGN_TOOL_PATH is not set to an installed CodeSignTool (win-signing.mjs installs it)");
  const jdk = readdirSync(root).find((name) => /^jdk/i.test(name));
  const jar = existsSync(join(root, "jar")) ? readdirSync(join(root, "jar")).find((name) => /^code_sign_tool-.*\.jar$/i.test(name)) : undefined;
  if (!jdk || !jar) throw new Error(`no bundled Java or code_sign_tool jar under ${root}`);
  const java = join(root, jdk, "bin", process.platform === "win32" ? "java.exe" : "java");
  for (const name of ["ES_USERNAME", "ES_PASSWORD", "ES_CREDENTIAL_ID", "ES_TOTP_SECRET"]) {
    if (!(env[name] ?? "").trim()) throw new Error(`WIN_SIGNING=esigner needs ${name}`);
  }
  return {
    command: java,
    args: [
      "-jar", join(root, "jar", jar), "sign",
      `-username=${env.ES_USERNAME}`, `-password=${env.ES_PASSWORD}`, `-credential_id=${env.ES_CREDENTIAL_ID}`, `-totp_secret=${env.ES_TOTP_SECRET}`,
      `-input_file_path=${file}`, "-override=true",
    ],
    cwd: root,
    env: baseEnv(),
  };
}

/** The minimal environment WIN_SIGN_COMMAND runs with: no other secret, no CI token. */
function hookEnv(env, file) {
  const out = { ...baseEnv(), WIN_SIGN_FILE: file };
  if (env.WIN_SIGN_CREDENTIALS) out.WIN_SIGN_CREDENTIALS = env.WIN_SIGN_CREDENTIALS;
  return out;
}

async function sign(configuration, env = settings()) {
  const file = configuration.path;
  const mode = (env.WIN_SIGNING ?? "").trim().toLowerCase();
  let result;
  if (mode === "esigner") {
    const { command, args, cwd, env: childEnv } = esignerCommand(env, file);
    result = spawnSync(command, args, { cwd, stdio: "inherit", env: childEnv });
  } else {
    result = spawnSync(signCommand(env.WIN_SIGN_COMMAND, file), { shell: true, stdio: "inherit", env: hookEnv(env, file) });
  }
  if (result.status !== 0) throw new Error(`${mode === "esigner" ? "CodeSignTool" : "WIN_SIGN_COMMAND"} failed for ${file} (exit ${result.status ?? result.signal ?? result.error?.message})`);
}

module.exports = sign;
module.exports.default = sign;
module.exports.signCommand = signCommand;
module.exports.esignerCommand = esignerCommand;
module.exports.hookEnv = hookEnv;
module.exports.SECRETS_KEY = SECRETS_KEY;
