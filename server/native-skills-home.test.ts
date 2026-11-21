import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";

import { nativeSkills } from "./native-skills.ts";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

const skill = (folder: string, name: string) => {
  mkdirSync(join(folder, name), { recursive: true });
  writeFileSync(join(folder, name, "SKILL.md"), `---\nname: ${name}\ndescription: ${name}\n---\nDo it.\n`);
};

it("a sealed run, its HOME elsewhere and its folders inside the account's profile, never lists the person's own skills", () => {
  const root = mkdtempSync(join(tmpdir(), "omb-native-home-"));
  roots.push(root);
  const account = join(root, "Users", "ash");
  skill(join(account, ".claude", "skills"), "persons-own");
  const sealedHome = join(root, "sealed-home");
  const cwd = join(account, "AppData", "Local", "Temp", "run", "task-workspaces", "bot", "thread");
  mkdirSync(cwd, { recursive: true });
  skill(join(cwd, ".claude", "skills"), "projects-own");
  const names = nativeSkills({ driverKind: "claudeAgent" }, { claudeUserSkills: false, cwd, home: sealedHome, accountHome: account }).map((found) => found.name);
  expect(names).toContain("projects-own");
  expect(names).not.toContain("persons-own");
});
