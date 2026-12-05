# Code Signing Policy

> **Status:** Application submitted to the [SignPath Foundation](https://signpath.org) for free open-source code signing. Until approved, release binaries are unsigned and built directly from public source via GitHub Actions ([`.github/workflows/release.yml`](./.github/workflows/release.yml)).

Once approved:

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

## Scope

Only official Windows release artifacts built from this repository's source by GitHub Actions ([`.github/workflows/release.yml`](./.github/workflows/release.yml)) will be signed under this policy:

- `oyenotch.exe`
- `OyeNotch_*_x64-setup.exe` (NSIS installer)
- `OyeNotch_*_x64_en-US.msi` (MSI installer)

No binaries built on developer machines and no unrelated third-party executables are signed under this policy.

## Team Roles

- **Committers & Reviewers:** [somewherefm](https://github.com/somewherefm)
- **Approvers:** [somewherefm](https://github.com/somewherefm)

Every release signing request is reviewed and approved manually before publication.

## Privacy Policy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

- **Zero telemetry or analytics:** OyeNotch sends no usage telemetry, crash reports, or tracking data.
- **Strictly user-initiated / opt-in network features:**
  - **Weather:** Queries [Open-Meteo](https://open-meteo.com) only for a city the user manually searches and selects (never uses GPS or IP geolocation).
  - **Optional Integrations:** GitHub repo polling, Google Calendar / iCal feeds, YouTube search, and AI agent quota reads run only when enabled/configured by the user.
  - **Phone Bridge:** Disabled by default; when explicitly started by the user, binds only to the local private LAN with QR + 6-digit PIN authentication and automatic idle shutdown.

See [docs/privacy/index.md](./docs/privacy/index.md) and [SECURITY.md](./SECURITY.md) for additional details.
