import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  assertModelId,
  batches,
  checkCatalogs,
  draftLocale,
  main,
  parseArguments,
  readKeyList,
  readRules,
  recordSourceHashes,
  modelInvocation,
  normalizeLocaleCode,
  parseModelCatalog,
  placeholders,
  sourceHash,
  staleTranslationKeys,
  translationPrompt,
  validateSourceCatalog,
  validateTranslationCatalog,
  validateTranslationHashes,
  writeTextAtomically,
} from "./generate-locale.mjs";

const temporaryDirectories = [];

function temporaryDirectory() {
  const directory = mkdtempSync(join(tmpdir(), "openmausbot-locale-test-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

describe("locale draft validation", () => {
  it("accepts every shipped catalog", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      expect(() => checkCatalogs()).not.toThrow();
    } finally {
      log.mockRestore();
    }
  });

  it("normalizes locale ids to stable lowercase filenames", () => {
    expect(normalizeLocaleCode("pt-BR")).toBe("pt-br");
    expect(normalizeLocaleCode("ZH-hant-TW")).toBe("zh-hant-tw");
    expect(() => normalizeLocaleCode("../fr")).toThrow(/unsupported locale code/i);
  });

  it("requires a non-empty flat English catalog", () => {
    expect(validateSourceCatalog({ hello: "Hello" })).toEqual([]);
    expect(validateSourceCatalog({ empty: "" })).toEqual([
      "empty: English value must be a non-empty string",
    ]);
    expect(validateSourceCatalog([])).toEqual(["English source must be a JSON object"]);
  });

  it("preserves the exact placeholder multiset while allowing reordered text", () => {
    const source = { hello: "Hello {name}; ask {name} about {count}" };
    expect(placeholders(source.hello)).toEqual(["count", "name", "name"]);
    expect(validateTranslationCatalog(source, {
      hello: "{count} Fragen für {name}; hallo {name}",
    })).toEqual([]);
    expect(validateTranslationCatalog(source, {
      hello: "Hallo {name}; {count}",
    })).toEqual([
      'hello: placeholders must stay ["count","name","name"] (received ["count","name"])',
    ]);
  });

  it("allows partial community packs but requires complete model drafts", () => {
    const source = { first: "One", second: "Two" };
    expect(validateTranslationCatalog(source, { first: "Uno" })).toEqual([]);
    expect(validateTranslationCatalog(source, { first: "Uno" }, { requireComplete: true })).toEqual([
      "second: translation is missing",
    ]);
  });

  it("rejects unknown, empty, and chatty model output", () => {
    const source = { first: "One" };
    expect(validateTranslationCatalog(source, { invented: "No", first: "" })).toEqual([
      "invented: key does not exist in English",
      "first: translation must be a non-empty string",
    ]);
    expect(parseModelCatalog('{"first":"Uno"}')).toEqual({ first: "Uno" });
    expect(() => parseModelCatalog('Here you go:\n{"first":"Uno"}')).toThrow(/exactly one JSON object/i);
  });

  it("treats a translation without a recorded hash as current and a changed English source as stale", () => {
    const source = { first: "One", second: "Two" };
    const translation = { first: "Uno" };
    const hashes = { first: sourceHash(source.first) };

    expect(validateTranslationHashes(source, translation, hashes)).toEqual([]);
    expect(staleTranslationKeys(source, translation, hashes)).toEqual(["second"]);

    const changedSource = { ...source, first: "One changed" };
    expect(validateTranslationHashes(changedSource, translation, hashes)).toEqual([
      "first: English source changed; refresh the translation or remove it for English fallback",
    ]);
    expect(staleTranslationKeys(changedSource, translation, hashes)).toEqual(["first", "second"]);
    expect(validateTranslationHashes(source, translation, {})).toEqual([]);
    expect(staleTranslationKeys(source, translation, {})).toEqual(["second"]);
  });

  it("ignores hashes of keys removed from English or from the translation", () => {
    const source = { first: "One" };
    const hashes = { first: sourceHash("One"), gone: sourceHash("Gone"), untranslated: sourceHash("Later") };
    expect(validateTranslationHashes(source, { first: "Uno" }, hashes)).toEqual([]);
  });

  it("builds an explicit no-tools restricted Claude invocation", () => {
    const claude = modelInvocation("darwin");
    expect(claude.command).toBe("claude");
    expect(claude.args).toContain("--safe-mode");
    expect(claude.args).toContain("--restricted");
    expect(claude.args).toContain("--tools");
    expect(claude.args.at(claude.args.indexOf("--tools") + 1)).toBe("");
    expect(claude.args).toContain("--no-session-persistence");

    const windows = modelInvocation("win32", "C:\\Windows\\System32\\cmd.exe");
    expect(windows.command).toBe("C:\\Windows\\System32\\cmd.exe");
    expect(windows.args.slice(0, 3)).toEqual(["/d", "/s", "/c"]);
    expect(windows.args[3]).toContain('--tools ""');
    expect(windows.args[3]).not.toContain("One");
  });

  it("lets structural validation report null catalogs without a hash crash", () => {
    const source = { first: "One" };
    expect(validateTranslationCatalog(source, null)).toEqual(["translation must be a JSON object"]);
    expect(validateTranslationHashes(source, null, {})).toEqual([]);
  });

  it("replaces files atomically on the Windows code path", () => {
    const directory = temporaryDirectory();
    const path = join(directory, "catalog.json");
    writeFileSync(path, "before");

    writeTextAtomically(path, "after", "win32");

    expect(readFileSync(path, "utf8")).toBe("after");
    expect(readdirSync(directory)).toEqual(["catalog.json"]);
  });

  it("never generates or accepts the English source catalog", () => {
    expect(() => main(["en", "English", "--force"])).toThrow(/English is the source catalog/i);
    expect(() => main(["en", "--accept"])).toThrow(/English is the source catalog/i);
  });

  it("asks for pt-BR terms in pt-br drafts and leaves other prompts as they were", () => {
    const portuguese = translationPrompt({ first: "One" }, "Brazilian Portuguese", "pt-br");
    expect(portuguese).toContain("Write AI as “IA”");
    expect(portuguese).toContain("skill as “habilidade”");
    expect(portuguese).not.toContain("and AI unchanged");

    expect(translationPrompt({ first: "One" }, "German", "de")).toContain(
      "Keep placeholders such as {name} exactly, including duplicates. Keep IntelliAI, IntelliAI Cloud, CLI, and AI unchanged.",
    );
  });
});

describe("every locale pack", () => {
  const source = { save: "Save", claude: "Claude", count: "{count} bots" };

  function check(catalogs) {
    const locales = temporaryDirectory();
    writeFileSync(join(locales, "en.json"), JSON.stringify(source));
    for (const [code, catalog] of Object.entries(catalogs)) writeFileSync(join(locales, `${code}.json`), JSON.stringify(catalog));
    writeFileSync(join(locales, "source-hashes.json"), JSON.stringify({ version: 1, locales: {} }));
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      checkCatalogs(locales);
    } finally {
      log.mockRestore();
    }
  }

  it("may skip keys and repeat English, whichever language it is", () => {
    expect(() => check({ "pt-br": { save: "Salvar" }, fr: { save: "Save", claude: "Claude" } })).not.toThrow();
  });

  it("still fails --check for a broken placeholder in any pack", () => {
    expect(() => check({ "pt-br": { count: "{n} bots" } })).toThrow(/pt-br\.json: count: placeholders must stay/);
    expect(() => check({ fr: { count: "{n} bots" } })).toThrow(/fr\.json: count: placeholders must stay/);
  });
});

