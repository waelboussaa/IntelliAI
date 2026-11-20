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
3. **Windows x64**: `pnpm package:win` on a Windows runner, then gates. The bundled browser starts
   with an empty home; the packaged server finds its browser and serves `/api/health`; the server
   files load as ES modules; `cloudflared` has the pinned hash and version; and `app-update.yml`
   points at `waelboussaa/IntelliAI` with no `publisherName`.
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

## No code signing (v1)

The installer is **unsigned**. Windows SmartScreen shows "Windows protected your PC / unknown
publisher" on first run, and users choose **More info → Run anyway**. electron-builder has no
signing configuration and **no `publisherName`**. Don't add `publisherName` without actually
signing: electron-updater would then reject every update as untrusted. If signing is added later,
keep the certificate subject stable, or list both the old and new subjects in `publisherName`.

Users can check a download against the release's `SHA256SUMS.txt` in PowerShell:

```powershell
Get-FileHash .\IntelliAI-setup.exe -Algorithm SHA256
```

## Secrets

None. The workflows use only the run's own `GITHUB_TOKEN`. The release job alone gets
`contents: write`, to create the draft and upload its assets.
