<div align="center">

**English** · [العربية](README.ar.md)

# IntelliAI Agents

**A free, open-source Windows app to run a team of AI agents on your own PC, in Arabic, French, English and Tunisian Derja.**

![IntelliAI Agents](docs/screenshots/hero.png)

</div>

---

Each agent has its own role and its own chat. Give it a task in plain words, and it asks before doing anything that matters. You bring your own AI account (Claude or ChatGPT), and your data stays on your PC.

**What you can hand off:**
1. **Research:** "Find five suppliers of X in Tunisia and summarise their offers in a table."
2. **Emails and follow-ups:** "Draft polite replies to these three client emails. I'll check them before sending."
3. **Weekly reports, on a schedule:** "Every Monday at 9, turn my notes into a short status report."

**Languages:** English · العربية · Français · تونسي / Tounsi (Derja is in beta, so tell us what sounds wrong).

**Made by Wael Boussaa.**
<!-- TODO(launch): add "Follow what I build next: LinkedIn · TikTok · Instagram · YouTube" with Wael's links. -->

If IntelliAI helps you, a ⭐ on GitHub helps others find it.

## What it does

- **A team, not one chatbot.** Every chat in the sidebar is its own AI agent, with its own personality, its own model and its own conversation history. Talk to them like contacts.
- **Agents ask before they act.** Before an agent runs a command or changes a file, it shows you a card: **Allow** or **Deny**. You decide.
- **Works on your computer.** The agents run on your machine, using the AI tool you already have (Claude Code or Codex).

## Download

**[Download the latest version for Windows](https://github.com/waelboussaa/IntelliAI/releases/latest)**: get `IntelliAI-<version>-setup.exe` from the release page.

### "Windows protected your PC"
The installer is not code-signed yet, so Windows SmartScreen may show "Windows protected your PC" and "Unknown publisher". This warning appears for apps without a paid signing certificate; it does not mean a virus was found.
To continue: click **More info**, then **Run anyway**.

**Smart App Control (Windows 11):** if it's turned on, it blocks unsigned apps completely, with no "Run anyway" option. In that case, wait for the signed version, which is coming soon, and watch the [releases page](https://github.com/waelboussaa/IntelliAI/releases). Please don't turn security features off to install IntelliAI.

### Check your download (recommended)
Each release page has a `SHA256SUMS.txt` file. To check that your file is the one we published, open PowerShell in your Downloads folder and run:

```powershell
Get-FileHash IntelliAI-<version>-setup.exe -Algorithm SHA256
```

Compare the long code it prints with the line for the same file in `SHA256SUMS.txt`. If they match, the file is intact. If they don't, delete the file and don't run it.

### Linux (beta)
A Linux build (64-bit) is in beta: on the [releases page](https://github.com/waelboussaa/IntelliAI/releases), get the `.deb` (Ubuntu, Debian) or the `.AppImage`. To install the `.deb`, open a terminal in your Downloads folder and run `sudo apt install ./<file>.deb`. Please report anything that doesn't work by opening an issue. macOS isn't supported.

## What you need

- **Windows 10 or 11, 64-bit** (or 64-bit Linux, in beta).
- **An AI tool on your computer:** [Claude Code](https://claude.com/claude-code) or [Codex](https://github.com/openai/codex), installed and signed in, with a Claude or ChatGPT plan (or an API key) for that tool.
  IntelliAI is free. The AI itself runs on your own account, so any cost for it depends on your plan with that provider.

## Quick start

1. **Install your AI tool:** install and sign in to [Claude Code](https://claude.com/claude-code) or [Codex](https://github.com/openai/codex). IntelliAI uses the one already on your computer.
2. **Install IntelliAI:** run the installer (see the SmartScreen note above).
3. **Pick your language:** English, العربية, تونسي, Tounsi or Français.
4. **Connect:** IntelliAI detects your AI tool. If it doesn't, it asks you to connect it.
5. **Create your first bot:** give it a name and a role, then send it a message.

## Privacy

- IntelliAI runs locally on your computer.
- There is no IntelliAI account to create, and nothing is sent to us.
- No analytics.
- Your messages go only to the AI provider you connect (Anthropic or OpenAI), under their terms.

## Languages

| Language | In the app |
|---|---|
| English | English |
| Arabic | العربية |
| Tunisian Derja (Arabic script) | تونسي |
| Tunisian Derja (Latin letters) | Tounsi |
| French | Français |

Arabic and Derja use a right-to-left layout. **Translations are welcome:** if a word sounds wrong in your language, open an issue or a pull request.

## Contributing

Bug reports, translations and code are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open a pull request. Report security problems privately, as described in [SECURITY.md](SECURITY.md).

## Disclaimer

- IntelliAI is provided "as is", without warranty of any kind, under the Apache License 2.0 (see [LICENSE](LICENSE), sections 7 and 8).
- Bots act on your computer with the access you give them. Review what you allow, and keep approvals on for anything that matters.
- On Windows, "Full access" has no list of blocked commands: the extra safety layer that blocks some commands doesn't run on Windows yet. Use Full access only for bots you trust, on folders you're ready to let them change.
- You're responsible for the AI provider account you connect, and for its costs.

---

<sub>Licensed under Apache 2.0 — see [LICENSE](LICENSE) and [NOTICE](NOTICE).</sub>
