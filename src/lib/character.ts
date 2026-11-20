import type { CursorState } from "@/components/CursorAvatar";
import { MAUS_COLORS, type MausColor } from "./mascot";
import { steelBodyImage, type SteelImage } from "./steel-body";

// The IntelliAI character: the furry body as finished pictures with an empty visor, src/assets/intelliai-character/
// character-<px>.webp, square and framed like the mascot pictures. The face is drawn over the visor, so it can move.
const files = import.meta.glob<string>("../assets/intelliai-character/*.webp", { eager: true, query: "?url", import: "default" });

export const CHARACTER_IMAGES: readonly SteelImage[] = Object.entries(files)
  .flatMap(([path, url]) => {
    const match = /\/character-(\d+)\.webp$/.exec(path);
    return match ? [{ body: "character", px: Number(match[1]), url }] : [];
  })
  .sort((a, b) => a.px - b.px);

export function characterImage(size: number, density: number, images: readonly SteelImage[] = CHARACTER_IMAGES): string | null {
  return steelBodyImage("character", size, density, images);
}

/** The hue of the fur's orange tips in the pictures, in degrees. */
const FUR_HUE = 22;

function hueOf(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 0xff) / 255, g = ((n >> 8) & 0xff) / 255, b = (n & 0xff) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round(((h * 60) + 360) % 360);
}

