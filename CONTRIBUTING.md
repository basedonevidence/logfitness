# Contributing

Thank you for wanting to improve this app. This page explains how to report something, how to propose a change and
what a change needs before it can be merged.

You may write in English or Dutch.

## Ways to help

- **Report a bug**: open an issue with the bug form. Say what you did, what you expected and what happened.
- **Propose an idea**: open an issue with the idea form before you build something large. That saves you work if the
  idea does not fit.
- **Fix or build something**: open a pull request. Small fixes (typos, a wrong label, a broken link) need no issue
  first.
- **Security problem**: do not open a public issue. Follow [SECURITY.md](SECURITY.md).

Never post real client data, real names, keys or passwords in an issue, a pull request or a test.

## Set up

Follow "Run it locally" in the [README](README.md). You need Node 22 or newer, npm and Docker Desktop.

## Before you open a pull request

Run these three and make sure they pass:

```sh
npm test
npm run check
npm run build
```

If your change touches `assets/ui/shell.js` or `assets/stijl.css`, it touches every page: run the browser tests too
(`npx playwright install webkit`, then `npm run test:browser`). They need a local Supabase; see
[docs/local-development.md](docs/local-development.md). If one already failed before your change, say so in the pull
request.

## House rules for the code

- **No framework and no build step for the pages.** Plain ES modules. Do not add a dependency unless there is no
  reasonable way around it, and explain why in the pull request.
- **No external scripts.** A library the browser needs goes in `assets/vendor/`. No CDN links.
- **No script block and no inline handler in a page.** Scripts live in their own files; the tests enforce this.
- **Logic apart from the screen.** Put calculation and validation in a file without DOM access, with a unit test.
- **Phones first.** Every input at least 16 px font size, buttons at least 44 px high, no sideways scrolling at
  320 px width.
- **Database changes** go in a new, numbered file in `supabase/migrations/`. Never edit an existing migration.
- **Interface text**: plain language, in Dutch and English (see `assets/i18n/`), no emoji.
- **Synthetic data only** in tests and examples. Test addresses end in `@mdk.example.test`.
- **The phone version** (`gsm/`) is built from the same screens and swaps a few pieces and texts. If `npm test` says that
  a rule no longer fits after your change, update that rule in `gsm/vervangen.mjs`, `gsm/teksten.js` or `gsm/hulp.json`.

## What a good pull request looks like

- One subject per pull request. Two unrelated fixes are two pull requests.
- A description that says what changed, why, and how you tested it.
- A screenshot for anything visible.
- Tests for new logic.

A maintainer reviews every pull request before it is merged. Review can take a while: this project is maintained next
to a coaching business. If something cannot be merged, you will be told why.

## Licence of your contribution

By opening a pull request you agree that your contribution is licensed under the same licence as the project:
AGPL-3.0 for code, CC BY-SA 4.0 for exercise material. You confirm that you wrote it yourself or have the right to
contribute it. Do not copy code or material from projects with a licence that does not allow this.

## Names and logos

The name MDK, the logo and the MDK'tje character are not part of the open licence. Do not use them for your own
version of the app.

One exception: if you put the app [on your own phone](README.md#on-your-phone-without-a-subscription), only for
yourself, you may leave them in.
