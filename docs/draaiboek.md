# LogFitness zelf opzetten

English version: [setup-guide.md](setup-guide.md).

Dit draaiboek is voor mensen die niet programmeren. Kies één route en volg de stappen van boven naar beneden. Bij elke
stap staat wat jij doet en wat je Claude kan laten doen.

| Route | Voor wie | Wat je nodig hebt | Wat het kost |
| --- | --- | --- | --- |
| [A. Op je eigen telefoon](#route-a-op-je-eigen-telefoon) | Je wil zelf trainen en alles bijhouden | Een telefoon en een gratis account op GitHub | Niets |
| [B. Voor je eigen zaak](#route-b-voor-je-eigen-zaak) | Je bent coach en wil je klanten in de app | Een computer, een eigen domeinnaam en een betaalkaart | Vanaf 20 dollar per maand, 45 dollar met back-ups |
| [C. Uitproberen op je computer](#route-c-uitproberen-op-je-computer) | Je wil eerst rondkijken, ook aan de kant van de coach | Een computer met Docker | Niets |

Prijzen en gratis grenzen zijn nagekeken op 26 december 2026. Ze staan met hun bron bij [Kosten](#kosten). Welke stappen
al echt doorlopen zijn en welke nog niet, lees je bij [Wat is nagelopen](#wat-is-nagelopen).

## Route A. Op je eigen telefoon

De app draait dan volledig op je telefoon. Er is geen server, geen abonnement en geen account bij MDK. Wat je logt,
blijft op je toestel, tenzij je zelf de AI aanzet. Er kijkt ook geen coach mee.

**Jij**: volg de zes stappen in de [README](../README.nl.md), bij "Op je telefoon, zonder abonnement". Je hebt er geen
computer voor nodig.

**Je gegevens zijn niet versleuteld.** De app zet er geen slot op: wie je telefoon kan openen, kan ze lezen. Gebruik je de
AI, dan staat ook je eigen sleutel van Anthropic op je telefoon. Zet dus een code op je telefoon. Raak je je telefoon
kwijt, zet de sleutel dan uit op [platform.claude.com](https://platform.claude.com/keys/api-keys), met "Disable" of "Delete".
Een back-up is een gewoon bestand zonder wachtwoord: bewaar hem waar enkel jij bij kan. Je sleutel zit daar niet in.

**Claude**: loop je vast, dan kan Claude meelezen, ook in de gratis app. Plak dit in een gesprek:

> Ik zet LogFitness op mijn telefoon met de stappen op https://github.com/basedonevidence/logfitness/blob/main/README.nl.md
> (het deel "Op je telefoon, zonder abonnement"). Ik programmeer niet. Ik ben bij stap [nummer] en zie dit: [wat je ziet].
> Wat doe ik nu? Leg het uit in gewone taal, één stap tegelijk.

| Wat je ziet | Wat je doet |
| --- | --- |
| "404" bij een link in stap 3, 4 of 5 | Je leest nog op onze pagina, of je bent niet aangemeld. Open eerst je eigen kopie en ga daar verder. |
| Bij "Phone version" staat geen knop "Run workflow" | Kijk of je aangemeld bent en op je eigen kopie zit. Doe dan stap 3 opnieuw. |
| Een rood kruisje, met "Rename your copy to ..." | De naam van je kopie klopt niet. Ga naar "Settings" (op een telefoon eerst "More"), pas "Repository name" aan tot wat er staat, en doe stap 5 opnieuw. |
| Een rood kruisje bij de eerste stap | "Source" staat nog niet op "GitHub Actions". Doe stap 4 en 5 opnieuw. |
| "404" bij het adres van je app | Wacht enkele minuten. Kijk daarna of je het adres juist typte: `jouwnaam.github.io`. |
| "Open deze pagina in Safari" of "in Chrome" | Je opende de link in een andere app. Kopieer de link en open hem in Safari (iPhone) of Chrome (Android). |

## Route B. Voor je eigen zaak

Je zet je eigen versie van de app online, met je eigen databank. Je klanten melden zich aan met een code die ze per mail
krijgen. Jij ziet wat ze loggen en maakt hun schema's.

Je klanten openen de app in hun browser en zetten ze met een icoon op hun beginscherm. Een eigen app in de App Store of
Google Play staat niet in dit draaiboek: daarvoor heb je ontwikkelaarsaccounts en iemand die programmeert nodig.

### Voor je begint

Leg dit klaar:

- een computer (Mac of Windows)
- een domeinnaam van jezelf, en toegang tot de DNS-instellingen ervan (bij het bedrijf waar je de naam kocht)
- een betaalkaart
- een app die wachtwoorden bewaart
- een app voor aanmeldcodes op je telefoon, zoals Google Authenticator of Apple Wachtwoorden
- de naam van je zaak, een vierkant logo van minstens 512 bij 512 beeldpunten en je contactgegevens

Doe de stappen in deze volgorde. Stap 4 werkt niet zonder stap 3, en stap 7 niet zonder stap 6.

Vijf woorden die terugkomen:

- **Fork**: je eigen kopie van de code op GitHub.
- **Clone**: die kopie op je computer zetten.
- **Terminal**: een venster waarin je een opdracht typt en op Enter drukt.
- **DNS-regel**: een instelling van je domeinnaam. Je zet ze bij het bedrijf waar je de naam kocht.
- **SQL**: een opdracht voor de databank.

### Zo werk je met Claude

Claude kan de opdrachten uitleggen en uitvoeren, teksten aanpassen en fouten oplossen. Je hebt daarvoor de app van Claude
op je computer nodig en een betaald abonnement (vanaf 20 dollar per maand). Met de gratis versie kan Claude enkel
uitleg geven. Zonder Claude kan het ook, want elke opdracht staat hieronder. Voor stap 5 en voor een nieuwe versie (stap 10)
heb je dan iemand nodig die programmeert.

Vier regels:

1. **Typ nooit een wachtwoord of sleutel in het gesprek.** Je vult ze zelf in, op de website of in de Terminal.
2. **Geef Claude geen gegevens van echte klanten.** Test met verzonnen namen.
3. **Laat Claude eerst zeggen wat het gaat doen.** Kies onderaan de stand "Manual": dan keur jij elke stap goed.
4. **Niets gaat online zonder dat jij ja zegt.**

De opdrachten met `npx` typ je in de Terminal van Claude: klik bovenaan op "Terminal", of druk op Ctrl en `` ` ``. Die
staat meteen in de juiste map. Werk je zonder Claude, open de Terminal dan vanuit GitHub Desktop: kies "Repository" en
"Open in Terminal" (op Windows "Open in Command Prompt").

Het opzetten kan enkele dagen duren, want een DNS-regel heeft soms 48 uur nodig. Blijf in hetzelfde gesprek. Begin je toch
een nieuw, plak dan opnieuw het eerste bericht uit stap 1, met als laatste zin bij welke stap je zit.

### Stap 1. Je eigen kopie van de code

**Jij**

1. Maak een account op [github.com](https://github.com/signup) en zet daar aanmelden in twee stappen aan. Maakte je met je
   account al een kopie voor route A? GitHub laat er maar één toe per account. Maak dan een gratis
   [organisatie](https://github.com/settings/organizations) voor je zaak, met "New organization", en kies die in punt 2 bij
   "Owner".
2. Open [deze pagina](https://github.com/basedonevidence/logfitness/fork), kies een naam en klik op "Create fork".
3. Installeer [Node.js](https://nodejs.org/en/download), de versie met "LTS" erbij.
4. Installeer [GitHub Desktop](https://desktop.github.com/) en meld je aan. Kies "File", "Clone Repository", het tabblad
   "GitHub", je kopie, en "Clone". Vraagt het programma hoe je deze kopie gebruikt, kies dan "For my own purposes".
5. Installeer [Claude](https://claude.com/download) en open het tabblad "Code". Kies "Local", dan "Open folder…" en de map van
   je kopie.

Je kopie is openbaar, en dat is de bedoeling: volgens de licentie (AGPL) mogen je klanten de code van jouw versie zien.
Zet er dus nooit sleutels, wachtwoorden of gegevens van klanten in.

**Claude**: plak dit als eerste bericht.

> Ik ben coach en programmeer niet. Ik zet LogFitness op voor mijn eigen zaak. Lees docs/draaiboek.md, route B, en help
> me stap voor stap. Zeg telkens eerst wat je gaat doen en wat ik zelf moet doen, in gewone taal. Vraag me nooit een
> wachtwoord of sleutel in dit gesprek, maar zeg waar ik die zelf invul. Lees geen .env-bestanden. Zet niets online en
> verander niets bij Supabase of Vercel zonder dat ik ja zeg. Doe nu stap 1: kijk of Node werkt en voer `npm ci`,
> `npm test` en `npm run check` uit.

Zonder Claude typ je `npm ci`, `npm test` en `npm run check` zelf in de Terminal, één voor één.

**Klaar als**: alle testen slagen. Onderaan `npm test` staat dan `fail 0`.

### Stap 2. De databank

Je gegevens staan bij Supabase.

**Jij**

1. Maak een account op [supabase.com](https://supabase.com) en daarna een nieuw project op
   [database.new](https://database.new/).
2. Kies als regio een plek in de Europese Unie, bijvoorbeeld "West EU (Ireland)". Dat kan je later niet meer wijzigen. De
   app zelf draait bij Vercel ook in Ierland, dus dat is het snelst. Londen en Zürich liggen niet in de Europese Unie.
3. Laat een sterk wachtwoord maken voor de databank en bewaar het in je wachtwoord-app.
4. Zoek de code van je project: in de adresbalk staat `supabase.com/dashboard/project/` met daarachter 20 letters.
5. Typ deze opdrachten één voor één in de Terminal, met jouw code. Druk telkens op Enter en wacht tot de opdracht klaar is.

   ```sh
   npx supabase login
   npx supabase link --project-ref JOUWPROJECTCODE
   npx supabase db push --dry-run
   npx supabase db push
   ```

   Bij de eerste druk je nog eens op Enter. Je browser gaat open: meld je aan, en typ de code die je daar krijgt in de
   Terminal. De derde toont enkel wat er zou gebeuren: een lijst met bestanden. Zie je enkel "Remote database is up to
   date", dan staat je Terminal in de verkeerde map. De vierde maakt alle tabellen aan en vraagt eerst of dat mag: kies
   "Yes" en druk op Enter.

**Claude**

> Stap 2. Ik typ de opdrachten zelf in de Terminal. Lees mee en leg uit wat ik zie. Kijk na de derde opdracht of alle
> bestanden uit supabase/migrations in de lijst staan.

**Klaar als**: je `npx supabase db push` nog eens uitvoert en er niets meer te doen is.

### Stap 3. Mail versturen

Je klanten melden zich aan met een code per mail. Supabase stuurt zelf hoogstens 2 mails per uur, en enkel naar mensen van
je eigen team. Je hebt dus een maildienst nodig. Twee die goed passen:

| | Brevo | Resend |
| --- | --- | --- |
| Gratis | 300 mails per dag | 3.000 mails per maand, hoogstens 100 per dag |
| Waar de gegevens staan | Europese Unie (hun privacybeleid noemt ook de VS en India) | Verenigde Staten |
| Server | `smtp-relay.brevo.com` | `smtp.resend.com` |
| Poort | `465` | `465` |
| Gebruikersnaam | wat bij "Login" staat | `resend` |
| Wachtwoord | een SMTP-sleutel: "Settings", "SMTP & API", "SMTP", "Generate SMTP key" | een API-sleutel |

**Jij**

1. Maak een account bij een van de twee en voeg je domeinnaam toe.
2. Je krijgt enkele DNS-regels te zien. Zet die bij het bedrijf waar je je domeinnaam kocht. Raak de regels die er al staan
   niet aan. Het kan tot 48 uur duren voor ze werken.
3. Maak de sleutel en bewaar hem in je wachtwoord-app.
4. Koos je Brevo, maak daar dan ook een afzender aan zodra je domein goedgekeurd is, bijvoorbeeld `app@jouwdomein.be`.

**Claude**: DNS-regels zijn niet geheim, dus die mag je plakken. De sleutel niet.

> Stap 3. Dit zijn de DNS-regels die ik moet toevoegen: [plak ze]. Mijn domeinnaam staat bij [naam van het bedrijf]. Zeg
> per regel wat ik in welk vak invul.

**Klaar als**: de maildienst zegt dat je domein goedgekeurd is ("verified" of "authenticated").

### Stap 4. Het aanmelden instellen

Dit doe je op de website van Supabase, in deze volgorde. Een nieuw project op het gratis plan laat je de mail pas
aanpassen als je een eigen maildienst hebt ingesteld.

**Jij**

1. Ga naar "Authentication", "Emails", "SMTP Settings" en zet "Enable custom SMTP" aan. Vul als afzender de naam van je
   zaak in, met een adres dat eindigt op je domeinnaam uit stap 3, bijvoorbeeld `app@jouwdomein.be`. Vul daarna de server,
   de poort, de gebruikersnaam en het wachtwoord uit stap 3 in. Bewaar.
2. Ga naar "Authentication", "Rate Limits". Er staat nu 30 mails per uur. Verhoog dat als er veel klanten tegelijk
   beginnen.
3. Ga naar "Authentication", "Sign In / Providers". Zet "Allow new users to sign up" uit: enkel jij voegt mensen toe. Laat
   "Email" zelf aan staan.
4. Ga naar "Authentication", "Email Templates", "Magic link or OTP". Vervang het onderwerp en de tekst door wat Claude je
   geeft. Zonder deze stap krijgen je klanten een link in plaats van een code.

**Claude**

> Stap 4. Mijn zaak heet [naam]. Pas supabase/templates/magic_link.html aan met die naam en laat `{{ .Token }}` staan. Toon
> me daarna de volledige tekst en het onderwerp, zodat ik ze in Supabase kan plakken.

**Klaar als**: alle vier de instellingen bewaard zijn. Of de mail aankomt, zie je in stap 7.

### Stap 5. Je eigen naam, teksten en logo

De naam MDK, het logo en het MDK'tje (het gele figuurtje van de AI-hulp) horen niet bij de licentie. Je klanten moeten jouw
naam en jouw privacytekst zien.

**Jij**: geef Claude je gegevens en je logo, en lees na wat het maakt.

**Claude**

> Stap 5. Mijn zaak heet [naam van je zaak], mijn mailadres voor klanten is [adres], mijn website is [adres]. Mijn logo
> staat in [map en bestand, bijvoorbeeld Downloads/logo.png]. De AI-hulp heet [naam die je kiest].
>
> Vraag me eerst wat je nog niet weet: welke maildienst ik gebruik, of ik een groep heb zoals Skool, of ik een kookboek
> heb, mijn slagzin, mijn kleuren, en hoe de AI-hulp mijn klanten moet coachen. Verzin niets.
>
> Vervang daarna alles van MDK dat een klant of coach te zien krijgt, volgens de bijlage onderaan docs/draaiboek.md. Ook
> het draaiende logo op het inlogscherm en het gele figuurtje van de AI-hulp.
>
> Schrijf een privacy.html en privacy-en.html voor mijn zaak, met [bedrijfsnaam, adres, ondernemingsnummer] als
> verantwoordelijke en met een link naar mijn eigen kopie van de code op GitHub. Zet er onderaan deze regel bij, want de
> licentie vraagt dat: "Oefenvideo's, figuren, voedingslijst en een deel van de oefeningen: MDK Personal Coaching,
> CC BY-SA 4.0", met een link naar https://creativecommons.org/licenses/by-sa/4.0/.
>
> Pas de testen aan die op teksten van MDK rekenen, en voer daarna `npm test` en `npm run check` uit. Zoek tot slot of er,
> buiten die ene regel, nog ergens MDK staat dat een klant kan zien.

Dit is de grootste stap: in onze proef wijzigde Claude 127 bestanden.

Zet de wijzigingen daarna in je kopie op GitHub. In GitHub Desktop: tabblad "Changes", typ bij "Summary" wat je deed, klik
op "Commit to main" en dan op "Push origin".

**Klaar als**: de testen slagen en jij de privacytekst hebt nagelezen. Hoe het eruitziet, bekijk je na stap 6 op je telefoon.

### Stap 6. Online zetten

De app komt bij Vercel te staan. Voor een zaak heb je daar het plan Pro nodig: het gratis plan is enkel voor persoonlijk
gebruik, heeft geen verwerkersovereenkomst, en deze app is er te groot voor.

**Jij**

1. Maak een account op [vercel.com](https://vercel.com/signup). Ga naar "Settings", "Billing" en klik op "Upgrade".
2. Typ in de Terminal:

   ```sh
   npx vercel@latest login
   npx vercel@latest link
   ```

   Vraagt de eerste opdracht of het programma van Vercel opgehaald mag worden, typ dan `y`. Kies daarna je team en "Create a
   new project", geef een naam, en antwoord nee op de vraag of je de instellingen wil aanpassen.
3. Open je project op de website van Vercel en ga naar "Environment Variables". Voeg deze toe. Kies "Secret" voor
   wachtwoorden en sleutels, en "Config" voor de rest.

   | Naam | Wat je invult |
   | --- | --- |
   | `MDK_MODE` | typ precies `staging`. Zo heet het ook voor je echte app |
   | `MDK_SUPABASE_URL` | Supabase, knop "Connect": de URL van je project |
   | `MDK_SUPABASE_PUBLISHABLE_KEY` | Supabase, "Settings", "API Keys": de sleutel die begint met `sb_publishable_` |
   | `MDK_SUPABASE_SERVICE_ROLE_KEY` | Op dezelfde plaats: de sleutel die begint met `sb_secret_`. **Secret** |
   | `MDK_APP_URL` | het adres van je app, bijvoorbeeld `https://app.jouwdomein.be` |
   | `MDK_SMTP_HOST` | de server uit stap 3 |
   | `MDK_SMTP_PORT` | `465` |
   | `MDK_SMTP_USER` | de gebruikersnaam uit stap 3 |
   | `MDK_SMTP_PASS` | de sleutel uit stap 3. **Secret** |
   | `MDK_MAIL_FROM` | `Naam van je zaak <app@jouwdomein.be>` |
   | `MDK_MAIL_REPLY_TO` | een reserveadres voor antwoorden. Meestal gaat een antwoord naar de coach die de mail verstuurde |
   | `CRON_SECRET` | een willekeurige tekst van minstens 16 tekens uit je wachtwoord-app. **Secret** |
   | `ANONIMISEREN` | `aan`: wie zich twee jaar niet aanmeldt en niets logt, wordt anoniem gemaakt |

   Wil je de AI-functies, voeg dan ook deze toe. Je betaalt Anthropic per gebruik.

   | Naam | Wat je invult |
   | --- | --- |
   | `ANTHROPIC_API_KEY` | een sleutel van [platform.claude.com](https://platform.claude.com/keys/api-keys). **Secret**. Kies bij "Scope" een workspace, zoals "Default", en niet "Organization". Kies bij "Expires" voor "Never", of noteer de datum: daarna stopt de AI tot je een nieuwe sleutel invult. Koop er ook wat tegoed en stel bij "Spend limits" een maandgrens in. |
   | `MDK_VRAAG_FEITEN` | `aan`, als de AI het logboek mag gebruiken van klanten die daar zelf toestemming voor geven |
   | `MDK_VRAAG_KOPIE` | `uit`, tenzij je een kopie van de gesprekken met de AI wil bewaren, zonder de naam van de klant. Je klant moet dat dan apart toestaan. |

4. Zet de app online:

   ```sh
   npx vercel@latest deploy --prod
   ```

5. Ga naar "Settings", "Domains", klik op "Add Existing" en vul het adres in, bijvoorbeeld `app.jouwdomein.be`. Vercel toont
   één DNS-regel. Zet die bij je domeinnaam, zoals in stap 3.

**Claude**

> Stap 6. Leg uit wat ik bij elke vraag van Vercel kies. Kijk na of ik geen naam vergat in de lijst van instellingen, maar
> vraag nooit naar een waarde. Lukt het online zetten niet, lees dan de foutmelding en zeg wat ik moet doen.

Wijzig je later een instelling, voer dan de opdracht van punt 4 opnieuw uit. Eerder werkt ze niet.

**Klaar als**: je op `https://app.jouwdomein.be` het aanmeldscherm ziet met jouw naam.

### Stap 7. Je eigen account

**Jij**, op de website van Supabase:

1. Ga naar "Authentication", "URL Configuration" en zet bij "Site URL" het adres van je app.
2. Ga naar "Authentication", "Users". Klik op "Add user", "Send invitation", vul je mailadres in en klik op "Invite
   user". Open de mail en klik op de link. De pagina die opengaat, mag je sluiten.
3. Ga naar "SQL Editor", klik op "New Query", plak dit met jouw gegevens en klik op "Run":

   ```sql
   update public.profiles
   set role = 'coach', platformbeheerder = true, zaakbeheerder = true,
       voornaam = 'Jouw voornaam', titel = 'Personal coach'
   where email = lower('jij@jouwdomein.be');

   update public.zaken set naam = 'Naam van je zaak' where naam = 'Meer Dan Krachttraining';

   select email, role, platformbeheerder from public.profiles;
   ```

   Onderaan zie je nu je mailadres met `coach` en `true`. Staat er `client`, dan klopt het adres in de opdracht niet:
   verbeter het en klik opnieuw op "Run".
4. Open `https://app.jouwdomein.be/coach/login.html`. Vul enkel je mailadres in en klik op "Inloggen met mailcode". Vul de
   code uit je mail in en kies een wachtwoord. Zie je meteen "Nieuw wachtwoord", dan ben je al aangemeld en sla je de code
   over.
5. Scan de QR-code met je app voor aanmeldcodes en vul de 6 cijfers uit die app in.

**Claude**

> Stap 7. Mijn voornaam is [naam], mijn titel is [titel], mijn zaak heet [naam]. Maak de SQL uit het draaiboek klaar om te
> plakken. Mijn mailadres vul ik zelf in.

**Klaar als**: je de pagina "Klanten" ziet. Ze is nog leeg.

### Stap 8. Eerst een proefklant

Nodig nog niemand uit. Doe eerst alles zelf, met een verzonnen naam en een tweede mailadres van jezelf. Echte klanten
komen pas na stap 9.

**Jij**

1. Klik op "Klant toevoegen", vul een voornaam en je tweede adres in, en klik op "Toevoegen".
2. Open de link op je telefoon, meld je aan met de code en zet de app op je beginscherm.
3. Loop dit lijstje af:

   - [ ] De uitlegmail komt aan, met jouw naam en jouw adres.
   - [ ] De mail met de code komt aan binnen de minuut, met een code en geen link.
   - [ ] Een gewicht en een maaltijd die je op je telefoon logt, zie je als coach.
   - [ ] Een schema dat je als coach maakt, staat bij de klant onder "Training".
   - [ ] Een maaltijdfoto komt aan bij de coach.
   - [ ] Een rapport vertrekt en komt aan, met jouw naam eronder.
   - [ ] Onder "Meer" en in de mails staat nergens nog MDK, behalve die ene regel op je privacypagina.
   - [ ] Met AI: de AI-hulp heeft de naam die jij koos en antwoordt op een vraag.

Wil je dat een klant zelf schema's maakt, open dan die klant en klik bij "Kompas" op "Zet om naar Kompas". Een tweede coach
voeg je toe via "Account", "Naar het beheer", "Zaken en coaches", met de knop "Nieuwe coach".

**Klaar als**: elk vakje klopt. Je proefklant wis je op je telefoon: "Meer", "Account en gegevens", "Account verwijderen".

### Stap 9. Privacy in orde brengen

Je bewaart gegevens over de gezondheid van mensen. Daar gelden strenge regels voor, en jij bent er verantwoordelijk voor. Dit
is geen juridisch advies: laat het nakijken door iemand die dat wel geeft.

- **Je eigen privacytekst** (stap 5), die zegt wat je bewaart, waarom, hoe lang, en bij wie.
- **Een verwerkersovereenkomst** met elke dienst die gegevens van je klanten verwerkt. Bij
  [Supabase](https://supabase.com/legal/customer-resources/data-processing-addendum), [Vercel](https://vercel.com/legal/dpa)
  (enkel Pro) en [Anthropic](https://privacy.claude.com/en/articles/7996862-how-do-i-view-and-sign-your-data-processing-addendum-dpa)
  hoort die bij de voorwaarden. Kijk ze ook na bij je maildienst.
- **Toestemming** voor de AI vraagt de app aan elke klant zelf. Zet `MDK_VRAAG_FEITEN` niet aan zonder dat je dit in je
  privacytekst uitlegt.
- **Je overeenkomst met de klant** en een lijst van wat je verwerkt. De
  [wegwijzer van de Gegevensbeschermingsautoriteit](https://www.gegevensbeschermingsautoriteit.be/publications/wegwijs-in-de-avg-voor-kmo-s.pdf)
  legt dat uit voor kleine zaken in België.

**Voor je eerste echte klant** kijk je drie dingen na:

1. Supabase staat op het plan Pro, want op het gratis plan zijn er geen back-ups. Ga op de website van Supabase naar je
   organisatie, klik op "Billing" en bij "Subscription Plan" op "Change subscription plan".
2. Je eigen privacytekst staat online.
3. De verwerkersovereenkomsten zijn nagekeken.

### Stap 10. Onderhoud

- **Een nieuwe versie binnenhalen**. Vraag Claude:

  > Haal de nieuwste versie van https://github.com/basedonevidence/logfitness binnen in mijn kopie. Laat mijn eigen naam,
  > teksten en logo staan. Los botsingen op en leg uit wat er verandert. Voer daarna `npm ci`, `npm test` en
  > `npm run check` uit. Zet nog niets online.

  Slaagt alles, zet de nieuwe versie dan in je kopie op GitHub, zoals in stap 5. Staat er niets bij "Changes", klik dan
  enkel op "Push origin". Zo kunnen je klanten de code van je nieuwe versie zien. Voer daarna zelf `npx supabase db push`
  uit en dan `npx vercel@latest deploy --prod`.

  Gebruik de knop "Sync fork" op GitHub niet: laat Claude de nieuwe versie binnenhalen, dan blijven je eigen naam en
  teksten staan. Zegt Claude dat Git ontbreekt, installeer het dan via [git-scm.com](https://git-scm.com/downloads) en
  start Claude opnieuw.
- **Back-ups**. Supabase bewaart op het plan Pro elke dag een back-up, 7 dagen lang. Op het gratis plan zijn er geen, en een
  project waar een week weinig gebeurt, wordt daar gepauzeerd.
- **Kosten**. Kijk elke maand bij Supabase, Vercel, je maildienst en Anthropic wat je verbruikt.

## Route C. Uitproberen op je computer

Je draait dan alles op je eigen computer, met verzonnen klanten. Zo zie je ook de kant van de coach, zonder accounts en
zonder kosten.

1. Haal de code op: open [LogFitness op GitHub](https://github.com/basedonevidence/logfitness), klik op "Code" en
   "Download ZIP", en pak het bestand uit.
2. Installeer [Node.js](https://nodejs.org/en/download) (de versie met "LTS" erbij) en
   [Docker Desktop](https://www.docker.com/products/docker-desktop/). Docker Desktop is gratis voor jezelf en voor een
   kleine zaak. Open het en wacht tot het draait.
3. Voer in de uitgepakte map de opdrachten uit de [README](../README.nl.md#lokaal-starten) uit. De testaccounts staan er ook.

Met Claude, waarvoor je een betaald abonnement nodig hebt: open die map in het tabblad "Code" en vraag "Lees de README, start
de app lokaal, en zeg me welk adres ik open en met welk testaccount".

## Kosten

Nagekeken op 26 december 2026. Bedragen in dollar, zonder btw. Kijk ze na voor je betaalt.

| Dienst | Gratis | Betaald | Bron |
| --- | --- | --- | --- |
| GitHub | Openbare kopieën, de publicatiestap en een kleine website | Niet nodig | [acties](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [websites](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) |
| Supabase | 2 projecten, 500 MB databank, 1 GB bestanden, 50.000 gebruikers per maand. Pauze na 7 dagen met weinig activiteit, geen back-ups | Pro vanaf 25 per maand: 8 GB, 100 GB bestanden, back-ups van 7 dagen, geen pauze | [prijzen](https://supabase.com/pricing), [pauze](https://supabase.com/docs/guides/platform/free-project-pausing), [back-ups](https://supabase.com/docs/guides/platform/backups) |
| Vercel | Enkel voor persoonlijk gebruik, hoogstens 100 MB per keer online zetten. Deze app is ongeveer 400 MB | Pro 20 per maand, met 20 aan verbruik inbegrepen en hoogstens 1 GB per keer | [voorwaarden](https://vercel.com/legal/terms), [Pro](https://vercel.com/docs/plans/pro-plan), [grenzen](https://vercel.com/docs/limits) |
| Resend | 3.000 mails per maand, hoogstens 100 per dag | 20 per maand voor 50.000 mails | [prijzen](https://resend.com/pricing) |
| Brevo | 300 mails per dag | Vanaf 9 per maand voor 5.000 mails | [prijzen](https://www.brevo.com/pricing/) (enkel via een zoekmachine nagekeken) |
| Claude, als hulp | Enkel uitleg in een gesprek | Pro 20 per maand. Je kan stoppen als alles draait | [prijzen](https://claude.com/pricing), [vereisten](https://code.claude.com/docs/en/setup) |
| Anthropic, voor de AI in de app | Niets | Per gebruik. Onze schatting: een maaltijdfoto of een vraag kost minder dan een halve cent, een nieuw schema ongeveer 12 cent | [prijzen](https://platform.claude.com/docs/en/about-claude/pricing) |
| Domeinnaam | Niets | Verschilt per aanbieder | |

## Als iets niet lukt

| Wat je ziet | Wat er scheelt |
| --- | --- |
| "permission denied for table" | Niet alle bestanden uit `supabase/migrations` zijn uitgevoerd. Voer `npx supabase db push` nog eens uit. |
| Er komt geen mail, of "De mailservice kan je code nu niet versturen" | Kijk in je maildienst of ze vertrok. Staat ze er niet, dan kloppen de gegevens bij "SMTP Settings" niet. Kijk ook bij ongewenste mail. |
| "De inlogcode kon niet worden aangevraagd" in de app, of "Email address ... not authorized" bij Supabase | Supabase gebruikt nog zijn eigen mail: doe stap 4, punt 1. Of "Email" staat uit: kijk stap 4, punt 3 na. |
| De mail bevat een link en geen code | De tekst van "Magic link or OTP" is nog niet aangepast. Doe stap 4, punt 4. |
| "Te veel pogingen. Wacht even" | Er zijn te veel codes gevraagd. Verhoog de grens in stap 4, punt 2. |
| "Dit account heeft geen coachtoegang" bij het aanmelden | Je account is nog geen coach. Doe stap 7, punt 3, en kijk of het mailadres in de opdracht juist is. |
| Een link in een mail gaat naar `app.example.com` | `MDK_APP_URL` ontbreekt of begint niet met `https://`. Vul hem in en zet de app opnieuw online. |
| Het rapport of de uitlegmail vertrekt niet | Een van de instellingen met `MDK_SMTP_` of `MDK_MAIL_FROM` ontbreekt. |
| De AI is "nog niet beschikbaar" | `ANTHROPIC_API_KEY` ontbreekt, of je zette de app daarna niet opnieuw online. |
| De AI is "tijdelijk niet beschikbaar" of "even niet beschikbaar" | Kijk op [platform.claude.com](https://platform.claude.com) of je tegoed op is, je maandgrens bereikt is of je sleutel vervallen is. Koos je bij "Scope" voor "Organization", maak dan een nieuwe sleutel met een workspace. Vul een nieuwe sleutel in bij Vercel en zet de app opnieuw online. |
| De AI weet niets over het logboek | `MDK_VRAAG_FEITEN` staat niet op `aan`, of je zette de app daarna niet opnieuw online. |
| Op Windows: een fout met `npx.ps1`, of "running scripts is disabled" | Typ `npx.cmd` in plaats van `npx`, en `npm.cmd` in plaats van `npm`. |
| Op Windows falen er testen | Dit draaiboek is nog niet op Windows nagelopen. Vraag Claude of de fout bij Windows hoort. Zo ja, dan mag je verder. Meld het bij de [issues](https://github.com/basedonevidence/logfitness/issues). |
| De app laadt niet, en Supabase zegt "paused" | Je project op het gratis plan sliep in. Klik in Supabase op "Resume project". |

Blijf je vastzitten? Geef Claude de volledige foutmelding, zonder sleutels. Of stel je vraag op
[Discord](https://discord.gg/RKG8BZE5ep) of bij de [issues](https://github.com/basedonevidence/logfitness/issues).

## Wat is nagelopen

Eerlijk gezegd: niemand heeft route A of B al van begin tot einde doorlopen. Voor dit draaiboek zijn geen nieuwe accounts
gemaakt. Dit is de stand op 26 december 2026.

| Stap | Wat er nagekeken is |
| --- | --- |
| A | De app zelf is getest in Chrome en in de motor van Safari, op een computer. Niet op een echte telefoon. De stappen op GitHub komen uit hun handleiding. |
| B1 | De testen lopen bij elke wijziging op GitHub (Linux, Node 22) en op een Mac. Op de Mac ook in een kopie met de instelling van Git voor Windows, maar niet op Windows zelf. |
| B2 | Alle bestanden uit `supabase/migrations` zijn uitgevoerd op een lege databank die ingesteld was zoals een nieuw Supabase-project. Zo kwam aan het licht dat drie tabellen in een nieuw project geen rechten kregen; `20261226200000_rechten_nieuw_project.sql` lost dat op. `db push` is ook uitgevoerd op een lege proefdatabank op een computer. `login` en `link` niet: daar is een account voor nodig. Op 31 december kwam `20261231090000_log_inhoud_wacht.sql` erbij: op een proefdatabank die al bij was, voegde `db push` enkel dat bestand toe en bleven de gegevens gelijk. |
| B3, B4 | Uit de handleidingen van Supabase, Resend en Brevo. Niet doorlopen. |
| B5 | Doorlopen in een wegwerpkopie. Claude kreeg de opdracht van stap 5 voor een verzonnen zaak en wijzigde 127 bestanden, waarvan 22 testen. Daarna slaagden alle testen. Het inlogscherm en de privacypagina zijn in een browser bekeken. Wat in de opdracht en de bijlage ontbrak, is daarna toegevoegd; met die laatste tekst is de proef niet herhaald. De telefoonversie van route A was er toen nog niet. Dezelfde wijzigingen zijn later op de code met die versie gezet: daar moesten nog 13 regels mee veranderen, zoals de bijlage zegt. Daarna slaagden alle testen, en kwam een nagebootste nieuwe versie (stap 10) er zonder botsing bij. |
| B6 | De app is gebouwd zoals Vercel dat doet, met verzonnen instellingen. Bij Vercel zelf is niets gezet. |
| B7 | De SQL is uitgevoerd op dezelfde databank. Daarna laat de databank je klanten toevoegen. Het aanmelden is nagespeeld in een browser met een nagebootste Supabase. De schermen op de website van Supabase komen uit hun handleiding. |
| B8 | De schermen zijn die van de app, maar niet op een eigen adres getest. |
| C | Doorlopen met een verse download en een lege databank op 16 december 2026. De versie van nu is zo niet opnieuw nagelopen, en op Windows is het nooit geprobeerd. |

Heb jij een route doorlopen? Laat het weten bij de [issues](https://github.com/basedonevidence/logfitness/issues), ook als
alles meteen lukte.

## Bijlage: waar MDK in de code staat

Voor stap 5. Claude kan deze lijst gebruiken; je hoeft de bestanden zelf niet te openen.

**Zoek eerst breed.** Doorzoek `app/`, `coach/`, `beheer/`, `assets/`, `lib/server/`, `supabase/templates/`, `index.html`,
`manifest.json` en `data/hulp.json` op `MDK`, `Meer Dan Krachttraining` en `PERSONAL COACHING` (in de bovenbalk). De naam
staat in de titel van bijna elke pagina, in teksten over het MDK'tje en in mails. Namen van instellingen (`MDK_MODE`) en
namen in de code (`mdktje`, `mdk-wordmark`) laat je staan: geen klant ziet ze. Laat ook de naam achter `EERSTE_ZAAK` in
`lib/server/report-handler.mjs` staan: daaraan ziet de app of je zaak al een eigen naam heeft.

**Hier is meer nodig dan een andere naam:**

| Wat | Waar |
| --- | --- |
| Iconen en logo | Alle bestanden in `assets/icons/`. Het draaiende logo is een getekende vorm in `assets/ui/logo-vorm.js`. |
| Het gele figuurtje van de AI-hulp | Een tekening in `assets/ui/mdktje.js`. Ze staat op het beginscherm, in de chat en bij de coach. Teken een eigen figuurtje of toon je logo in de plaats. |
| De voornaam van de coach | Die zet de app zelf in: elke klant leest de naam van zijn eigen coach. In `lib/server/vraag-masterprompt.mjs` staat op die plaats `Max`: laat dat staan. Zette je daar vroeger je eigen voornaam, maak er dan weer `Max` van. Zette je ze ook in andere bestanden, neem daar dan de nieuwe versie over. `MDK` vervang je wel, daar en in `lib/server/vraag-coach.mjs`, in beide door dezelfde naam van je zaak: zo zegt de AI-hulp wie een kopie van de gesprekken kan lezen. |
| De slagzin "Kleine stappen. Blijvend resultaat." | `assets/features/client/deelkaart.js`, `assets/features/client/today.js`, `assets/i18n/en-progressie.js` en `assets/i18n/en.js` |
| Naam in de app voor aanmeldcodes | `assets/services/tweede-factor-core.js` |
| Skool en het mailadres | `assets/ui/adressen.js`, `app/login.html`, `data/hulp.json`, `assets/features/client/today.js` en `assets/features/client/more.js`. Heb je geen groep, laat die knop dan naar je website gaan. |
| Het kookboek van MDK | `assets/features/client/kookboek-model.js` en de knop in `app/voeding.html`. Heb je geen kookboek, verberg dan die knop. |
| Contactadres voor Open Food Facts | `lib/server/food-handler.mjs` |
| De mail met de code | `supabase/templates/magic_link.html`, en het onderwerp in `supabase/config.toml`. Een test vergelijkt ze met `docs/inlogmail-tweetalig-2026-11-19.md`: pas dat mee aan. Plak de tekst daarna opnieuw in Supabase (stap 4). |
| De uitlegmail | `lib/server/uitleg-mail.mjs` |
| Het rapport en de mail erbij | `lib/server/report-mail.mjs`, `lib/server/report-handler.mjs`, `lib/server/report-draw.mjs`, `lib/server/report-pdf.mjs` en `lib/server/report-model-server.mjs`. Na stap 7 staat de naam van je zaak er vanzelf in, zonder logo. De slagzin "Meer dan krachttraining" pas je hier aan. |
| Bedrijfsgegevens in de download van een klant | `lib/server/account-handler.mjs` |
| De aanpak van de AI-hulp | `lib/server/vraag-masterprompt.mjs`: schrijf hier je eigen aanpak |
| Toestemming voor de AI | `assets/features/client/consent-model.js`, `assets/features/client/kompas-ai-aan.js` en `assets/ui/ai-keuze-eens.js` |
| Privacy | `privacy.html` en `privacy-en.html` noemen MDK Coaching BV als verantwoordelijke. Schrijf je eigen tekst. |
| Engels | `assets/i18n/`: de Nederlandse tekst is daar de sleutel. Pas je een Nederlandse zin aan, pas dan ook die sleutel aan. |
| De telefoonversie (route A) | `gsm/teksten.js`, `gsm/vervangen.mjs` en `gsm/hulp.json` zoeken zinnen uit de app letterlijk. Pas je zo'n zin in de app aan, neem hem daar dan ook over. `npm test` zegt welke regel niet meer past. `tests/gsm-bouw.test.mjs` weigert elk echt mailadres: laat daar het adres van je zaak toe. |
| Testen | Ongeveer 20 testbestanden lezen deze teksten, adressen en tekeningen letterlijk. Pas ze mee aan tot `npm test` slaagt. |

**Goed om te weten**: de app rekent met de tijd van Brussel.
