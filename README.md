# MDK Loggen 2 (openbare versie)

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

Open `http://127.0.0.1:4173`. De testaccounts zijn verzonnen; de inlogcodes komen aan in Mailpit op
`http://127.0.0.1:54324`. Meer uitleg: [docs/local-development.md](docs/local-development.md).

Werk je met Claude Code, open dan deze map en vraag: "Lees de README en start de app lokaal."

## Online zetten

1. Maak een Supabase-project en voer de bestanden in `supabase/migrations/` uit, in volgorde.
2. Maak een Vercel-project en zet de omgevingsvariabelen uit `.env.example`, met `MDK_MODE=staging`. De server heeft
   ook `MDK_SUPABASE_SERVICE_ROLE_KEY` nodig. Zet sleutels alleen in Vercel, nooit in de code.
3. Vervang de voorbeeldadressen `app.example.com` en `info@example.com`, en schrijf een eigen `privacy.html`.

## Wat anders is dan de app van MDK

- **Oefeningen**: de open lijst van 1.615 oefeningen. Bij 1.613 hoort een eigen video van MDK.
- **AI-assistent**: `lib/server/vraag-masterprompt.mjs` bevat een korte voorbeeldtekst. Schrijf daar je eigen aanpak.
- **Kookboek**: `lib/server/kookboek-recepten.mjs` is leeg.
- **Lettertype**: Bebas Neue voor de koppen.

## Controleren

```sh
npm test
npm run check
npm run build
```

Van de browsertesten (`npm run test:browser`) slaagden er 214 van de 221. De zeven andere verwachten een tekening waar nu een
video staat, een oefening die niet in de open lijst zit, of een andere schrijfwijze of telling.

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
