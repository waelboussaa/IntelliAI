# IntelliAI fork notes

IntelliAI is built on [OpenMausBot](https://github.com/milind-soni/OpenMausBot) (Apache 2.0).
This branch (`intelliai`) changes only the brand layer, so upstream updates merge with few conflicts.

## What changed

| Area | Files |
| --- | --- |
| Product name | `src/lib/brand.ts`, `server/brand.ts` (`PRODUCT_NAME`), `packages/phone-protocol/src/default-bot.ts` (`DEFAULT_BOT_NAME`), a few fallbacks in `src/components` and `server` |
| UI text | every value in `src/locales/*.json` ("MausBot" / "OpenMausBot" → "IntelliAI"); hashes accepted in `source-hashes.json` |
| Colours | `src/styles.css` skins `intelliai` (light) and `intelliai-night` (dark); `src/lib/skins.ts` makes them the defaults; `packages/phone-protocol/src/app-settings.ts` registers them |
| Mascot outline | `scripts/mascot-bodies/builders.ts`: the default body (id stays `cursor` for stored settings) is the IntelliAI star; regenerate with `pnpm gen:bodies` |
| Mascot pictures | `src/assets/mausbot-steel/cursor-*.webp`: the IntelliAI 3D mascot (Chief of Staff and welcome) |
| Icons | `public/app-icon*.png`, `public/app-icon.svg`, `public/apple-touch-icon.png`, `build/icon.*`, `build/icon.iconset/` |
| App identity | `index.html`, `public/manifest.webmanifest`, `electron-builder.yml` (appId `tn.intelliai.app`, product name, installers) |
| Removed | `enterprise/` (source-available, not Apache): the server runs as the open-source edition |
| Local-only edition | `shared/edition.ts`, `electron/edition.mjs` (`LOCAL_ONLY`, the blocked upstream hosts); the code that would reach OpenMausBot's cloud services or analytics checks them |
| Project files | `LICENSING.md` (Apache 2.0 only), `NOTICE`, `CONTRIBUTING.md` (no CLA), `SECURITY.md` and `CODE_OF_CONDUCT.md` (IntelliAI contacts); removed upstream `CLA.md`, `.github/FUNDING.yml`, `.github/CODEOWNERS`, `.well-known/funding-manifest-urls`, `.oss-scanner/`, `docs/superpowers/`, the upstream release skills and temporary files |

Internal names (file names, `~/.openmausbot`, env vars `OMB_*`, URL scheme) are unchanged on purpose.

## Brand tokens

- Orange `#FE6103` (brand, borders, highlights) · filled accent `#C94A00` with white text (4.7:1) · dark-mode fill `#FE6103` with black text
- Ink `#111111` · page `#FCFCFD` · sidebar `#F6F6F9`

## Still to do

- Replace `src/assets/mausbot-steel/cursor-*.webp` with a high-resolution export of the mascot (current source is 275 px).
- Replace the traced star in `public/app-icon.svg` / builders with the original SVG from Figma.
- Packaging (Linux beta): the deb package and executable are `intelliai`, installed to `/opt/IntelliAI`, desktop entry `com.intelliai.app.desktop`, browser AppArmor profile `intelliai-browser` (`build/linux-intelliai-browser.apparmor`).
- `src/assets/whats-new/*.webp` are screenshots with the old look.
- Arabic (`ar`) and Tunisian (`aeb`) locale packs and right-to-left fixes.