describe("locale catalogs on disk", () => {
  function locales({ en, catalogs, hashes }) {
    const directory = temporaryDirectory();
    writeFileSync(join(directory, "en.json"), JSON.stringify(en));
    for (const [code, catalog] of Object.entries(catalogs)) {
      writeFileSync(join(directory, `${code}.json`), JSON.stringify(catalog));
    }
    writeFileSync(join(directory, "source-hashes.json"), `${JSON.stringify({ version: 1, locales: hashes }, null, 2)}\n`);
    return directory;
  }
  const quietly = (run) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      return run();
    } finally {
      log.mockRestore();
      error.mockRestore();
    }
  };
  const readHashes = (directory) => JSON.parse(readFileSync(join(directory, "source-hashes.json"), "utf8"));

  it("passes --check for a new key translated without a hash", () => {
    const directory = locales({
      en: { first: "One", added: "New {name}" },
      catalogs: { de: { first: "Eins", added: "Neu {name}" } },
      hashes: { de: { first: sourceHash("One") } },
    });
    expect(() => quietly(() => checkCatalogs(directory))).not.toThrow();
  });

  it("passes --check with hashes left behind by removed keys and languages", () => {
    const directory = locales({
      en: { first: "One" },
      catalogs: { de: { first: "Eins" } },
      hashes: { de: { first: sourceHash("One"), removed: sourceHash("Removed") }, fr: { first: sourceHash("One") } },
    });
    expect(() => quietly(() => checkCatalogs(directory))).not.toThrow();
  });

  it("fails --check when the English source changed since its recorded hash", () => {
    const directory = locales({
      en: { first: "One, reworded" },
      catalogs: { de: { first: "Eins" } },
      hashes: { de: { first: sourceHash("One") } },
    });
    expect(() => quietly(() => checkCatalogs(directory))).toThrow(
      "de.json: first: English source changed; refresh the translation or remove it for English fallback",
    );
  });

  it("--record-hashes fills only missing hashes, keeps stale ones and drops removed keys", () => {
    const staleHash = sourceHash("One");
    const directory = locales({
      en: { first: "One, reworded", second: "Two", added: "New", untranslated: "Later" },
      catalogs: { de: { first: "Eins", second: "Zwei", added: "Neu" }, ja: { second: "二" } },
      hashes: {
        fr: { second: sourceHash("Two") },
        de: { removed: sourceHash("Removed"), first: staleHash, untranslated: sourceHash("Later"), second: sourceHash("Two") },
      },
    });

    quietly(() => recordSourceHashes(directory));

    expect(readHashes(directory)).toEqual({
      version: 1,
      locales: {
        de: { first: staleHash, second: sourceHash("Two"), added: sourceHash("New") },
        ja: { second: sourceHash("Two") },
      },
    });
    expect(Object.keys(readHashes(directory).locales.de)).toEqual(["first", "second", "added"]);
    expect(readFileSync(join(directory, "source-hashes.json"), "utf8")).toBe(
      `${JSON.stringify(readHashes(directory), null, 2)}\n`,
    );
    expect(() => quietly(() => checkCatalogs(directory))).toThrow("de.json: first: English source changed");

    const recorded = readFileSync(join(directory, "source-hashes.json"), "utf8");
    quietly(() => recordSourceHashes(directory));
    expect(readFileSync(join(directory, "source-hashes.json"), "utf8")).toBe(recorded);
  });

  it("--record-hashes refuses to record an invalid catalog", () => {
    const directory = locales({
      en: { first: "Hello {name}" },
      catalogs: { de: { first: "Hallo" } },
      hashes: {},
    });
    expect(() => quietly(() => recordSourceHashes(directory))).toThrow(/placeholders must stay/);
    expect(readHashes(directory)).toEqual({ version: 1, locales: {} });
  });
});

