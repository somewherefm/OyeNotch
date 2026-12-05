# Security Policy

## Supported Versions

Only the latest release of **OyeNotch** receives security fixes.

| Version        | Supported |
| -------------- | --------- |
| Latest release | Yes       |
| Older releases | No        |

## Reporting a Vulnerability

**Please do not open a public issue or pull request for a security problem.**

Report vulnerabilities privately through the repository's **Security → Report a vulnerability** (GitHub Private Security Advisories) tab so only the maintainer sees it while a fix is prepared.

Please include:
- what an attacker can do and what preconditions are required (a web page, another LAN device, a local file, etc.);
- reproduction steps or a proof of concept and the OyeNotch version tested;
- a suggested fix if you have one.

## Scope

OyeNotch runs with the current Windows user's permissions and interacts with sensitive local surfaces:

- local HTTP servers (`127.0.0.1:5199` activities/hooks API and the opt-in LAN Phone Bridge on `:5201`): request validation, PIN auth, host/origin checks, and upload limits;
- credentials read or stored locally (AI agent OAuth tokens, GitHub token in Windows Credential Manager, Spotify);
- paths and files from untrusted input (hook payloads, drag-to-notch actions, Shelf, Clipboard, Wallpapers, plugins);
- installers and update artifacts.

Out of scope: issues requiring an attacker who already executes code as the same Windows user, and bugs in third-party apps or services that OyeNotch only displays.
