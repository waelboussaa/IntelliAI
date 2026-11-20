import { describe, expect, it } from "vitest";
import { CURSOR_STATES } from "@/components/CursorAvatar";
import { CHARACTER_FACES, CHARACTER_JOBS, characterImage, colorway, DOING_STATES, FACE_FOR_STATE, IDLE_MOODS, jobForBot, nextIdleBeat } from "./character";
import { MAUS_COLOR_NAMES } from "./mascot";

const images = [40, 88, 256, 512].map((px) => ({ body: "character", px, url: `/character-${px}.webp` }));

describe("the IntelliAI character", () => {
  it("wears one of the sheet's expressions in every mascot state", () => {
    for (const state of CURSOR_STATES) expect(CHARACTER_FACES).toContain(FACE_FOR_STATE[state]);
  });

  it("keeps the brand orange for orange and chrome, and turns the fur for every other colour", () => {
    expect(colorway("orange").filter).toBeUndefined();
    expect(colorway("chrome").filter).toBeUndefined();
    expect(colorway("silver").filter).toContain("grayscale");
    for (const color of MAUS_COLOR_NAMES.filter((name) => !["orange", "chrome", "silver"].includes(name))) {
      expect(colorway(color).filter, color).toMatch(/^hue-rotate\(-?\d+deg\) saturate\(1\.15\)$/);
      expect(colorway(color).glow, color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("turns the shortest way round the colour wheel", () => {
    for (const color of MAUS_COLOR_NAMES) {
      const turn = /hue-rotate\((-?\d+)deg\)/.exec(colorway(color).filter ?? "");
      if (turn) expect(Math.abs(Number(turn[1])), color).toBeLessThanOrEqual(180);
    }
  });

  it("reads the job from the bot's name and role", () => {
    expect(jobForBot({ name: "Ada", title: "Software engineer" })).toBe("coding");
    expect(jobForBot({ name: "Scout", description: "Does market research" })).toBe("analyzing");
    expect(jobForBot({ name: "Nova", title: "Growth marketer" })).toBe("growing");
    expect(jobForBot({ name: "Iris", title: "Designer" })).toBe("creating");
    expect(jobForBot({ name: "Atlas", title: "Release manager", description: "Ships every Friday" })).toBe("shipping");
    expect(jobForBot({ name: "Luna", title: "Chief of Staff" })).toBe("planning");
    expect(jobForBot({ name: "Pepper" })).toBe("working");
    expect(CHARACTER_JOBS).toContain(jobForBot({ name: "Echo", title: "Customer support" }));
  });

  it("holds a prop only while it is doing something", () => {
    expect(DOING_STATES.has("working")).toBe(true);
    expect(DOING_STATES.has("idle")).toBe(false);
    expect(DOING_STATES.has("sleeping")).toBe(false);
  });

  it("draws from the smallest picture with a device pixel for every pixel", () => {
    expect(characterImage(32, 1, images)).toBe("/character-40.webp");
    expect(characterImage(44, 2, images)).toBe("/character-88.webp");
    expect(characterImage(120, 2, images)).toBe("/character-256.webp");
    expect(characterImage(400, 2, images)).toBe("/character-512.webp");
  });
});

describe("nextIdleBeat", () => {
  it("glances within the visor's range on a low roll", () => {
    const rolls = [0, 0.1, 1, 0];
    const beat = nextIdleBeat(() => rolls.shift()!);
    expect(beat).toEqual({ kind: "glance", gaze: { x: 1, y: -0.6 }, after: 3500, holdMs: 1400 });
  });

  it("wears an idle mood on a high roll, even at the top of the range", () => {
    const rolls = [1, 0.9, 1];
    const beat = nextIdleBeat(() => rolls.shift()!);
    expect(beat.kind).toBe("mood");
    expect(beat.after).toBe(9500);
    if (beat.kind === "mood") expect(IDLE_MOODS).toContain(beat.face);
  });
});

describe("colorway", () => {
  it("falls back to the brand's colours for a colour it doesn't know", () => {
    expect(colorway("not-a-colour" as never)).toEqual(colorway("orange"));
    expect(colorway(undefined as never)).toEqual(colorway("orange"));
  });
});
