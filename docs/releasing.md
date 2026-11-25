# Releasing

IntelliAI v1 ships a Windows x64 NSIS installer from this repository's GitHub Releases.
electron-builder publishes the update feed for `waelboussaa/IntelliAI` (`electron-builder.yml`), so
installed apps update from the same releases. Auto-update works only once the repository is public,
or the updater is given a token.

## Steps

1. Run **Prepare next release** (`prepare-release.yml`) and pick patch, minor or a custom `X.Y.Z`.
   It opens a pull request from `release/vX.Y.Z` that sets the version and records what the next
   release is held against: the ratchets, the data format the released app reads, and the locale
   hashes. Merge it after CI passes. Opening that pull request with the workflow's token needs the
   repository setting **Allow GitHub Actions to create and approve pull requests** (Settings →
   Actions → General).
2. Optional: run **Package Windows** (`package-win.yml`) and **Windows Defender check**
   (`windows-defender-check.yml`) on that commit.
3. Run **Release** (`release.yml`) from the Actions tab on `main`. Leave **publish** unticked to get
   a draft.
4. Review the draft on GitHub: notes, assets and the checksum list. Then publish it there, or run
   Release again with **publish** ticked. A run never touches a version that is already published.

## What a release run does

1. **Pin the release commit**: the commit the run started from, and its version. It stops if
   `vX.Y.Z` is already published.
2. **CI on the release commit**: the whole `ci.yml`, Windows jobs included. A red check stops the
   release before any draft exists.
3. **Windows x64**: `pnpm package:win:stage` builds the app with no signing secret in reach, then
   `pnpm package:win:build` makes the installer (signed when signing is on, see below). Then gates.
   The signature gate (`scripts/win-signing.mjs verify`) checks the publisher names in
   `app-update.yml`: none on an unsigned build. On a signed build it also runs `signtool verify /pa`,
   checks the timestamp, and runs electron-updater's own check. Next, "installed apps will accept
   this update" downloads the newest published release's installer, reads its `app-update.yml`, and
   runs electron-updater's check on the new installer. On an unsigned release, a failed download or
   read is only a warning; a signed previous release still stops an unsigned one. Then the bundled
   browser starts with an empty home; the packaged server finds its browser and serves
   `/api/health`; the server files load as ES modules; `cloudflared` has the pinned hash and
   version; and `app-update.yml` points at `waelboussaa/IntelliAI`.