function mix(hex: string, toward: string, amount: number): string {
  const a = Number.parseInt(hex.slice(1), 16), b = Number.parseInt(toward.slice(1), 16);
  const channel = (shift: number) => Math.round(((a >> shift) & 0xff) + ((((b >> shift) & 0xff) - ((a >> shift) & 0xff)) * amount));
  return `#${[channel(16), channel(8), channel(0)].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

export interface Colorway {
  /** CSS filter that turns the fur's orange into the bot's colour; white fur and the black visor keep theirs. */
  filter: string | undefined;
  /** The light the eyes give off. */
  glow: string;
  /** The hot centre of each eye line. */
  core: string;
}

const BRAND: Colorway = { filter: undefined, glow: "#FF9A2E", core: "#FFF1D6" };

export function colorway(color: MausColor): Colorway {
  if (color === "orange" || color === "chrome") return BRAND;
  if (color === "silver") return { filter: "grayscale(1) brightness(1.04)", glow: "#DCE6F2", core: "#FFFFFF" };
  const fill = MAUS_COLORS[color];
  // A colour this build doesn't know (an older or newer bot, a missing field) wears the brand's own, never crashes the page.
  if (!fill) return BRAND;
  const turn = ((hueOf(fill) - FUR_HUE + 540) % 360) - 180;
  return { filter: `hue-rotate(${turn}deg) saturate(1.15)`, glow: mix(fill, "#ffffff", 0.25), core: mix(fill, "#ffffff", 0.82) };
}

export const CHARACTER_FACES = [
  "happy", "excited", "laughing", "wink", "surprised", "curious", "thinking", "focused", "determined", "confused",
  "idea", "love", "sleeping", "relaxed", "cool", "celebrating", "working", "loading", "aha", "sad", "listening",
] as const;
export type CharacterFace = (typeof CHARACTER_FACES)[number];

/** Every mascot state, worn as one of the character sheet's expressions. */
export const FACE_FOR_STATE: Record<CursorState, CharacterFace> = {
  sleeping: "sleeping",
  waking: "relaxed",
  idle: "happy",
  listening: "listening",
  thinking: "thinking",
  searching: "curious",
  working: "working",
  excited: "excited",
  surprised: "surprised",
  suspicious: "determined",
  angry: "determined",
  drowsy: "relaxed",
  happy: "happy",
  curious: "curious",
  confused: "confused",
  bored: "focused",
  proud: "cool",
  shy: "love",
  sad: "sad",
  laughing: "laughing",
  scared: "surprised",
  playful: "wink",
  celebrate: "celebrating",
  orbit: "loading",
  radar: "curious",
  progress: "loading",
  spawning: "aha",
  humming: "happy",
  loading: "loading",
  dictating: "listening",
  sending: "idea",
  receiving: "curious",
  uploading: "loading",
  writing: "focused",
  notifying: "aha",
  alerting: "surprised",
  bouncing: "excited",
  dragging: "happy",
  "powering-down": "sleeping",
};

export const CHARACTER_JOBS = [
  "working", "coding", "analyzing", "automating", "building", "growing", "learning", "planning", "chatting", "creating",
  "collaborating", "shipping",
] as const;
export type CharacterJob = (typeof CHARACTER_JOBS)[number];

const JOB_WORDS: ReadonlyArray<[CharacterJob, RegExp]> = [
  ["shipping", /\b(launch|launches|release|releases|ship|shipping|deploy|deploys|deployment)\b/],
  ["coding", /\b(code|coding|coder|developer|development|engineer|engineering|debug|program|programmer|software|frontend|backend)\b/],
  ["automating", /\b(automation|automations|automate|automates|workflow|workflows|ops|devops|integration|integrations|pipeline)\b/],
  ["analyzing", /\b(research|researcher|analyst|analysis|analytics|analyze|data|investigate|search|insights|audit|review|reviewer)\b/],
  ["growing", /\b(growth|marketing|marketer|sales|campaign|campaigns|seo|outreach|revenue|finance|financial)\b/],
  ["creating", /\b(design|designer|creative|art|artist|illustration|writer|writing|content|copy|story|video|music|brand)\b/],
  ["learning", /\b(learn|learning|teacher|tutor|study|coach|student|education|course)\b/],
  ["planning", /\b(plan|planner|planning|project|projects|manager|schedule|calendar|assistant|organize|organizer|chief|strategy)\b/],
  ["chatting", /\b(support|help|helper|customer|customers|chat|community|concierge|reception|inbox|email|social)\b/],
  ["collaborating", /\b(team|teams|coordinator|coordination|collaborat\w*|hr|people|recruit\w*|hiring)\b/],
  ["building", /\b(build|builder|builds|maker|make|prototype|product|website|app|apps)\b/],
];

/** The job a bot does, read from its name and role, as the character sheet's poses name them. */
export function jobForBot(bot: { name?: string; title?: string | null; description?: string | null }): CharacterJob {
  const profile = `${bot.name ?? ""} ${bot.title ?? ""} ${bot.description ?? ""}`.toLowerCase();
  return JOB_WORDS.find(([, words]) => words.test(profile))?.[0] ?? "working";
}

/** States in which the character is doing its job, so it holds the job's prop. */
export const DOING_STATES: ReadonlySet<CursorState> = new Set<CursorState>([
  "working", "thinking", "searching", "writing", "progress", "orbit", "radar", "loading", "uploading", "sending", "humming",
]);

/** The faces an idle character drifts through on its own, so it reads as alive between turns. */
export const IDLE_MOODS: readonly CharacterFace[] = ["wink", "curious", "love", "relaxed", "laughing", "idea", "excited"];

export type IdleBeat =
  | { kind: "glance"; gaze: { x: number; y: number }; after: number; holdMs: number }
  | { kind: "mood"; face: CharacterFace; after: number; holdMs: number };

/** The next thing an idle character does by itself: look somewhere, or wear a passing mood. `after` is ms from now. */
export function nextIdleBeat(random: () => number = Math.random): IdleBeat {
  const after = 3500 + Math.round(random() * 6000);
  if (random() < 0.55) {
    return { kind: "glance", gaze: { x: random() * 2 - 1, y: random() * 1.2 - 0.6 }, after, holdMs: 1400 };
  }
  return { kind: "mood", face: IDLE_MOODS[Math.floor(random() * IDLE_MOODS.length) % IDLE_MOODS.length]!, after, holdMs: 1800 };
}
