# Set up LogFitness yourself

Nederlandse versie: [draaiboek.md](draaiboek.md).

This guide is for people who do not program. Pick one route and follow the steps from top to bottom. Each step says what
you do and what you can leave to Claude.

| Route | For whom | What you need | What it costs |
| --- | --- | --- | --- |
| [A. On your own phone](#route-a-on-your-own-phone) | You want to train and keep track of it yourself | A phone and a free account on GitHub | Nothing |
| [B. For your own business](#route-b-for-your-own-business) | You are a coach and want your clients in the app | A computer, your own domain name and a payment card | From 20 dollars a month, 45 dollars with back-ups |
| [C. Try it on your computer](#route-c-try-it-on-your-computer) | You want to look around first, on the coach side as well | A computer with Docker | Nothing |

Prices and free limits were checked on 26 December 2026. They are listed with their source under [Costs](#costs). Which
steps have really been walked through, and which have not, is under [What was checked](#what-was-checked).

The client side of the app is in Dutch and English. The coach side is in Dutch only: this guide gives the Dutch label with
its meaning in brackets.

## Route A. On your own phone

The whole app then runs on your phone. There is no server, no subscription and no account with MDK. What you log stays on
your device, unless you turn on the AI yourself. No coach is watching either.

**You**: follow the six steps in the [README](../README.md), under "On your phone, without a subscription". You do not
need a computer for it.

**Your data is not encrypted.** The app does not lock it: anyone who can open your phone can read it. If you use the AI, your
own key from Anthropic is on your phone as well. So use a passcode on your phone. If you lose your phone, turn
the key off at [platform.claude.com](https://platform.claude.com/keys/api-keys), with "Disable" or "Delete". A back-up is a
plain file without a password: keep it somewhere only you can reach. Your key is not in it.

**Claude**: if you get stuck, Claude can read along, also in the free app. Paste this in a conversation:

> I am putting LogFitness on my phone with the steps at https://github.com/basedonevidence/logfitness/blob/main/README.md
> (the part "On your phone, without a subscription"). I do not program. I am at step [number] and I see this: [what you
> see]. What do I do now? Explain it in plain words, one step at a time.

| What you see | What you do |
| --- | --- |
| "404" at a link in step 3, 4 or 5 | You are still reading on our page, or you are not signed in. Open your own copy first and continue there. |
| There is no "Run workflow" button at "Phone version" | Check that you are signed in and on your own copy. Then do step 3 again. |
| A red cross, with "Rename your copy to ..." | The name of your copy is not right. Go to "Settings" (on a phone first "More"), change "Repository name" to what it says, and do step 5 again. |
| A red cross at the first step | "Source" is not set to "GitHub Actions" yet. Do steps 4 and 5 again. |
| "404" at the address of your app | Wait a few minutes. Then check that you typed the address correctly: `yourname.github.io`. |
| "Open this page in Safari" or "in Chrome" | You opened the link inside another app. Copy the link and open it in Safari (iPhone) or Chrome (Android). |

## Route B. For your own business

You put your own version of the app online, with your own database. Your clients log in with a code they get by email. You
see what they log and make their programmes.

Your clients open the app in their browser and put it on their home screen with an icon. An app of your own in the App Store
or Google Play is not in this guide: for that you need developer accounts and someone who programs.

### Before you start

Have this ready:

- a computer (Mac or Windows)
- a domain name of your own, and access to its DNS settings (at the company where you bought the name)
- a payment card
- an app that stores passwords
- an app for login codes on your phone, such as Google Authenticator or Apple Passwords
- the name of your business, a square logo of at least 512 by 512 pixels and your contact details

Do the steps in this order. Step 4 does not work without step 3, and step 7 does not work without step 6.

Five words that keep coming back:

- **Fork**: your own copy of the code on GitHub.
- **Clone**: putting that copy on your computer.
- **Terminal**: a window where you type a command and press Enter.
- **DNS record**: a setting of your domain name. You add it at the company where you bought the name.
- **SQL**: a command for the database.

### How to work with Claude

Claude can explain and run the commands, change texts and solve errors. For that you need the Claude app on your computer
and a paid plan (from 20 dollars a month). With the free version Claude can only explain. It is possible without Claude too,
because every command is written below. For step 5 and for a new version (step 10) you then need someone who programs.

Four rules:

1. **Never type a password or key in the conversation.** You fill them in yourself, on the website or in the Terminal.
2. **Do not give Claude details of real clients.** Test with made-up names.
3. **Have Claude say first what it is going to do.** Pick the mode "Manual" at the bottom: then you approve every step.
4. **Nothing goes online unless you say yes.**

You type the commands with `npx` in Claude's Terminal: click "Terminal" at the top, or press Ctrl and `` ` ``. It is
already in the right folder. If you work without Claude, open the Terminal from GitHub Desktop: choose "Repository" and
"Open in Terminal" (on Windows "Open in Command Prompt").

Setting it up can take a few days, because a DNS record sometimes needs 48 hours. Stay in the same conversation. If you do
start a new one, paste the first message from step 1 again, and end it with the step you are at.

### Step 1. Your own copy of the code

**You**

1. Create an account on [github.com](https://github.com/signup) and turn on two-factor login there. Did you already make a
   copy for route A with your account? GitHub allows only one per account. Then create a free
   [organization](https://github.com/settings/organizations) for your business, with "New organization", and pick it under
   "Owner" in point 2.
2. Open [this page](https://github.com/basedonevidence/logfitness/fork), pick a name and click "Create fork".
3. Install [Node.js](https://nodejs.org/en/download), the version marked "LTS".
4. Install [GitHub Desktop](https://desktop.github.com/) and sign in. Choose "File", "Clone Repository", the tab "GitHub",
   your copy, and "Clone". If the program asks how you will use this copy, choose "For my own purposes".
5. Install [Claude](https://claude.com/download) and open the tab "Code". Choose "Local", then "Open folder…" and the folder
   of your copy.

Your copy is public, and that is intended: under the licence (AGPL) your clients may see the code of your version. So never
put keys, passwords or client details in it.

**Claude**: paste this as your first message.

> I am a coach and I do not program. I am setting up LogFitness for my own business. Read docs/setup-guide.md, route B, and
> help me step by step. Each time, first say what you are going to do and what I have to do myself, in plain words. Never
> ask me for a password or key in this conversation, but tell me where I fill it in myself. Do not read .env files. Do not
> put anything online and do not change anything at Supabase or Vercel unless I say yes. Now do step 1: check that Node
> works and run `npm ci`, `npm test` and `npm run check`.

Without Claude, type `npm ci`, `npm test` and `npm run check` in the Terminal yourself, one by one.

**Done when**: all tests pass. At the end of `npm test` it then says `fail 0`.

### Step 2. The database

Your data is stored at Supabase.

**You**

1. Create an account on [supabase.com](https://supabase.com) and then a new project on
   [database.new](https://database.new/).
2. As region, pick a place in the European Union, for example "West EU (Ireland)". You cannot change that later. The app
   itself also runs in Ireland at Vercel, so that is the fastest. London and Zurich are not in the European Union. Is your
   business outside the EU? Then ask which place your own privacy law requires.
3. Have a strong password made for the database and keep it in your password app.
4. Find the code of your project: the address bar shows `supabase.com/dashboard/project/` followed by 20 letters.
5. Type these commands one by one in the Terminal, with your own code. Press Enter each time and wait until the command is
   done.

   ```sh
   npx supabase login
   npx supabase link --project-ref YOURPROJECTCODE
   npx supabase db push --dry-run
   npx supabase db push
   ```

   With the first one you press Enter once more. Your browser opens: sign in, and type the code you get there in the
   Terminal. The third one only shows what would happen: a list of files. If you only see "Remote database is up to date",
   your Terminal is in the wrong folder. The fourth one creates all tables and asks first if that is all right: choose "Yes"
   and press Enter.

**Claude**

> Step 2. I type the commands in the Terminal myself. Read along and explain what I see. After the third command, check that
> all files in supabase/migrations are in the list.

**Done when**: you run `npx supabase db push` once more and there is nothing left to do.

### Step 3. Sending mail

Your clients log in with a code they get by email. Supabase itself sends at most 2 mails an hour, and only to people in your
own team. So you need a mail service. Two that fit well:

| | Brevo | Resend |
| --- | --- | --- |
| Free | 300 mails a day | 3,000 mails a month, at most 100 a day |
| Where the data is stored | European Union (their privacy policy also mentions the US and India) | United States |
| Server | `smtp-relay.brevo.com` | `smtp.resend.com` |
| Port | `465` | `465` |
| User name | what it says under "Login" | `resend` |
| Password | an SMTP key: "Settings", "SMTP & API", "SMTP", "Generate SMTP key" | an API key |

**You**

1. Create an account with one of the two and add your domain name.
2. You get to see a few DNS records. Add them at the company where you bought your domain name. Do not touch the records that
   are already there. It can take up to 48 hours before they work.
3. Create the key and keep it in your password app.
4. If you picked Brevo, also create a sender there once your domain is approved, for example `app@yourdomain.com`.

**Claude**: DNS records are not secret, so you can paste those. Not the key.

> Step 3. These are the DNS records I have to add: [paste them]. My domain name is at [name of the company]. For each record,
> tell me what to fill in where.

**Done when**: the mail service says that your domain is approved ("verified" or "authenticated").

### Step 4. Setting up the login

You do this on the Supabase website, in this order. A new project on the free plan only lets you change the mail once you
have set up your own mail service.

**You**

1. Go to "Authentication", "Emails", "SMTP Settings" and turn on "Enable custom SMTP". As the sender, fill in the name of
   your business with an address that ends in your domain name from step 3, for example `app@yourdomain.com`. Then fill in
   the server, the port, the user name and the password from step 3. Save.
2. Go to "Authentication", "Rate Limits". It now says 30 mails an hour. Raise it if many clients start at the same time.
3. Go to "Authentication", "Sign In / Providers". Turn off "Allow new users to sign up": only you add people. Leave "Email"
   itself on.
4. Go to "Authentication", "Email Templates", "Magic link or OTP". Replace the subject and the text with what Claude gives
   you. Without this step your clients get a link instead of a code.

**Claude**

> Step 4. My business is called [name]. Change supabase/templates/magic_link.html to that name and leave `{{ .Token }}` in
> place. Then show me the full text and the subject, so I can paste them into Supabase.

**Done when**: all four settings are saved. Whether the mail arrives, you will see in step 7.

### Step 5. Your own name, texts and logo

The name MDK, the logo and the MDK'tje (the yellow figure of the AI assistant) are not included in the licence. Your clients
must see your name and your privacy policy.

**You**: give Claude your details and your logo, and read what it makes.

**Claude**

> Step 5. My business is called [name of your business], my email address for clients is [address], my website is [address].
> My logo is in [folder and file, for example Downloads/logo.png]. The AI assistant is called [the name you pick].
>
> First ask me what you do not know yet: which mail service I use, whether I have a group such as Skool, whether I have a
> cookbook, my slogan, my colours, and how the AI assistant should coach my clients. Do not make anything up.
>
> Then replace everything that belongs to MDK and that a client or coach can see, following the appendix at the bottom of
> docs/setup-guide.md. Also the turning logo on the login screen and the yellow figure of the AI assistant.
>
> Write a privacy.html (Dutch) and privacy-en.html (English) for my business, with [company name, address, company number]
> as the controller and with a link to my own copy of the code on GitHub. Add this line at the bottom, because the licence
> asks for it: "Exercise videos, figures, food list and part of the exercises: MDK Personal Coaching, CC BY-SA 4.0", with a
> link to https://creativecommons.org/licenses/by-sa/4.0/.
>
> Change the tests that count on texts of MDK, and then run `npm test` and `npm run check`. Finally, search for any MDK left
> that a client can see, apart from that one line.

This is the biggest step: in our trial Claude changed 127 files.

Then put the changes in your copy on GitHub. In GitHub Desktop: tab "Changes", type what you did under "Summary", click
"Commit to main" and then "Push origin".

**Done when**: the tests pass and you have read the privacy policy. After step 6 you see on your phone what it looks like.

### Step 6. Putting it online

The app is hosted at Vercel. For a business you need the Pro plan there: the free plan is for personal use only, has no data
processing agreement, and this app is too big for it.

**You**

1. Create an account on [vercel.com](https://vercel.com/signup). Go to "Settings", "Billing" and click "Upgrade".
2. Type in the Terminal:

   ```sh
   npx vercel@latest login
   npx vercel@latest link
   ```

   If the first command asks whether it may fetch the Vercel program, type `y`. Then pick your team and "Create a new
   project", give it a name, and answer no when it asks if you want to change the settings.
3. Open your project on the Vercel website and go to "Environment Variables". Add these. Pick "Secret" for passwords and keys,
   and "Config" for the rest.

   | Name | What you fill in |
   | --- | --- |
   | `MDK_MODE` | type exactly `staging`. That is the right word for your real app too |
   | `MDK_SUPABASE_URL` | Supabase, button "Connect": the URL of your project |
   | `MDK_SUPABASE_PUBLISHABLE_KEY` | Supabase, "Settings", "API Keys": the key that starts with `sb_publishable_` |
   | `MDK_SUPABASE_SERVICE_ROLE_KEY` | In the same place: the key that starts with `sb_secret_`. **Secret** |
   | `MDK_APP_URL` | the address of your app, for example `https://app.yourdomain.com` |
   | `MDK_SMTP_HOST` | the server from step 3 |
   | `MDK_SMTP_PORT` | `465` |
   | `MDK_SMTP_USER` | the user name from step 3 |
   | `MDK_SMTP_PASS` | the key from step 3. **Secret** |
   | `MDK_MAIL_FROM` | `Name of your business <app@yourdomain.com>` |
   | `MDK_MAIL_REPLY_TO` | a fallback address for replies. Usually a reply goes to the coach who sent the mail |
   | `CRON_SECRET` | a random text of at least 16 characters from your password app. **Secret** |
   | `ANONIMISEREN` | `aan` (on): anyone who does not log in and logs nothing for two years is made anonymous |

   If you want the AI features, add these as well. You pay Anthropic per use.

   | Name | What you fill in |
   | --- | --- |
   | `ANTHROPIC_API_KEY` | a key from [platform.claude.com](https://platform.claude.com/keys/api-keys). **Secret**. Under "Scope", choose a workspace such as "Default", not "Organization". Under "Expires", choose "Never", or write down the date: after that the AI stops until you fill in a new key. Also buy some credit there and set a monthly limit under "Spend limits". |
   | `MDK_VRAAG_FEITEN` | `aan` (on), if the AI may use the log of clients who agree to that themselves |
   | `MDK_VRAAG_KOPIE` | `uit` (off), unless you want to keep a copy of the conversations with the AI, without the client's name. Your client then has to allow that separately. |

4. Put the app online:

   ```sh
   npx vercel@latest deploy --prod
   ```

5. Go to "Settings", "Domains", click "Add Existing" and fill in the address, for example `app.yourdomain.com`. Vercel shows one
   DNS record. Add it to your domain name, as in step 3.

**Claude**

> Step 6. Explain what I choose at each question from Vercel. Check that I did not forget a name in the list of settings, but
> never ask for a value. If putting it online fails, read the error and tell me what to do.

If you change a setting later, run the command of point 4 again. It does not work before that.

**Done when**: you see the login screen with your name on `https://app.yourdomain.com`.

### Step 7. Your own account

**You**, on the Supabase website:

1. Go to "Authentication", "URL Configuration" and put the address of your app under "Site URL".
2. Go to "Authentication", "Users". Click "Add user", "Send invitation", fill in your email address and click "Invite user".
   Open the mail and click the link. You can close the page that opens.
3. Go to "SQL Editor", click "New Query", paste this with your own details and click "Run":

   ```sql
   update public.profiles
   set role = 'coach', platformbeheerder = true, zaakbeheerder = true,
       voornaam = 'Your first name', titel = 'Personal coach'
   where email = lower('you@yourdomain.com');

   update public.zaken set naam = 'Name of your business' where naam = 'Meer Dan Krachttraining';

   select email, role, platformbeheerder from public.profiles;
   ```

   At the bottom you now see your email address with `coach` and `true`. If it says `client`, the address in the command is
   not right: correct it and click "Run" again.
4. Open `https://app.yourdomain.com/coach/login.html`. Fill in only your email address and click "Inloggen met mailcode"
   (log in with a mail code). Fill in the code from your mail and choose a password. If you see "Nieuw wachtwoord" (new
   password) right away, you are already logged in and can skip the code.
5. Scan the QR code with your app for login codes and fill in the 6 digits from that app.

**Claude**

> Step 7. My first name is [name], my title is [title], my business is called [name]. Prepare the SQL from the guide so I can
> paste it. I fill in my email address myself.

**Done when**: you see the page "Klanten" (clients). It is still empty.

### Step 8. A test client first

Do not invite anyone yet. Do everything yourself first, with a made-up name and a second email address of your own. Real
clients come after step 9.

**You**

1. Click "Klant toevoegen" (add client), fill in a first name and your second address, and click "Toevoegen" (add).
2. Open the link on your phone, log in with the code and put the app on your home screen.
3. Go through this list:

   - [ ] The welcome mail arrives, with your name and your address.
   - [ ] The mail with the code arrives within a minute, with a code and not a link.
   - [ ] As a coach you see a weight and a meal that you log on your phone.
   - [ ] A programme you make as a coach shows up for the client under "Training".
   - [ ] A meal photo reaches the coach.
   - [ ] A report is sent and arrives, with your name at the bottom.
   - [ ] There is no MDK left under "More" and in the mails, apart from that one line on your privacy page.
   - [ ] With AI: the assistant has the name you chose and answers a question.

If you want a client to make programmes themselves, open that client and click "Zet om naar Kompas" (switch to Kompas) under
"Kompas". You add a second coach via "Account", "Naar het beheer" (to administration), "Zaken en coaches"
(businesses and coaches), with the button "Nieuwe coach" (new coach).

**Done when**: every box is ticked. You delete your test client on your phone: "More", "Account and data", "Delete account".

### Step 9. Getting privacy in order

You store data about people's health. Strict rules apply to that, and you are responsible for it. This is not legal advice:
have it checked by someone who gives that.

- **Your own privacy policy** (step 5), which says what you store, why, how long, and with whom.
- **A data processing agreement** with every service that handles your clients' data. At
  [Supabase](https://supabase.com/legal/customer-resources/data-processing-addendum), [Vercel](https://vercel.com/legal/dpa)
  (Pro only) and [Anthropic](https://privacy.claude.com/en/articles/7996862-how-do-i-view-and-sign-your-data-processing-addendum-dpa)
  it is part of the terms. Check it with your mail service too.
- **Consent** for the AI: the app asks each client for it. Do not turn on `MDK_VRAAG_FEITEN` without explaining it in your
  privacy policy.
- **Your agreement with the client** and a list of what you process. In the EU, your own data protection authority explains
  this for small businesses. In Belgium that is
  [this guide](https://www.gegevensbeschermingsautoriteit.be/publications/wegwijs-in-de-avg-voor-kmo-s.pdf) (in Dutch).

**Before your first real client**, check three things:

1. Supabase is on the Pro plan, because there are no back-ups on the free plan. On the Supabase website, go to your
   organization, click "Billing", and under "Subscription Plan" click "Change subscription plan".
2. Your own privacy policy is online.
3. You have checked the data processing agreements.

### Step 10. Maintenance

- **Getting a new version**. Ask Claude:

  > Bring the latest version of https://github.com/basedonevidence/logfitness into my copy. Keep my own name, texts and logo.
  > Solve conflicts and explain what changes. Then run `npm ci`, `npm test` and `npm run check`. Do not put anything online yet.

  If everything passes, put the new version in your copy on GitHub, as in step 5. If there is nothing under "Changes", just
  click "Push origin". That way your clients can see the code of your new version. Then run `npx supabase db push` yourself
  and after that `npx vercel@latest deploy --prod`.

  Do not use the "Sync fork" button on GitHub: have Claude bring in the new version, so your own name and texts stay. If
  Claude says that Git is missing, install it from [git-scm.com](https://git-scm.com/downloads) and start Claude again.
- **Back-ups**. On the Pro plan Supabase makes a back-up every day and keeps it for 7 days. On the free plan there are none,
  and a project where little happens for a week is paused.
- **Costs**. Every month, check what you use at Supabase, Vercel, your mail service and Anthropic.

## Route C. Try it on your computer

Everything then runs on your own computer, with made-up clients. That way you see the coach side too, without accounts and
without costs.

1. Get the code: open [LogFitness on GitHub](https://github.com/basedonevidence/logfitness), click "Code" and "Download ZIP",
   and unpack the file.
2. Install [Node.js](https://nodejs.org/en/download) (the version marked "LTS") and
   [Docker Desktop](https://www.docker.com/products/docker-desktop/). Docker Desktop is free for yourself and for a small
   business. Open it and wait until it is running.
3. In the unpacked folder, run the commands from the [README](../README.md#run-it-locally). The test accounts are there too.

With Claude, for which you need a paid plan: open that folder in the tab "Code" and ask "Read the README, start the app
locally, and tell me which address to open and with which test account".

## Costs

Checked on 26 December 2026. Amounts in dollars, without tax. Check them before you pay.

| Service | Free | Paid | Source |
| --- | --- | --- | --- |
| GitHub | Public copies, the publishing step and a small website | Not needed | [actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [websites](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) |
| Supabase | 2 projects, 500 MB database, 1 GB files, 50,000 users a month. Paused after 7 days with little activity, no back-ups | Pro from 25 a month: 8 GB, 100 GB files, back-ups of 7 days, no pause | [prices](https://supabase.com/pricing), [pause](https://supabase.com/docs/guides/platform/free-project-pausing), [back-ups](https://supabase.com/docs/guides/platform/backups) |
| Vercel | For personal use only, at most 100 MB each time you put it online. This app is about 400 MB | Pro 20 a month, with 20 of usage included and at most 1 GB each time | [terms](https://vercel.com/legal/terms), [Pro](https://vercel.com/docs/plans/pro-plan), [limits](https://vercel.com/docs/limits) |
| Resend | 3,000 mails a month, at most 100 a day | 20 a month for 50,000 mails | [prices](https://resend.com/pricing) |
| Brevo | 300 mails a day | From 9 a month for 5,000 mails | [prices](https://www.brevo.com/pricing/) (only checked through a search engine) |
| Claude, as a helper | Explanation in a conversation only | Pro 20 a month. You can stop when everything runs | [prices](https://claude.com/pricing), [requirements](https://code.claude.com/docs/en/setup) |
| Anthropic, for the AI in the app | Nothing | Per use. Our estimate: a meal photo or a question costs less than half a cent, a new programme about 12 cents | [prices](https://platform.claude.com/docs/en/about-claude/pricing) |
| Domain name | Nothing | Differs per provider | |

## If something does not work

| What you see | What is wrong |
| --- | --- |
| "permission denied for table" | Not all files in `supabase/migrations` have been run. Run `npx supabase db push` once more. |
| No mail arrives, or "De mailservice kan je code nu niet versturen" (the mail service cannot send your code now) | Check in your mail service whether it was sent. If it is not there, the details under "SMTP Settings" are not right. Also check the spam folder. |
| "De inlogcode kon niet worden aangevraagd" (the login code could not be requested) in the app, or "Email address ... not authorized" at Supabase | Supabase still uses its own mail: do step 4, point 1. Or "Email" is turned off: check step 4, point 3. |
| The mail holds a link and no code | The text of "Magic link or OTP" has not been changed yet. Do step 4, point 4. |
| "Te veel pogingen" (too many attempts) | Too many codes were asked for. Raise the limit in step 4, point 2. |
| "Dit account heeft geen coachtoegang" (this account has no coach access) when you log in | Your account is not a coach yet. Do step 7, point 3, and check that the email address in the command is right. |
| A link in a mail goes to `app.example.com` | `MDK_APP_URL` is missing or does not start with `https://`. Fill it in and put the app online again. |
| The report or the welcome mail is not sent | One of the settings with `MDK_SMTP_` or `MDK_MAIL_FROM` is missing. |
| The AI is "nog niet beschikbaar" (not available yet) | `ANTHROPIC_API_KEY` is missing, or you did not put the app online again after adding it. |
| The AI is "tijdelijk niet beschikbaar" or "even niet beschikbaar" (not available for now) | Check at [platform.claude.com](https://platform.claude.com) whether your credit ran out, you reached your monthly limit or your key expired. If you chose "Organization" under "Scope", create a new key with a workspace. Fill in a new key at Vercel and put the app online again. |
| The AI knows nothing about the log | `MDK_VRAAG_FEITEN` is not set to `aan`, or you did not put the app online again after adding it. |
| On Windows: an error with `npx.ps1`, or "running scripts is disabled" | Type `npx.cmd` instead of `npx`, and `npm.cmd` instead of `npm`. |
| On Windows some tests fail | This guide has not been walked through on Windows yet. Ask Claude whether the error comes from Windows. If so, you can go on. Tell us in the [issues](https://github.com/basedonevidence/logfitness/issues). |
| The app does not load, and Supabase says "paused" | Your project on the free plan went to sleep. Click "Resume project" in Supabase. |

Still stuck? Give Claude the full error, without keys. Or ask on [Discord](https://discord.gg/RKG8BZE5ep) or in the
[issues](https://github.com/basedonevidence/logfitness/issues).

## What was checked

To be honest: nobody has walked through route A or B from start to finish yet. No new accounts were created for this guide.
This is where things stood on 26 December 2026.

| Step | What was checked |
| --- | --- |
| A | The app itself was tested in Chrome and in Safari's engine, on a computer. Not on a real phone. The steps on GitHub come from their documentation. |
| B1 | The tests run on every change on GitHub (Linux, Node 22) and on a Mac. On the Mac also in a copy with Git's setting for Windows, but not on Windows itself. |
| B2 | All files in `supabase/migrations` were run on an empty database set up like a new Supabase project. That showed that in a new project the app had no access to three tables; `20261226200000_rechten_nieuw_project.sql` solves that. `db push` was also run on an empty test database on a computer. `login` and `link` were not: they need an account. On 31 December `20261231090000_log_inhoud_wacht.sql` was added: on a test database that was up to date, `db push` only added that file and the data stayed the same. |
| B3, B4 | From the documentation of Supabase, Resend and Brevo. Not walked through. |
| B5 | Walked through in a throwaway copy. Claude got the text of step 5 for a made-up business and changed 127 files, 22 of them tests. After that all tests passed. The login screen and the privacy page were looked at in a browser. What was missing in the text and the appendix was added afterwards; the trial was not repeated with that final text. The phone version of route A did not exist yet at that time. The same changes were later put on the code with that version: 13 more lines had to change there, as the appendix says. After that all tests passed, and an imitated new version (step 10) came in without conflicts. |
| B6 | The app was built the way Vercel does it, with made-up settings. Nothing was put on Vercel itself. |
| B7 | The SQL was run on the same database. After that, the database lets you add clients. Logging in was acted out in a browser with an imitation of Supabase. The screens on the Supabase website come from their documentation. |
| B8 | The screens are those of the app, but not tested on an address of their own. |
| C | Walked through with a fresh download and an empty database on 16 December 2026. The current version was not walked through again, and it was never tried on Windows. |

Did you walk through a route? Tell us in the [issues](https://github.com/basedonevidence/logfitness/issues), also if
everything worked right away.

## Appendix: where MDK is in the code

For step 5. Claude can use this list; you do not have to open the files yourself.

**Search widely first.** Search `app/`, `coach/`, `beheer/`, `assets/`, `lib/server/`, `supabase/templates/`, `index.html`,
`manifest.json` and `data/hulp.json` for `MDK`, `Meer Dan Krachttraining` and `PERSONAL COACHING` (in the top bar). The name
is in the title of almost every page, in texts about the MDK'tje and in mails. Leave names of settings (`MDK_MODE`) and
names in the code (`mdktje`, `mdk-wordmark`) as they are: no client sees them. Also leave the name behind `EERSTE_ZAAK` in
`lib/server/report-handler.mjs` as it is: that is how the app sees whether your business has its own name yet.

**A new name is not enough here:**

| What | Where |
| --- | --- |
| Icons and logo | All files in `assets/icons/`. The turning logo is a drawn shape in `assets/ui/logo-vorm.js`. |
| The yellow figure of the AI assistant | A drawing in `assets/ui/mdktje.js`. It is on the home screen, in the chat and on the coach side. Draw a figure of your own or show your logo instead. |
| The first name of the coach | The app fills it in: every client reads the name of their own coach. In `lib/server/vraag-masterprompt.mjs` it says `Max` in that place: leave that as it is. If you put your own first name there before, change it back to `Max`. If you put it in other files too, take over the new version of those files. Do replace `MDK`, there and in `lib/server/vraag-coach.mjs`, with the same name of your business in both: that is how the AI assistant says who can read a copy of the conversations. |
| The slogan "Kleine stappen. Blijvend resultaat." (small steps, lasting results) | `assets/features/client/deelkaart.js`, `assets/features/client/today.js`, `assets/i18n/en-progressie.js` and `assets/i18n/en.js` |
| The name in the app for login codes | `assets/services/tweede-factor-core.js` |
| Skool and the email address | `assets/ui/adressen.js`, `app/login.html`, `data/hulp.json`, `assets/features/client/today.js` and `assets/features/client/more.js`. If you have no group, let that button go to your website. |
| MDK's cookbook | `assets/features/client/kookboek-model.js` and the button in `app/voeding.html`. If you have no cookbook, hide that button. |
| Contact address for Open Food Facts | `lib/server/food-handler.mjs` |
| The mail with the code | `supabase/templates/magic_link.html`, and the subject in `supabase/config.toml`. A test compares them with `docs/inlogmail-tweetalig-2026-11-19.md`: change that along with them. Then paste the text into Supabase again (step 4). |
| The welcome mail | `lib/server/uitleg-mail.mjs` |
| The report and its mail | `lib/server/report-mail.mjs`, `lib/server/report-handler.mjs`, `lib/server/report-draw.mjs`, `lib/server/report-pdf.mjs` and `lib/server/report-model-server.mjs`. After step 7 the name of your business is there by itself, without a logo. You change the slogan "Meer dan krachttraining" here. |
| Company details in a client's download | `lib/server/account-handler.mjs` |
| The approach of the AI assistant | `lib/server/vraag-masterprompt.mjs`: write your own approach here |
| Consent for the AI | `assets/features/client/consent-model.js`, `assets/features/client/kompas-ai-aan.js` and `assets/ui/ai-keuze-eens.js` |
| Privacy | `privacy.html` and `privacy-en.html` name MDK Coaching BV as the controller. Write your own policy. |
| English | `assets/i18n/`: the Dutch text is the key there. If you change a Dutch sentence, change that key as well. |
| The phone version (route A) | `gsm/teksten.js`, `gsm/vervangen.mjs` and `gsm/hulp.json` look for sentences of the app word for word. If you change such a sentence in the app, copy it there too. `npm test` says which rule no longer fits. `tests/gsm-bouw.test.mjs` refuses every real email address: allow the address of your business there. |
| Tests | About 20 test files read these texts, addresses and drawings literally. Change them along until `npm test` passes. |

**Good to know**: the app uses Brussels time.
