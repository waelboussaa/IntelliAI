import { useEffect, useState } from "react";

import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import { SettingRow, SettingsGroup, SettingsRows } from "./SettingsPrimitives";

export type IntelliAIAccountState = { status: "signed-in"; email: string; since: number | null } | { status: "signed-out" } | { status: "unavailable" };

export type IntelliAIAccountBridge = {
  state: () => Promise<IntelliAIAccountState>;
  refresh: () => Promise<IntelliAIAccountState>;
  requestCode: (email: string) => Promise<unknown>;
  verifyCode: (email: string, code: string) => Promise<IntelliAIAccountState>;
  signOut: () => Promise<IntelliAIAccountState>;
};

const ERRORS: Record<string, LocaleKey> = {
  invalid_email: "intelliaiAccount.error.email",
  invalid_otp: "intelliaiAccount.error.code",
  otp_expired: "intelliaiAccount.error.expired",
  rate_limited: "intelliaiAccount.error.tooMany",
  network_unavailable: "intelliaiAccount.error.offline",
};

/** Electron wraps a main-process error as "Error invoking remote method '…': ControlPlaneError: <code>". */
export function accountErrorText(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);
  const code = message.match(/([a-z_]+)\s*$/)?.[1] ?? "";
  return t(ERRORS[code] ?? "intelliaiAccount.error.generic");
}

const FIELD = "rounded-lg border border-hairline/50 bg-inset px-3 py-2.5 text-[14px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent disabled:opacity-50";

export function IntelliAIAccountCard({ bridge = window.ogb?.intelliaiAccount }: { bridge?: IntelliAIAccountBridge }) {
  const [account, setAccount] = useState<IntelliAIAccountState | null>(null);
  const [step, setStep] = useState<"idle" | "email" | "code">("idle");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!bridge) return;
    void bridge.state().then(setAccount).then(() => bridge.refresh()).then(setAccount).catch(() => {});
  }, [bridge]);

  if (!bridge || !account || account.status === "unavailable") return null;

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    void action().catch((cause: unknown) => setError(accountErrorText(cause))).finally(() => setBusy(false));
  };
  const sendCode = () => run(async () => { await bridge.requestCode(email.trim()); setStep("code"); });
  const verify = () => run(async () => {
    setAccount(await bridge.verifyCode(email.trim(), code));
    setStep("idle");
    setCode("");
  });
  const signOut = () => run(async () => setAccount(await bridge.signOut()));

  return (
    <SettingsGroup label={t("intelliaiAccount.title")} block="intelliai-account">
      <SettingsRows>
        {account.status === "signed-in" ? (
          <SettingRow title={account.email} subtitle={t("settings.account.signedIn")}>
            <button type="button" className="ui-button" disabled={busy} onClick={signOut}>{t("accounts.signOut")}</button>
          </SettingRow>
        ) : step === "idle" ? (
          <SettingRow title={t("settings.account.notSignedIn")} subtitle={t("intelliaiAccount.optional")}>
            <button type="button" className="ui-button ui-button-primary" onClick={() => setStep("email")}>{t("intelliaiAccount.signIn")}</button>
          </SettingRow>
        ) : (
          <div className="flex flex-col gap-3 px-4 py-3" data-intelliai-sign-in="">
            <p className="text-[13px] leading-[18px] text-ink-secondary">
              {step === "email" ? t("intelliaiAccount.emailPrompt") : t("intelliaiAccount.codePrompt", { email: email.trim() })}
            </p>
            {step === "email" ? (
              <input autoFocus type="email" autoComplete="email" inputMode="email" value={email} disabled={busy}
                aria-label={t("intelliaiAccount.email")} placeholder={t("common.emailPlaceholder")} className={FIELD}
                onChange={(event) => setEmail(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter" && email.trim()) sendCode(); }} />
            ) : (
              <input autoFocus autoComplete="one-time-code" inputMode="numeric" value={code} disabled={busy}
                aria-label={t("intelliaiAccount.code")} placeholder="12345678" className={FIELD}
                onChange={(event) => setCode(event.target.value.replace(/[^\d]/g, "").slice(0, 8))}
                onKeyDown={(event) => { if (event.key === "Enter" && code.length === 8) verify(); }} />
            )}
            {error && <p role="alert" className="text-[13px] leading-[18px] text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="ui-button" disabled={busy}
                onClick={() => { setStep(step === "code" ? "email" : "idle"); setCode(""); setError(""); }}>
                {t("intelliaiAccount.back")}
              </button>
              {step === "email"
                ? <button type="button" className="ui-button ui-button-primary" disabled={busy || !email.trim()} onClick={sendCode}>{t("intelliaiAccount.sendCode")}</button>
                : <button type="button" className="ui-button ui-button-primary" disabled={busy || code.length !== 8} onClick={verify}>{t("intelliaiAccount.signIn")}</button>}
            </div>
          </div>
        )}
      </SettingsRows>
    </SettingsGroup>
  );
}
