import { describe, expect, it } from "vitest";

import { hasSetupChoices, initialGreeting, initialGreetingMessage, setupRequestLine } from "./initial-greeting.ts";

describe("the line after Set me up", () => {
  it("is written in the app's language, by region, with English for any other", () => {
    expect(setupRequestLine("en")).toBe(
      "Great. Tell me what you'd like help with, in your own words, and I'll set myself up for it. For example: \"sort my inbox every morning\" or \"research our competitors every week\".",
    );
    expect(setupRequestLine("es-MX")).toMatch(/^Genial\. Cuéntame/);
    expect(setupRequestLine("pt-BR")).toMatch(/^Ótimo\. Me conte/);
    expect(setupRequestLine("de")).toBe(setupRequestLine("en"));
    expect(setupRequestLine(undefined)).toBe(setupRequestLine("en"));
  });

  it("leaves the greeting itself as it was", () => {
    expect(initialGreeting("Ava", "en")).toBe("Hi, I'm Ava. What would you like me to do?");
  });
});

describe("a new bot's greeting", () => {
  it("names the person by their first name, in the app's language", () => {
    expect(initialGreeting("Scout", "en", "Milind Soni")).toBe("Hi Milind, I'm Scout. What would you like me to do?");
    expect(initialGreeting("Scout", "es-MX", "  Ana  María ")).toBe("Hola Ana, soy Scout. ¿Qué te gustaría que hiciera?");
    expect(initialGreeting("Scout", "pt-BR", "João")).toBe("Oi João, eu sou Scout. O que você gostaria que eu fizesse?");
    expect(initialGreeting("Scout", "zh-TW", "王小明")).toBe("嗨 王小明，我是 Scout。你想要我幫你做什麼？");
    expect(initialGreeting("Scout", "zh-Hant")).toBe("嗨，我是 Scout。你想要我幫你做什麼？");
  });

  it("names no one when the person has not given a name", () => {
    for (const person of [undefined, "", "   "]) {
      expect(initialGreeting("Scout", "en", person)).toBe("Hi, I'm Scout. What would you like me to do?");
    }
  });
});

describe("a new bot in French, Arabic and Tunisian Derja", () => {
  it("greets, offers setup and asks for the job in the person's own language", () => {
    const cases = [
      { language: "fr", hello: "Bonjour Ada, je suis Scout.", choice: "Surveiller des choses pour moi", ask: /^Parfait\./u },
      { language: "ar", hello: "مرحبا Ada، أنا Scout.", choice: "متابعة الأمور نيابة عني", ask: /^رائع\./u },
      { language: "aeb", hello: "عسلامة Ada، أنا Scout.", choice: "يتبّعلي الحاجات", ask: /^باهي\./u },
      { language: "aeb-Latn", hello: "3aslema Ada, ena Scout.", choice: "Yetba33li el 7ajet", ask: /^Behi\./u },
    ];
    for (const { language, hello, choice, ask } of cases) {
      const message = initialGreetingMessage("Scout", language, true, "Ada");
      expect(message.text, language).toContain(hello);
      expect(message.text, language).not.toMatch(/What would you like/u);
      expect(message.setupChoices, language).toHaveLength(5);
      expect(message.setupChoices?.[1], language).toBe(choice);
      expect(hasSetupChoices(language), language).toBe(true);
      expect(setupRequestLine(language), language).toMatch(ask);
    }
  });

  it("reads Arabic for a Derja tag without its own words, and Derja for a Tunisian system language", () => {
    expect(initialGreeting("Scout", "ar-TN")).toBe(initialGreeting("Scout", "aeb"));
    expect(initialGreeting("Scout", "aeb-Arab")).toBe(initialGreeting("Scout", "aeb"));
    expect(initialGreeting("Scout", "aeb-latn")).toMatch(/^3aslema/u);
  });

  it("keeps French typography: a non-breaking space before ? and inside « »", () => {
    expect(initialGreeting("Scout", "fr")).toMatch(/fasse \?$/u);
    expect(setupRequestLine("fr")).toContain("« trier");
  });
});
