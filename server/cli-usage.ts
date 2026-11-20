import { HEADLESS_VERBS } from "./headless/args.ts";

export { HEADLESS_VERBS as HEADLESS_VERB_NAMES };

/** Where a command line goes: the OpenMausBot account (`account login|logout|status`, and `login --email` or `--relay`
 * as before) and the other classic commands to cli.ts, the headless verbs to headless/main.ts. */
export function routeCli(argv: readonly string[]): { headless: boolean; argv: string[] } {
  if (argv[0] === "account") return { headless: false, argv: ["login", "logout", "status"].includes(argv[1] ?? "") ? argv.slice(1) : ["--help"] };
  if (argv[0] === "login" && argv.some((arg) => /^--(?:email|relay)(?:=|$)/.test(arg))) return { headless: false, argv: [...argv] };
  return { headless: HEADLESS_VERBS.has((argv[0] === "help" ? argv[1] : argv[0]) ?? ""), argv: [...argv] };
}

export const HEADLESS_USAGE = `Drive a running workspace (scripts, CI, other agents):
  intelliai login [SERVER]            sign this terminal in once: IntelliAI shows a card to allow it (logout, whoami, use NAME, servers)
  intelliai status                    every bot at a glance: working, waiting on you, paused, failed or idle, and its computer
  intelliai bots delete|pause|resume|stop (BOT… | --team T | --all)   act on bots; delete asks first (--yes, --dry-run)
  intelliai stop (BOT… | --team T | --all)   stop their work now, without pausing
  intelliai threads list|clear|delete BOT    a bot's conversations
  intelliai computers list|start|sleep       the bots' cloud computers
  intelliai doctor                    check the server answers and an engine is ready
  intelliai doctor --host             check this Linux machine can run a server (exit 7 if not)
  intelliai doctor --data [--fix]     check (and safely repair) this computer's data folder (exit 8 if a problem is left)
  intelliai bots | channels | models  your bots, your rooms, the engines and their models
  intelliai run BOT "do this"         give a bot one job and wait until it and every teammate it asked are done
  intelliai send BOT "text"           send one message and return at once
  intelliai wait BOT                  wait on work already running
  intelliai messages BOT              the latest messages of a conversation
  intelliai interrupt BOT [--tree]    press Stop (--tree: and every teammate on its job)
  intelliai export BOT --out DIR      write a job's transcripts, files and screens to DIR
  intelliai events [--job THREAD]     the server's live events as JSON lines
  intelliai team apply FILE           make the workspace match a team file (team export writes one)
  intelliai engine set claude --key-env ANTHROPIC_API_KEY   give it an engine without a screen
  intelliai connect URL --code CODE --out FILE              get a token for a workspace elsewhere
  intelliai token create NAME --out FILE [--expires 90d]    a token for CI that ends on its date (token list, token revoke ID)
  intelliai new-bot | new-channel | set-model | edit | mcp

  Server: --url URL (or OPENMAUSBOT_URL), --port N (or OMB_PORT), else the one you signed in to, else this computer's.
  Token: your intelliai login, or OPENMAUSBOT_TOKEN or --token-file FILE for scripts. --json prints one JSON document;
  progress goes to stderr (--quiet drops it). Exit: 0 done, 1 failed, 2 usage, 4 needs login, 5 not allowed,
  6 busy, 7 not found. intelliai help VERB for the details.`;

/** The usage text, its commands written the way this CLI was started (`npx openmausbot …`, or `intelliai …`). */
export function usage(prefix = "intelliai"): string {
  return USAGE.split("\n").map((line) => line.replace(/^(\s+)intelliai(?= )/, `$1${prefix}`)).join("\n");
}

