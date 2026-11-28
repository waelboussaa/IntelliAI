// The optional IntelliAI account: an email-code sign-in on IntelliAI's own accounts server
// (cloudflare/accounts). The app works the same signed out; the bearer token never leaves the main process.
import { ControlPlaneError, createControlPlaneClient, normalizeControlPlaneURL } from "./control-plane-client.mjs";

export const INTELLIAI_ACCOUNTS_URL = "https://accounts.getintelliai.com";
const ACCOUNT_FIELD = "intelliaiAccount";

/** INTELLIAI_ACCOUNTS_URL overrides the address for a dev Worker (loopback http allowed); "" turns sign-in off. */
export function intelliaiAccountsURL(environment = process.env) {
  return normalizeControlPlaneURL(environment.INTELLIAI_ACCOUNTS_URL ?? INTELLIAI_ACCOUNTS_URL);
}

const SIGNED_OUT = Object.freeze({ status: "signed-out" });

function stored(credentials) {
  const account = credentials?.[ACCOUNT_FIELD];
  return account && typeof account.token === "string" && typeof account.email === "string" ? account : null;
}

/** What the renderer may see: never the token. */
function publicState(account) {
  return account ? { status: "signed-in", email: account.email, since: account.since ?? null } : SIGNED_OUT;
}

/** The account is made on first use; only the main window may change it. */
export function installIntelliAIAccountIpc(ipcMain, requireMainWindowSender, options) {
  let account = null;
  const ensure = () => (account ??= createIntelliAIAccount({ baseURL: intelliaiAccountsURL(), ...options }));
  const fromMainWindow = (run) => (event, ...args) => {
    requireMainWindowSender(event);
    return run(ensure(), ...args);
  };
  ipcMain.handle("intelliai-account:state", () => ensure().state());
  ipcMain.handle("intelliai-account:refresh", () => ensure().refresh());
  ipcMain.handle("intelliai-account:request-code", fromMainWindow((signIn, email) => signIn.requestCode(email)));
  ipcMain.handle("intelliai-account:verify-code", fromMainWindow((signIn, email, code) => signIn.verifyCode(email, code)));
  ipcMain.handle("intelliai-account:sign-out", fromMainWindow((signIn) => signIn.signOut()));
}

export function createIntelliAIAccount({ baseURL, readCredentials, updateCredentials, appVersion, os, fetchImpl }) {
  const client = baseURL ? createControlPlaneClient({ baseURL, fetchImpl }) : null;
  const clientHeaders = { "x-intelliai-version": appVersion, "x-intelliai-os": os };
  const save = (account) => updateCredentials((document) => ({ ...document, [ACCOUNT_FIELD]: account }));
  const forget = () => updateCredentials((document) => {
    const { [ACCOUNT_FIELD]: _gone, ...rest } = document;
    return rest;
  });
  const requireClient = () => {
    if (!client) throw new ControlPlaneError("accounts_unavailable");
    return client;
  };

  return {
    available: Boolean(client),

    state() {
      return client ? publicState(stored(readCredentials())) : { status: "unavailable" };
    },

    async requestCode(email) {
      return requireClient().requestOTP(email);
    },

    async verifyCode(email, code) {
      const accounts = requireClient();
      const { accountToken } = await accounts.verifyOTP(email, code);
      const user = await accounts.me(accountToken, clientHeaders);
      const account = { token: accountToken, email: user.email, since: Date.now() };
      await save(account);
      return publicState(account);
    },

    /** Checks the saved session with the server; a session the server no longer knows is forgotten. */
    async refresh() {
      const account = stored(readCredentials());
      if (!client || !account) return this.state();
      try {
        const user = await client.me(account.token, clientHeaders);
        if (user.email !== account.email) await save({ ...account, email: user.email });
      } catch (error) {
        if (error?.status === 401) await forget();
      }
      return this.state();
    },

    async signOut() {
      const account = stored(readCredentials());
      if (client && account) await client.signOut(account.token).catch(() => {});
      await forget();
      return SIGNED_OUT;
    },
  };
}
