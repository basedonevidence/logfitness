# LogFitness

English version: [README.md](README.md).

Een log-app voor training, voeding, metingen en dagelijkse check-ins, met een klantkant, een coachkant en een
AI-assistent. Nederlands en Engels. Gebouwd met gewone HTML, CSS en JavaScript, Supabase en Vercel.

Dit is alleen de broncode. Er zitten geen gebruikers, gegevens, sleutels of toegang tot de app van MDK in. Wil je de app
gewoon voor jezelf? Zet ze [op je telefoon](#op-je-telefoon-zonder-abonnement). Voor een app met een coach en klanten zet
je een eigen databank en eigen hosting op.

## Op je telefoon, zonder abonnement

Je kan LogFitness gewoon voor jezelf gebruiken, op je eigen telefoon. Daar is geen server, geen abonnement en geen
account bij MDK voor nodig. Training, voeding, metingen, progressie en de dagelijkse check-in werken, ook zonder
internet. Wat je logt, blijft op je telefoon, tenzij je zelf de AI aanzet.

![Drie schermen van de telefoonversie: het begin, vandaag en een training](docs/telefoonversie.png)

Je maakt één keer je eigen kopie op GitHub. Dat is gratis en je hoeft niets te installeren of te programmeren. De
website van GitHub is in het Engels: de knoppen staan hier zoals je ze daar ziet.

1. Maak een gratis account op [github.com](https://github.com/signup). Onthoud je gebruikersnaam. Had je al een account met
   een website of een kopie van LogFitness erop, lees dan eerst "Al iets op GitHub staan?" onder deze stappen.
2. Open [deze pagina](https://github.com/basedonevidence/logfitness/fork). Typ bij "Repository name" je gebruikersnaam in
   kleine letters, met `.github.io` erachter. Is je gebruikersnaam `octocat`, dan typ je `octocat.github.io`. Klik op
   "Create fork".
3. Je staat nu op je eigen kopie. **Lees daar verder**: scrol naar beneden, klik op "README.nl.md" en ga daar naar deze
   stap. De links hieronder openen dan de juiste pagina van jouw kopie. Open [Actions](../../actions) en klik op
   "I understand my workflows, go ahead and enable them".
4. Open [Pages](../../settings/pages). Kies bij "Source" voor "GitHub Actions".
5. Open [Phone version](../../actions/workflows/gsm.yml). Klik op "Run workflow" en dan op de groene knop
   "Run workflow". Na enkele minuten zie je een groen vinkje.
6. Open op je telefoon het adres dat je in stap 2 typte. Gebruik Safari op een iPhone en Chrome op een Android-telefoon.
   De app toont hoe je ze op je beginscherm zet. Open ze daarna met het icoon en begin.

Goed om te weten:

- **Al iets op GitHub staan?** Websites van hetzelfde account kunnen aan je gegevens en je sleutel, en een tweede kopie van
  LogFitness laat GitHub niet toe. Maak daarom eerst een gratis
  [organisatie](https://github.com/settings/organizations) met "New organization". Kies die in stap 2 bij "Owner" en typ
  haar naam in plaats van je gebruikersnaam.
- **"404" bij een link uit stap 3, 4 of 5?** Dan lees je nog op onze pagina, of ben je niet aangemeld. Open eerst je eigen
  kopie.
- **Bewaar af en toe een back-up.** Wat je logt, staat enkel op je telefoon. Ga in de app naar "Meer", "Mijn gegevens",
  "Back-up bewaren". Op een nieuwe telefoon kies je op het eerste scherm "Back-up terugzetten".
- **Zet een code op je telefoon.** De app versleutelt je gegevens niet: wie je telefoon kan openen, kan ze lezen. Een eigen
  sleutel voor de AI staat er ook op. Een back-up is een gewoon bestand, zonder wachtwoord. Je sleutel zit daar niet in.
- **Bijwerken**: klik in je kopie op "Sync fork" en "Update branch", en doe stap 5 opnieuw. Open daarna de app, wacht
  even, sluit ze helemaal en open ze opnieuw. Staat ze ook nog open in je browser, sluit dan ook dat tabblad. Wat je
  logde, blijft staan.
- **De AI staat uit.** Ze werkt met je eigen sleutel van Anthropic ("Meer", "AI"). Wat je ze vraagt of toont, gaat dan naar
  Anthropic, in de VS. In de chat en bij advies gaan ook je doelen en je logboek mee. Je betaalt Anthropic voor wat je
  gebruikt.
- Zoek je een merkproduct op of scan je een streepjescode, dan gaat je zoekwoord of die code naar Open Food Facts.
- **Niet in de telefoonversie**: een coach die meekijkt, dezelfde gegevens op twee toestellen, en het kookboek.
- De eerste keer haalt de app ongeveer 35 MB op. Een video laadt pas als je hem bekijkt.
- Je kopie op GitHub is openbaar, maar daar staat enkel de app in. Wat je logt, komt daar nooit terecht.
- Deze weg is voor jezelf. Een coach die de app voor klanten wil, volgt "Online zetten": GitHub laat deze gratis plek
  niet toe voor een zaak.

Nagekeken op 27/12/2026 in Chrome en in de motor van Safari, op een computer. Nog niet op een echte iPhone of
Android-telefoon. De stappen op GitHub komen uit de uitleg van GitHub zelf en zijn nog niet van begin tot einde
doorlopen.

## Wat je nodig hebt

Voor je eigen app met een coach en klanten, of om aan de code te werken:

- Node 22 of nieuwer, npm en Docker Desktop
- voor een versie op internet: een eigen Supabase-project en een eigen Vercel-project
- voor de AI-assistent (niet verplicht): een eigen sleutel van Anthropic

## Lokaal starten

```sh
npm ci
npx supabase start --exclude realtime,imgproxy,studio,edge-runtime,logflare,vector,supavisor
npm run db:configure
npm run db:seed
npm run dev
```

De eerste keer haalt Docker enkele gigabytes op. Open daarna `http://127.0.0.1:4173`. Er is geen echte mail nodig: de
inlogcodes komen aan in Mailpit op `http://127.0.0.1:54324`. De testaccounts zijn verzonnen:

| Rol | E-mailadres | Inlogpagina |
| --- | --- | --- |
| Klant | `alice@mdk.example.test` | `/app/login.html` |
| Klant met Kompas | `kompas@mdk.example.test` | `/app/login.html` |
| Coach | `coach.a@mdk.example.test` | `/coach/login.html` |
| Beheerder | `admin@mdk.example.test` | `/coach/login.html` |

Een coach of beheerder kiest de eerste keer "Inloggen met mailcode", stelt daarna een wachtwoord in en scant een QR-code
met een app voor codes (bv. Google Authenticator of Apple Wachtwoorden).

Draait er al een ander Supabase-project op je computer, stop dat dan eerst: de poorten 54321, 54322 en 54324 moeten vrij
zijn. Meer uitleg: [docs/local-development.md](docs/local-development.md).

De telefoonversie heeft geen Docker en geen databank nodig: `npm ci` en daarna `npm run build:gsm`. Dat zet gewone
bestanden in `dist-gsm/`, klaar voor elk adres met https (niet voor een submap ervan). De code staat in `gsm/` en laat
de app zelf zoals ze is.

Werk je met Claude Code, open dan deze map en vraag: "Lees de README en start de app lokaal."

## Online zetten

1. Maak een Supabase-project en voer de bestanden in `supabase/migrations/` uit, in volgorde.
2. Maak een Vercel-project en zet de omgevingsvariabelen uit `.env.example`, met `MDK_MODE=staging`. De server heeft
   ook `MDK_SUPABASE_SERVICE_ROLE_KEY` nodig. Zet sleutels alleen in Vercel, nooit in de code.
3. Zet in Supabase bij Authentication nieuwe aanmeldingen uit, en zet bij Emails in het sjabloon "Magic Link" de inhoud
   van `supabase/templates/magic_link.html`. Zonder die stap bevat de mail een link in plaats van een code. Stel daar ook
   een eigen mailserver (SMTP) in.
4. Maak je eigen account in Supabase (Authentication, Add user) en maak het beheerder in de SQL Editor:

   ```sql
   update public.profiles set role='admin' where email='jij@example.com';
   ```

   Meld je daarna aan op `/coach/login.html` met "Inloggen met mailcode".
5. Vervang de voorbeeldadressen `app.example.com` en `info@example.com` (het mailadres staat in
   `assets/ui/adressen.js` en `data/hulp.json`), en schrijf een eigen `privacy.html` en `privacy-en.html`. De huidige
   noemen MDK Coaching BV als verantwoordelijke, wat voor jouw installatie niet klopt.
6. Vervang de links naar MDK: het adres van Skool in `assets/ui/adressen.js` en `app/login.html`, en het kookboek in
   `assets/features/client/kookboek-model.js`.

De stappen voor lokaal gebruik zijn nagelopen met een verse download en een lege databank (16/12/2026). De stappen
om de app online te zetten zijn nog niet van begin tot einde getest.

## Wat anders is dan de app van MDK

- **Oefeningen**: de open lijst van 1.615 oefeningen. Bij 1.613 hoort een eigen video van MDK. "Lijkt hierop" werkt
  voor 1.555 ervan; de groepen in `scripts/oefening-families.mjs` zijn gemaakt voor een grotere lijst.
- **Apps**: `ios/` (Swift) en `android/` (Kotlin) zijn de broncode van de iPhone- en Android-app. Voor een eigen app
  heb je een eigen app-nummer, eigen ontwikkelaarsaccounts en je eigen serveradres nodig; het lettertype van de koppen
  is hier Bebas Neue.
- **AI-assistent**: `lib/server/vraag-masterprompt.mjs` bevat een korte voorbeeldtekst. Schrijf daar je eigen aanpak.
- **Kookboek**: `lib/server/kookboek-recepten.mjs` is leeg.
- **Lettertype**: Bebas Neue voor de koppen.

## Controleren

```sh
npm test
npm run check
npm run build
```

De browsertesten vragen eerst `npx playwright install webkit`. Van die testen (`npm run test:browser`) slaagden er 214 van de 221. De zeven andere verwachten een tekening waar nu een
video staat, een oefening die niet in de open lijst zit, of een andere schrijfwijze of telling.

## Meepraten

Vragen, ideeën of iets dat je wilt tonen? Kom bij de community van coaches en ontwikkelaars op Discord:
<https://discord.gg/RKG8BZE5ep>. De voertaal is Engels. Fouten en wensen meld je nog altijd hier bij de issues, zodat ze
niet verloren gaan.

## Licentie: je mag dit gebruiken

Copyright (C) 2026 MDK Personal Coaching.

- **De code** valt onder de GNU Affero General Public License versie 3 ([LICENSE](LICENSE)). Je mag de app gebruiken,
  aanpassen en verspreiden, ook commercieel. Verspreid je een aangepaste versie, of laat je anderen ze via internet
  gebruiken, dan stel je ook jouw broncode beschikbaar onder dezelfde licentie.
- **Het eigen materiaal van MDK** (oefenvideo's, eigen figuren, eigen oefeningen en de voedingslijst) valt onder
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/): gebruiken en aanpassen mag, met vermelding van
  "MDK Personal Coaching" en onder dezelfde licentie.
- **De naam MDK, het logo en het MDK'tje** horen daar niet bij. Gebruik voor je eigen versie een eigen naam en logo.
  Eén uitzondering: zet je de app [op je eigen telefoon](#op-je-telefoon-zonder-abonnement), enkel voor jezelf, dan mag
  je ze laten staan.

Er is geen garantie: je gebruikt de app op eigen verantwoordelijkheid.

Onderdelen van anderen houden hun eigen licentie:

- oefenlijst: [data/OEFENLIJST-BRONNEN.md](data/OEFENLIJST-BRONNEN.md)
- lijntekeningen: [data/exercise-art/ATTRIBUTION.md](data/exercise-art/ATTRIBUTION.md) (CC BY-SA 4.0)
- spierkaart: [data/spierkaart/LICENSE.md](data/spierkaart/LICENSE.md)
- Bebas Neue: [assets/fonts/BEBAS-LICENSE.txt](assets/fonts/BEBAS-LICENSE.txt)