describe("drafting options", () => {
  const english = {
    "a.one": "One {count}",
    "a.two": "Two",
    "b.one": "Three {name}",
    "b.two": "Four",
    "c.one": "Five",
  };

  function draftDirectory({ catalogs = {}, hashes = {} } = {}) {
    const directory = temporaryDirectory();
    writeFileSync(join(directory, "en.json"), JSON.stringify(english));
    for (const [code, catalog] of Object.entries(catalogs)) writeFileSync(join(directory, `${code}.json`), JSON.stringify(catalog));
    writeFileSync(join(directory, "source-hashes.json"), JSON.stringify({ version: 1, locales: hashes }));
    return directory;
  }
  const readPack = (directory, code) => JSON.parse(readFileSync(join(directory, `${code}.json`), "utf8"));
  /** The catalog a prompt asks for: the last pretty-printed JSON object in it. */
  const requestedIn = (prompt) => JSON.parse(prompt.slice(prompt.lastIndexOf("\n{\n") + 1));
  /** A fake Claude: answers every requested key with "T:" + its English, and records each call. */
  function fakeModel({ failOn = () => false } = {}) {
    const calls = [];
    const run = (prompt, options) => {
      const requested = requestedIn(prompt);
      calls.push({ prompt, options, keys: Object.keys(requested) });
      if (failOn(calls.length)) throw new Error(`model call ${calls.length} timed out`);
      return JSON.stringify(Object.fromEntries(Object.entries(requested).map(([key, value]) => [key, `T:${value}`])));
    };
    return { run, calls };
  }
  const silent = () => undefined;

  it("parses value options in both spellings and keeps the old forms working", () => {
    expect(parseArguments(["ar", "Arabic", "--batch", "250", "--keys=core.txt", "--rules", "r.md", "--reference=fr", "--model", "claude-opus-5-5", "--locales-dir", "d"])).toMatchObject({
      positional: ["ar", "Arabic"], batch: 250, keysFile: "core.txt", rulesFile: "r.md", reference: "fr", model: "claude-opus-5-5", localesDir: "d",
    });
    expect(parseArguments(["it", "Italian", "--force"])).toMatchObject({ positional: ["it", "Italian"], force: true });
    expect(parseArguments(["pt-br", "--accept"])).toMatchObject({ positional: ["pt-br"], accept: true });
    expect(parseArguments(["--check"])).toMatchObject({ check: true });
    expect(parseArguments(["--check", "--locales-dir", "drafts"])).toMatchObject({ check: true, localesDir: "drafts" });
    expect(parseArguments(["--record-hashes"])).toMatchObject({ recordHashes: true });
  });

  it("rejects bad option use with a reason", () => {
    expect(() => parseArguments(["ar", "--batch"])).toThrow(/--batch needs a value/);
    expect(() => parseArguments(["ar", "--batch", "--force"])).toThrow(/--batch needs a value/);
    for (const bad of ["0", "-3", "2.5", "many", "5001"]) expect(() => parseArguments(["ar", `--batch=${bad}`])).toThrow(/--batch must be a whole number/);
    expect(() => parseArguments(["ar", "--frobnicate"])).toThrow(/unknown option: --frobnicate/);
    expect(() => parseArguments(["ar", "--keys", "a", "--keys", "b"])).toThrow(/given twice/);
    expect(() => parseArguments(["ar", "--accept", "--batch", "5"])).toThrow(/--accept takes only a locale/);
    expect(() => parseArguments(["--check", "--model", "x"])).toThrow(/take no locale and no drafting options/);
    expect(() => parseArguments(["--check", "ar"])).toThrow(/take no locale/);
    expect(() => parseArguments(["--record-hashes", "--locales-dir", "d"])).toThrow(/runs only on src\/locales/);
    expect(() => parseArguments([])).toThrow(/expected <locale>/);
  });

  it("allows only plain model ids, because the id reaches cmd.exe on Windows", () => {
    expect(assertModelId("claude-opus-5-5")).toBe("claude-opus-5-5");
    expect(assertModelId("claude-sonnet-5-5[1m]")).toBe("claude-sonnet-5-5[1m]");
    for (const bad of ["opus & calc", "a\"b", "x|y", "%PATH%", "", "-rf", "a b"]) {
      expect(() => parseArguments(["ar", "--model", bad])).toThrow(/needs a value|unsupported model id/);
    }
    const unix = modelInvocation("linux", undefined, "claude-opus-5-5");
    expect(unix.args.slice(-2)).toEqual(["--model", "claude-opus-5-5"]);
    const windows = modelInvocation("win32", "cmd.exe", "claude-opus-5-5");
    expect(windows.args[3]).toMatch(/ --model claude-opus-5-5$/);
    expect(modelInvocation("win32", "cmd.exe").args[3]).not.toContain("--model");
    expect(() => modelInvocation("win32", "cmd.exe", "x & del")).toThrow(/unsupported model id/);
  });

  it("reads a key list with comments, blank lines, CRLF and repeats, and refuses unknown keys", () => {
    expect(readKeyList("﻿# header\r\n\r\n# == group\r\nb.one\r\n a.two \r\nb.one\r\n", english)).toEqual(["b.one", "a.two"]);
    expect(() => readKeyList("a.one\nmissing.key\n", english)).toThrow(/1 keys that are not in en\.json: missing\.key/);
    expect(() => readKeyList("# only comments\n", english)).toThrow(/lists no keys/);
  });

  it("reads rules files and refuses empty or oversized ones", () => {
    expect(readRules("﻿  Use بوت for bot.  \n")).toBe("Use بوت for bot.");
    expect(() => readRules(" \n ")).toThrow(/empty/);
    expect(() => readRules("x".repeat(70 * 1024))).toThrow(/larger than 64 KB/);
  });

  it("splits keys into batches of the asked size, or one batch without --batch", () => {
    expect(batches(["a", "b", "c", "d", "e"], 2)).toEqual([["a", "b"], ["c", "d"], ["e"]]);
    expect(batches(["a", "b"])).toEqual([["a", "b"]]);
  });

  it("makes one model call per batch and saves after each", () => {
    const directory = draftDirectory();
    const model = fakeModel();
    const result = draftLocale({ code: "ar", directory, batch: 2, run: model.run, log: silent });
    expect(model.calls.map((call) => call.keys)).toEqual([["a.one", "a.two"], ["b.one", "b.two"], ["c.one"]]);
    expect(result).toEqual({ drafted: 5, batches: 3 });
    expect(readPack(directory, "ar")).toEqual(Object.fromEntries(Object.entries(english).map(([key, value]) => [key, `T:${value}`])));
    expect(() => checkCatalogs(directory)).not.toThrow();
  });

  it("keeps the batches that worked when one fails, and a rerun drafts only what is missing", () => {
    const directory = draftDirectory();
    const first = fakeModel({ failOn: (call) => call === 2 });
    expect(() => draftLocale({ code: "ar", directory, batch: 2, run: first.run, log: silent })).toThrow(
      /1 of 3 batches failed \(2 strings\); 3 strings from the other batches are saved[\s\S]*Rerun the same command[\s\S]*model call 2 timed out/,
    );
    expect(Object.keys(readPack(directory, "ar"))).toEqual(["a.one", "a.two", "c.one"]);

    const second = fakeModel();
    draftLocale({ code: "ar", directory, batch: 2, run: second.run, log: silent });
    expect(second.calls.map((call) => call.keys)).toEqual([["b.one", "b.two"]]);
    expect(Object.keys(readPack(directory, "ar"))).toEqual(Object.keys(english));
  });

  it("writes the failed keys to a file so a --force run can retry only them", () => {
    const directory = draftDirectory({ catalogs: { ar: { "a.one": "old {count}" } } });
    const model = fakeModel({ failOn: (call) => call === 1 });
    let message = "";
    try {
      draftLocale({ code: "ar", directory, batch: 2, force: true, run: model.run, log: silent });
    } catch (error) {
      message = error.message;
    }
    const listFile = /listed in (.+\.txt)\./.exec(message)?.[1];
    expect(message).toContain(`Rerun with --force --keys ${listFile}`);
    expect(readFileSync(listFile, "utf8")).toBe("a.one\na.two\n");
    rmSync(listFile, { force: true });
    expect(readPack(directory, "ar")["a.one"]).toBe("old {count}");
  });

  it("stops calling the model after three failures in a row and lists the rest as not attempted", () => {
    const directory = draftDirectory();
    const model = fakeModel({ failOn: () => true });
    expect(() => draftLocale({ code: "ar", directory, batch: 1, run: model.run, log: silent })).toThrow(/5 of 5 batches failed \(5 strings\); 0 strings/);
    expect(model.calls).toHaveLength(3);
  });

  it("refuses a batch whose reply breaks a placeholder, and saves nothing from it", () => {
    const directory = draftDirectory();
    const run = (prompt) => JSON.stringify(Object.fromEntries(Object.keys(requestedIn(prompt)).map((key) => [key, "no placeholder"])));
    expect(() => draftLocale({ code: "ar", directory, batch: 5, run, log: silent })).toThrow(/invalid model output/);
    expect(existsSync(join(directory, "ar.json"))).toBe(false);
  });

  it("--keys limits the draft to the listed keys", () => {
    const directory = draftDirectory();
    const model = fakeModel();
    draftLocale({ code: "aeb", directory, keys: ["b.one", "a.one"], run: model.run, log: silent });
    expect(model.calls).toHaveLength(1);
    expect(model.calls[0].keys).toEqual(["a.one", "b.one"]);
    expect(Object.keys(readPack(directory, "aeb"))).toEqual(["a.one", "b.one"]);
    expect(() => draftLocale({ code: "aeb", directory, keys: ["a.one"], run: model.run, log: silent })).toThrow(/already current for the listed keys/);
  });

  it("puts the rules before the catalog and the reference only for the keys asked", () => {
    const directory = draftDirectory({ catalogs: { ar: { "a.one": "واحد {count}", "c.one": "خمسة" } } });
    const model = fakeModel();
    main(["aeb", "Tunisian Arabic", "--locales-dir", directory, "--keys", writeList(directory, "a.one\na.two\n"), "--rules", writeList(directory, "Say بوت for bot.\n"), "--reference", "ar", "--model", "claude-opus-5-5"], { run: model.run, log: silent });
    const [{ prompt, options }] = model.calls;
    expect(options).toEqual({ model: "claude-opus-5-5" });
    expect(prompt.indexOf("<rules>\nSay بوت for bot.\n</rules>")).toBeGreaterThan(0);
    expect(prompt.indexOf("</rules>")).toBeLessThan(prompt.indexOf("Catalog to translate:"));
    expect(prompt).toContain('"a.one": "واحد {count}"');
    expect(prompt).not.toContain("خمسة");
    expect(prompt).toContain("Write the reply in Tunisian Arabic, not in ar.");
    expect(requestedIn(prompt)).toEqual({ "a.one": "One {count}", "a.two": "Two" });
  });

  it("leaves the prompt as it was when no new option is used", () => {
    const prompt = translationPrompt({ first: "One" }, "German", "de");
    expect(prompt).not.toContain("Catalog to translate:");
    expect(prompt.endsWith(`\n\n${JSON.stringify({ first: "One" }, null, 2)}`)).toBe(true);
  });

  it("refuses a reference that is English, the same pack, missing or invalid", () => {
    const directory = draftDirectory({ catalogs: { fr: { "a.one": "Un" } } });
    const run = fakeModel().run;
    const draft = (reference) => () => main(["aeb", "--locales-dir", directory, "--reference", reference], { run, log: silent });
    expect(draft("en")).toThrow(/English is already in every prompt/);
    expect(draft("aeb")).toThrow(/another pack/);
    expect(draft("ar")).toThrow(/ar\.json does not exist/);
    expect(draft("fr")).toThrow(/refusing invalid catalog[\s\S]*placeholders must stay/);
  });

  it("--locales-dir drafts, checks and accepts outside src/locales", () => {
    const directory = draftDirectory();
    main(["ar", "--locales-dir", directory, "--batch", "3"], { run: fakeModel().run, log: silent });
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      main(["--check", "--locales-dir", directory]);
      main(["ar", "--accept", "--locales-dir", directory]);
    } finally {
      log.mockRestore();
      error.mockRestore();
    }
    const hashes = JSON.parse(readFileSync(join(directory, "source-hashes.json"), "utf8")).locales.ar;
    expect(Object.keys(hashes)).toEqual(Object.keys(english));
  });

  function writeList(directory, text) {
    const path = join(directory, `list-${Math.random().toString(36).slice(2)}.txt`);
    writeFileSync(path, text);
    return path;
  }
});

