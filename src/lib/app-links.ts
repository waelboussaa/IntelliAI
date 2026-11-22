export const APP_REPOSITORY = "https://github.com/waelboussaa/IntelliAI";
/** Every in-app help, docs and Learn more link: no docs site ships with the app, so they open the repository's README. */
export const README_URL = `${APP_REPOSITORY}#readme`;
export const DOCS_URL = README_URL;
export const HELP_CENTER_URL = README_URL;
export const APPROVAL_LEVELS_URL = README_URL;
export const PASSKEY_HELP_URL = README_URL;
export const FEEDBACK_URL = `${APP_REPOSITORY}/issues/new/choose`;
export const RELEASES_URL = `${APP_REPOSITORY}/releases`;
/** IntelliAI has no Cloud, plans or pricing page (the local-only edition hides every way in): these point to the README. */
export const PRICING_URL = README_URL;
export const TEAM_PLANS_URL = README_URL;
export const CLOUD_PLAN_URL = README_URL;
/** A reserved example address, shown only as the placeholder of the (hidden) organization portal field. */
export const EXAMPLE_ADMIN_ORIGIN = "https://admin.example.com";
/** The Admin's team People page (openmaus-cloud docs/team-seats.md): people, seats and roles are managed there, never in
 * the app. `invite` opens its invite box (Owner and Admins); `seats` its seat stepper (the Owner, whose card pays). */
export const TEAM_PEOPLE_PAGES = { invite: "people?do=invite", seats: "people?do=seats" } as const;
/** `cloudPage`: the Admin's Cloud pages for this team's Cloud (`<admin origin>/cloud`), sent by the server. */
export function teamPeoplePage(team: { id: string; cloudPage?: string } | null | undefined, open: keyof typeof TEAM_PEOPLE_PAGES = "invite"): string | null {
  return team?.cloudPage ? `${team.cloudPage}/team/${encodeURIComponent(team.id)}/${TEAM_PEOPLE_PAGES[open]}` : null;
}
export function withSource(url: string, source: string): string {
  const target = new URL(url);
  target.searchParams.set("src", source);
  return target.href;
}
export const LICENSE_URL = `${APP_REPOSITORY}/blob/main/LICENSE`;
/** What IntelliAI changed in the work it is built from, and how it is named. */
export const INTELLIAI_NOTES_URL = `${APP_REPOSITORY}/blob/main/INTELLIAI.md`;
/** The licenses and notices of the open-source work the app is built from. */
export const NOTICE_URL = `${APP_REPOSITORY}/blob/main/NOTICE`;

export function appVersion(): string {
  return typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
}

export function desktopAppVersion(): string {
  return (typeof window !== "undefined" && window.ogb?.app?.version) || appVersion();
}

const PLATFORM_NAMES: Record<string, string> = {
  darwin: "macOS",
  win32: "Windows",
  linux: "Linux",
};

export function platformLabel(platform?: string): string | null {
  return (platform && PLATFORM_NAMES[platform]) ?? null;
}

export async function openExternalLink(url: string): Promise<void> {
  if (window.ogb?.openExternal) {
    await window.ogb.openExternal(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/** A browser hands a mailto: link to its own mail app; the desktop app's window may not navigate to one, so main opens it. */
export async function openEmailDraft(url: string): Promise<void> {
  if (window.ogb) return openExternalLink(url);
  window.location.href = url;
}