4. **Assemble** the draft:
   - the asset set is exactly `IntelliAI-X.Y.Z-setup.exe`, its `.blockmap`, `latest.yml` and the
     stable-named copy `IntelliAI-setup.exe` (for the README's `/releases/latest/download/` link);
   - `latest.yml` must name that installer with its exact sha512 and size, or electron-updater
     would reject the update;
   - `SHA256SUMS.txt` is computed from the exact files to upload and attached. The same list goes
     into the release notes, between `<!-- sha256sums -->` markers that a re-run replaces, keeping
     any other edits to the notes;
   - after the upload, every asset's digest on GitHub must match the staged bytes;
   - the release is published only when **publish** was ticked.

## Code signing

Signing is **off by default**. With the repository variable `WIN_SIGNING` unset, the installer is
unsigned exactly as before and no secret is needed. Windows SmartScreen then shows "Windows protected
your PC / unknown publisher" on first run, and users choose **More info → Run anyway**. On a PC with
**Smart App Control** on (Windows 11, set on some new installs), an unsigned app is blocked with no
"Run anyway"; those users wait for a signed release. Never ask users to turn Smart App Control off
(it cannot be turned back on without reinstalling Windows); the README says the same.

Users can check a download against the release's `SHA256SUMS.txt` in PowerShell, signed or not:

```powershell
Get-FileHash .\IntelliAI-setup.exe -Algorithm SHA256
```

### How to switch signing on

Settings → Secrets and variables → Actions. Add the secrets and variables of **one** path, then set
the variable `WIN_SIGNING`. A path with anything missing stops the build; it never falls back to
unsigned by accident. `release.yml` and `package-win.yml` both sign; the Defender check does not.

| Path | `WIN_SIGNING` | Secrets | Variables |
|---|---|---|---|
| **SSL.com eSigner** (planned: IV certificate, cloud key) | `esigner` | `ES_USERNAME`, `ES_PASSWORD`, `ES_CREDENTIAL_ID`, `ES_TOTP_SECRET` | `WIN_PUBLISHER_NAME` |
| Azure Trusted Signing (optional) | `azure` | `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` | `AZURE_TRUSTED_SIGNING_ENDPOINT`, `AZURE_TRUSTED_SIGNING_ACCOUNT`, `AZURE_TRUSTED_SIGNING_PROFILE`, `WIN_PUBLISHER_NAME` |
| Any other signer (another CA's cloud HSM or KMS tool) | `hook` | `WIN_SIGN_CREDENTIALS` (optional, read by your command) | `WIN_SIGN_COMMAND` (must contain `{file}` and timestamp), `WIN_PUBLISHER_NAME` |

- **eSigner**: the four values come from SSL.com after the certificate is issued and enrolled in
  eSigner. `ES_TOTP_SECRET` is the TOTP *secret* shown when you enroll, not a 6-digit code.
  CodeSignTool v1.3.2 (SSL.com's own tool, with its own Java) is downloaded during the build and
  checked against the SHA-256 pinned in `scripts/win-signing.mjs`. It signs each file in place
  (`scripts/win-sign-hook.cjs`), before electron-builder hashes the installer for `latest.yml`.
  CodeSignTool takes the credentials only as command-line arguments (it has no environment or stdin
  option that we found), so they are visible to other processes on the same runner while it runs.
  That is accepted on GitHub's ephemeral runners; the workflow never prints the command, and GitHub
  masks the secrets in logs. Signing secrets never reach electron-builder's own child processes:
  eSigner and the hook command each get a minimal environment with only their own (Azure's three
  stay in electron-builder's environment, because its `Invoke-TrustedSigning` login reads them there).
  Every signed file uses one eSigner signing (about 3 per release: the app, the uninstaller and
  the installer). The plan's signing quota applies.
- **There is no `.pfx` path.** Since June 2023 CAs keep code-signing keys on a hardware token or a
  cloud HSM, so no key file is issued. A token on your own PC needs a self-hosted runner and `hook`
  with `signtool`.
- `WIN_PUBLISHER_NAME` is the certificate subject's **CN**, exactly as the certificate shows it
  (for example `Wael Boussaa` on an individual certificate). Better, give the full subject DN
  (`CN=…, O=…, C=TN`): electron-updater then compares every part.

### Updates for installed apps (read before switching on)

A signed build writes `WIN_PUBLISHER_NAME` into the app's `app-update.yml` as `publisherName`.
electron-updater (6.8.9, `NsisUpdater.verifySignature`) then installs an update only if it is
validly signed by one of those names. An app with no `publisherName` checks nothing.

| Installed | Update | Works? |
|---|---|---|
| unsigned | signed | yes: the unsigned app checks nothing |
| unsigned | unsigned | yes |
| signed (name A) | signed by A | yes |
| signed (name A) | signed by B, or unsigned | **no**: the update is refused, and users must reinstall by hand |

So:
1. Switch on **once** and keep it on. A signed release followed by an unsigned one strands every
   signed install.
2. Renew with the **same subject** (same CN, and same DN if you gave the full DN). Certificates last
   ~460 days at most, so this comes up every year. An app installed with name A refuses any update
   not signed as A; nothing in a later release can change that, and those users must reinstall
   by hand. A new subject therefore needs a plan before the release.
   `WIN_PUBLISHER_NAME` takes several names, one per line, but extra names only help apps
   installed **after** that release.
3. Release enforces this: "installed apps will accept this update" runs electron-updater's own check
   with the newest published release's `publisherName` against the new installer, and stops the
   release if it would be refused.

Tested in `scripts/win-signing.test.ts` on Windows with real signed and unsigned files and
electron-updater's real check. Not tested: a real eSigner or Azure signing run (no account yet).

## Microsoft Store

The Store is the free way past Smart App Control: Microsoft signs the package it accepts, so a Store
install is never blocked, and nothing needs a certificate of ours. The GitHub installer above stays
as it is; the Store package is a second, separate download.

1. Open a free individual developer account at <https://storedeveloper.microsoft.com>.
2. In Partner Center, **reserve the name** IntelliAI (Apps and games → New product → MSIX or PWA app).
3. Open the product's **Product identity** page and copy three values:

   | Partner Center | Environment variable |
   |---|---|
   | Package/Identity/Name | `STORE_IDENTITY_NAME` |
   | Package/Identity/Publisher (starts with `CN=`) | `STORE_PUBLISHER` |
   | Package/Properties/PublisherDisplayName | `STORE_PUBLISHER_DISPLAY_NAME` |

4. On Windows, with those three set, run `pnpm package:store`. It writes
   `release/IntelliAI-X.Y.Z-store.appx`. It is unsigned on purpose: the Store signs it.
5. Create a submission, upload the `.appx`, fill in the listing (the tile images are in
   `build/appx/`), and submit for certification. The app runs with full trust, so certification
   asks why it needs the `runFullTrust` capability: it is a desktop app that runs local helper
   programs and controls the computer for the person's own bots.

The listing's privacy policy is `site/public/privacy/index.html`, live at
<https://intelliai-bots.waelboussaa-tn.workers.dev/privacy/>; publish a change with
`npx wrangler deploy` from `site/`.

A Store install never updates itself from GitHub (`process.windowsStore` turns the updater off);
each new version is a new Store submission with a higher version number.

Not tested yet: a certified Store submission. Open at login likely does not work in the Store
build, because Windows keeps a packaged app's registry writes to itself.

## Secrets

None while signing is off; the workflows then use only the run's own `GITHUB_TOKEN`. The signing
secrets above reach only the installer step, never the app build. The release job alone gets
`contents: write`, to create the draft and upload its assets.
