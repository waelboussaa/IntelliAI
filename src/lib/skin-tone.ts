import { useSyncExternalStore } from "react";
import { subscribeSkin } from "./skins";

export type SkinTone = "dark" | "light";

export function readSkinTone(): SkinTone {
  const root = globalThis.document?.documentElement;
  if (!root || typeof getComputedStyle !== "function") return "dark";
  return getComputedStyle(root).getPropertyValue("--code-color-scheme").trim() === "light" ? "light" : "dark";
}

/** Whether the skin being worn is light or dark, for drawings that pick their palette from it. */
export function useSkinTone(): SkinTone {
  return useSyncExternalStore(subscribeSkin, readSkinTone, () => "dark");
}
