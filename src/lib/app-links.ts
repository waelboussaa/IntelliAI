import { HELP_PAGE_URL } from "../../shared/help-page";

export const APP_REPOSITORY = "https://github.com/waelboussaa/IntelliAI";
/** Whether anyone can open the repository. While it is private every link into it is a 404, so the app shows none. */
export const REPOSITORY_PUBLIC: boolean = false;
export { HELP_PAGE_URL };
export const DOCS_URL = HELP_PAGE_URL;
export const HELP_CENTER_URL = HELP_PAGE_URL;
export const APPROVAL_LEVELS_URL = HELP_PAGE_URL;
export const PASSKEY_HELP_URL = HELP_PAGE_URL;
export const FEEDBACK_URL = "mailto:wael@intelliaihq.com";
export const RELEASES_URL = `${APP_REPOSITORY}/releases`;
/** IntelliAI has no Cloud, plans or pricing page; the local-only edition hides every way in. */
export const PRICING_URL = HELP_PAGE_URL;
export const TEAM_PLANS_URL = HELP_PAGE_URL;
export const CLOUD_PLAN_URL = HELP_PAGE_URL;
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