describe("--record-hashes in a git checkout", () => {
  const catalog = (value) => `${JSON.stringify(value, null, 2)}\n`;
  function repository() {
    const directory = temporaryDirectory();
    const git = (...args) => execFileSync("git", args, { cwd: directory, encoding: "utf8" }).trim();
    git("init", "--quiet");
    git("config", "user.name", "Locale fixture");
    git("config", "user.email", "locale@example.invalid");
    git("config", "commit.gpgsign", "false");
    const commit = (files, message) => {
      for (const [name, value] of Object.entries(files)) writeFileSync(join(directory, name), catalog(value));
      git("add", "--all");
      git("commit", "--quiet", "-m", message);
    };
    return { directory, git, commit };
  }
  const record = (directory) => {
    const lines = [];
    const error = vi.spyOn(console, "error").mockImplementation((line) => lines.push(line));
    try {
      recordSourceHashes(directory);
    } finally {
      error.mockRestore();
    }
    return lines;
  };
  const check = (directory) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      checkCatalogs(directory);
      return "";
    } catch (error) {
      return error.message;
    } finally {
      log.mockRestore();
    }
  };
  const hashesOf = (directory, code) =>
    JSON.parse(readFileSync(join(directory, "source-hashes.json"), "utf8")).locales[code];

  it("hashes the English a translation was written against, so English changed since then is stale", () => {
    const { directory, commit } = repository();
    commit({
      "en.json": { kept: "Kept", reworded: "Old wording" },
      "de.json": { kept: "Behalten", reworded: "Alter Wortlaut" },
      "source-hashes.json": { version: 1, locales: {} },
    }, "translate both keys");
    commit({ "en.json": { kept: "Kept", reworded: "New wording" } }, "reword the English only");

    const lines = record(directory);

    expect(hashesOf(directory, "de")).toEqual({ kept: sourceHash("Kept"), reworded: sourceHash("Old wording") });
    expect(lines).toContain("de.json: reworded: translated before its English changed; refresh it (pnpm i18n:check fails until then)");
    expect(check(directory)).toBe(
      "de.json: reworded: English source changed; refresh the translation or remove it for English fallback",
    );
  });

  it("follows a value past a commit that only added a comma after it", () => {
    const { directory, commit } = repository();
    commit({
      "en.json": { reworded: "Old wording" },
      "de.json": { reworded: "Alter Wortlaut" },
      "source-hashes.json": { version: 1, locales: {} },
    }, "translate");
    commit({ "en.json": { reworded: "New wording" } }, "reword the English only");
    commit({
      "en.json": { reworded: "New wording", added: "Added" },
      "de.json": { reworded: "Alter Wortlaut", added: "Hinzugefügt" },
    }, "append a key after it");

    record(directory);

    expect(hashesOf(directory, "de")).toEqual({ reworded: sourceHash("Old wording"), added: sourceHash("Added") });
    expect(check(directory)).toContain("de.json: reworded: English source changed");
    expect(check(directory)).not.toContain("added");
  });

  it("falls back to today's English, and says so, when the clone is shallow", () => {
    const { directory: origin, commit } = repository();
    commit({
      "en.json": { reworded: "Old wording" },
      "de.json": { reworded: "Alter Wortlaut" },
      "source-hashes.json": { version: 1, locales: {} },
    }, "translate");
    commit({ "en.json": { reworded: "New wording" } }, "reword the English only");
    const directory = join(temporaryDirectory(), "clone");
    execFileSync("git", ["clone", "--quiet", "--depth", "1", pathToFileURL(origin).href, directory]);

    const lines = record(directory);

    expect(hashesOf(directory, "de")).toEqual({ reworded: sourceHash("New wording") });
    expect(lines).toContain("de.json: hashed today's English for 1 translations because the clone's history is shallow");
  });
});