export const USAGE = `intelliai — your team of AI bots, ready in a few steps

  intelliai                         set up once, then open your workspace
  intelliai setup [--data-dir DIR]
  intelliai start [the same options as serve]
  intelliai serve [--port 8799] [--data-dir DIR] [--label NAME]
                    [--public-url https://host | --domain HOST | --tunnel | --tailscale] [--lan] [--relay]
  intelliai pair  [--label NAME] [--phone [ios|android]] [--ttl 24h] [--public-url https://host]
  intelliai devices [revoke ID]
  intelliai --version
  intelliai account login [--email you@example.com] [--relay] | logout | status
  intelliai access list | add EMAIL [--chat-only] | remove EMAIL
  intelliai service install [the same way-in options as serve] [--port N] [--data-dir DIR] | uninstall
                    [--sentinel]   (the health scan below, every two minutes, instead of the server)
  intelliai sentinel [--data-dir DIR] [--out DIR] [--once] [--json]   (read-only health scan; see --help)
  intelliai config backups | restore NAME    (dated copies of the settings file; see --help)
  intelliai browser install [--with-deps] | status
  intelliai fleet init --domain HOST [--operator USER] | create NAME --admin EMAIL [--member EMAIL] [--brand FILE]
                    [--anthropic-key-file FILE] [--cap USD] [--license-key KEY] [--memory 1G]
                  | list | users NAME add|remove EMAIL [--chat-only] | suspend NAME | resume NAME
                  | delete NAME --yes [--keep-data] | upgrade   (all take --dry-run)
                  | agent [--socket PATH] [--group USER]   (root; installed by init --operator)

setup   choose AI access and optional phone access; keep existing bots and chats
start   same as intelliai: use your saved settings and open the workspace
serve   starts the server without prompts; in a terminal it prints a pairing
        code, the link to paste into the desktop app (＋ → Connect to a
        server) and a QR for a phone
pair    a new pairing code for the running server, with its link and QR
        (--phone: chat and approvals only; --ttl keeps it open up to 24h,
        still single use)
devices lists paired devices; "devices revoke ID" signs one out
account login signs this machine in to an IntelliAI account (an emailed
        code) and reserves its public address for --tunnel; with --relay it
        reserves none, for serve --relay. account logout releases that
        address and signs out. account status: the running server, the
        address others reach it at, and whether that address answers as it
access  who may sign in with an emailed code at /pair: an address or
        @domain; --chat-only gives chat and approvals without settings.
        Takes effect at once, no restart.
service keep the server running across reboots: writes a systemd unit
        (Linux) or a launchd agent (macOS) for the same serve options and
        prints the commands that install it. Run from npx, it first
        installs a copy of this version next to your data for the service.
browser install: the bots' browser engine (agent-browser, pinned) into the
        data dir, and Chrome for Testing into the user's browser cache.
        --with-deps also installs
        the Linux libraries Chrome needs (run as root once). Then run
        browser install as the user running serve, from that user's home.
        status: what the current user and data directory have.
fleet   many client workspaces on one Linux server, each its own account,
        service, data folder, brand, sign-in list and keys at NAME.HOST
        behind the system Caddy. Plans are printed unless run as root;
        --dry-run always prints. Install the package permanently first.
        init --operator USER also installs the fleet agent, a root service
        on a Unix socket only USER may open, so the workspace running as
        USER manages the others from Settings → Installations.

Ways in (pick one; --lan can join any):
--public-url you already have HTTPS in front (cloudflared, Caddy, nginx):
             the link uses that address, after checking it reaches this
             server. http:// is accepted only for a private network address.
--lan        this network only, plain http: listens on this machine's
             private addresses and answers nobody on the open internet
--tailscale  serve over your tailnet: Tailscale terminates HTTPS and the
             link uses this machine's MagicDNS name (needs Tailscale signed in
             and HTTPS certificates enabled for the tailnet); the share ends
             when serve stops
--tunnel     serve at a public https://c-… address through a
             Cloudflare tunnel: no domain, no proxy, no open port. Run
             \`intelliai account login\` once on this machine first.
--domain     serve at https://HOST on your own domain: a pinned Caddy is
             downloaded once and run alongside the server, and gets the
             certificate itself. Point the domain's DNS at this machine and
             open ports 80 and 443.

--relay      phones only, and it can join any of the above except --tunnel:
             the IntelliAI phone app pairs by QR through IntelliAI Relay,
             end-to-end encrypted, with no address, open port or VPN. Run
             \`intelliai account login --relay\` once on this machine first. Not on a
             machine with a tunnel address: the relay stays off there.

--no-open   do not open a browser window
--no-pair   do not print a pairing code
--local     start locally this time, ignoring saved remote-access settings

${HEADLESS_USAGE}

Install once with \`npm install -g openmausbot\`, then type \`intelliai\` (\`openmausbot\` works too).
Or run without a global install: \`npx openmausbot\`. Node 24+ is required.
`;
