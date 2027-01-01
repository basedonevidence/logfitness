# LogFitness

A logging app for training, nutrition, body measurements and daily check-ins. It has a client side, a coach side and
an AI assistant. Dutch and English. Built with plain HTML, CSS and JavaScript, Supabase and Vercel.

Nederlandse versie: [README.nl.md](README.nl.md).

This repository is source code only. It contains no users, no data, no keys and no access to the app run by MDK
Personal Coaching. Do you want the app just for yourself? Put it [on your phone](#on-your-phone-without-a-subscription).
For an app with a coach and clients you set up your own database and your own hosting.

## On your phone, without a subscription

You can use LogFitness for yourself, on your own phone. It takes no server, no subscription and no account with MDK.
Training, food, measurements, progress and the daily check-in work, also without internet. What you log stays on your
phone, unless you turn on the AI yourself.

![Three screens of the phone version: the start, today and a workout](docs/phone-version.png)

You make your own copy on GitHub once. That is free, and you do not have to install or program anything.

1. Create a free account on [github.com](https://github.com/signup). Remember your username. If you already had an account
   with a website or a copy of LogFitness on it, first read "Already have something on GitHub?" below these steps.
2. Open [this page](https://github.com/basedonevidence/logfitness/fork). Under "Repository name", type your username in
   small letters followed by `.github.io`. If your username is `octocat`, you type `octocat.github.io`. Click
   "Create fork".
3. You are now on your own copy. **Continue reading there**: scroll down to this step. The links below then open the right
   page of your copy. Open [Actions](../../actions) and click "I understand my workflows, go ahead and enable them".
4. Open [Pages](../../settings/pages). Under "Source", choose "GitHub Actions".
5. Open [Phone version](../../actions/workflows/gsm.yml). Click "Run workflow" and then the green button "Run workflow".
   After a few minutes you see a green check mark.
6. On your phone, open the address you typed in step 2. Use Safari on an iPhone and Chrome on an Android phone. The app
   shows you how to put it on your home screen. After that, open it with its icon and begin.

Good to know:

- **Already have something on GitHub?** Websites of the same account can reach your data and your key, and GitHub does not
  allow a second copy of LogFitness. So first create a free [organization](https://github.com/settings/organizations) with
  "New organization". In step 2, pick it under "Owner" and type its name instead of your username.
- **"404" at a link in step 3, 4 or 5?** Then you are still reading on our page, or you are not signed in. Open your own
  copy first.
- **Save a back-up now and then.** What you log is only on your phone. In the app, go to "More", "My data", "Save a
  back-up". On a new phone, choose "Restore a back-up" on the first screen.
- **Use a passcode on your phone.** The app does not encrypt your data: anyone who can open your phone can read it. Your own
  key for the AI is on it too. A back-up is a plain file without a password. Your key is not in it.
- **Updates**: in your copy, click "Sync fork" and "Update branch", and do step 5 again. Then open the app, wait a
  moment, close it completely and open it again. If it is still open in your browser too, close that tab as well. What
  you logged stays.
- **The AI is off.** It works with your own key from Anthropic ("More", "AI"). What you ask or show it then goes to
  Anthropic, in the US. In the chat and with advice, your goals and your log go along too. You pay Anthropic for what you use.
- If you look up a branded product or scan a barcode, your search term or that code goes to Open Food Facts.
- **Not in the phone version**: a coach who follows along, the same data on two devices, and the cookbook.
- The first time, the app downloads about 37 MB. A video loads when you watch it.
- Your copy on GitHub is public, but it holds only the app. What you log never goes there.
- This route is for yourself. A coach who wants the app for clients follows "Put it online": GitHub does not allow this
  free hosting for a business.

Checked on 1 January 2027 in Chrome and in the engine of Safari, on a computer. Not yet on a real iPhone or Android
phone. The steps on GitHub come from GitHub's own documentation and have not been followed from start to finish yet.

## Who this is for

- **Coaches** who want their own app for clients: programmes, logs, progress reports.
- **People starting out** who want one place for training, food and measurements:
  [on your phone](#on-your-phone-without-a-subscription).
- **Developers** who want to improve a real, working fitness app.

## What you need

For your own app with a coach and clients, or to work on the code:

- Node 22 or newer, npm and Docker Desktop
- for a version on the internet: your own Supabase project and your own Vercel project
- for the AI assistant (optional): your own Anthropic API key

## Run it locally

```sh
npm ci
npx supabase start --exclude realtime,imgproxy,studio,edge-runtime,logflare,vector,supavisor
npm run db:configure
npm run db:seed
npm run dev
```

The first run makes Docker download a few gigabytes. Then open `http://127.0.0.1:4173`. No real mail is needed: login
codes arrive in Mailpit at `http://127.0.0.1:54324`. The test accounts are made up:

| Role | Email address | Login page |
| --- | --- | --- |
| Client | `alice@mdk.example.test` | `/app/login.html` |
| Client with Kompas | `kompas@mdk.example.test` | `/app/login.html` |
| Coach | `coach.a@mdk.example.test` | `/coach/login.html` |
| Admin | `admin@mdk.example.test` | `/coach/login.html` |

A coach or admin picks "Inloggen met mailcode" (log in with mail code) the first time, then sets a password and scans
a QR code with an authenticator app.

If another Supabase project is already running on your computer, stop it first: ports 54321, 54322 and 54324 must be
free. More detail (in Dutch): [docs/local-development.md](docs/local-development.md).

The phone version needs no Docker and no database: `npm ci`, then `npm run build:gsm`. That puts plain files in
`dist-gsm/`, ready for the root of any address with https. Its code is in `gsm/` and leaves the app itself as it is. If
you put it online for other people, say on the privacy page who you are: before you build, make the file
`gsm/aanbieder.json`. The top of `gsm/aanbieder.mjs` shows what goes in it.

## Put it online

Follow route B in the [setup guide](docs/setup-guide.md). It goes step by step, also if you do not program, and says for
each step what you can leave to Claude, what it costs and what to do when something does not work.

You need: your own Supabase project, a mail service, a Pro plan at Vercel and your own domain name. Use your own name, logo
and privacy policy: the name MDK, the logo and the MDK'tje are not included in the licence. Put keys in Vercel and Supabase
only, never in the code.

The local steps were checked with a fresh download and an empty database (16 December 2026). Nobody has walked through all
the steps to put the app online yet; the guide says for each step what was checked.

## What differs from the app MDK runs

- **Exercises**: the open list of 1,615 exercises. 1,613 of them come with a video made by MDK. For 661 of those you see
  the exercise itself; the others show an exercise that looks like it, and "How to" gives its name. "Similar exercises"
  works for 1,555 exercises; the groups in `scripts/oefening-families.mjs` were made for a larger list.
- **Apps**: `ios/` (Swift) and `android/` (Kotlin) hold the source of the iPhone and Android apps. For your own app you
  need your own app id, your own developer accounts and your own server address; headings use Bebas Neue here.
- **AI assistant**: `lib/server/vraag-masterprompt.mjs` holds a short example text. Write your own approach there. If you
  mention the coach, write `Max`: the server puts the first name of the client's own coach there.
- **Cookbook**: `lib/server/kookboek-recepten.mjs` is empty.
- **Typeface**: Bebas Neue for headings.

## Checks

```sh
npm test
npm run check
npm run build
```

The browser tests (`npm run test:browser`) need `npx playwright install webkit` and a local Supabase first; see
[docs/local-development.md](docs/local-development.md). On 1 January 2027 all 319 passed, in Chromium and against an
imitation of Supabase. We have not run this version of them in WebKit yet, the engine they are set up for.

## Contributing

Improvements are welcome, from a typo to a new feature. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Please read
the [code of conduct](CODE_OF_CONDUCT.md), and report security problems privately as described in
[SECURITY.md](SECURITY.md).

Questions, ideas or something you would like to show? Join the community of coaches and developers on Discord:
<https://discord.gg/RKG8BZE5ep>. Bugs and feature requests still go in the issues here, so they do not get lost.

Most of the code comments and the interface text are in Dutch. Issues and pull requests may be written in English or
Dutch.

## Licence: you may use this

Copyright (C) 2026 MDK Personal Coaching.

- **The code** is under the GNU Affero General Public License version 3 ([LICENSE](LICENSE)). You may use, change and
  distribute the app, also commercially. If you distribute a changed version, or let others use it over the internet,
  you make your source code available under the same licence.
- **MDK's own material** (exercise videos, own figures, own exercises and the food list) is under
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/): you may use and adapt it, crediting
  "MDK Personal Coaching" and under the same licence.
- **The name MDK, the logo and the MDK'tje character** are not included. Use your own name and logo for your version.
  One exception: if you put the app [on your own phone](#on-your-phone-without-a-subscription), only for yourself, you
  may leave them in.

There is no warranty: you use the app at your own risk.

Parts made by others keep their own licence:

- exercise list: [data/OEFENLIJST-BRONNEN.md](data/OEFENLIJST-BRONNEN.md)
- line drawings: [data/exercise-art/ATTRIBUTION.md](data/exercise-art/ATTRIBUTION.md) (CC BY-SA 4.0)
- muscle map: [data/spierkaart/LICENSE.md](data/spierkaart/LICENSE.md)
- Bebas Neue: [assets/fonts/BEBAS-LICENSE.txt](assets/fonts/BEBAS-LICENSE.txt)
- Hanken Grotesk: [assets/fonts/HANKEN-LICENSE.txt](assets/fonts/HANKEN-LICENSE.txt)
