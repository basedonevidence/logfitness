# LogFitness

English version: [README.md](README.md).

Een log-app voor training, voeding, metingen en dagelijkse check-ins, met een klantkant, een coachkant en een
AI-assistent. Nederlands en Engels. Gebouwd met gewone HTML, CSS en JavaScript, Supabase en Vercel.

Dit is alleen de broncode. Er zitten geen gebruikers, gegevens, sleutels of toegang tot de app van MDK in. Wie de app
wil gebruiken, zet een eigen databank en eigen hosting op.

## Wat je nodig hebt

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

Er is geen garantie: je gebruikt de app op eigen verantwoordelijkheid.

Onderdelen van anderen houden hun eigen licentie:

- oefenlijst: [data/OEFENLIJST-BRONNEN.md](data/OEFENLIJST-BRONNEN.md)
- lijntekeningen: [data/exercise-art/ATTRIBUTION.md](data/exercise-art/ATTRIBUTION.md) (CC BY-SA 4.0)
- spierkaart: [data/spierkaart/LICENSE.md](data/spierkaart/LICENSE.md)
- Bebas Neue: [assets/fonts/BEBAS-LICENSE.txt](assets/fonts/BEBAS-LICENSE.txt)
