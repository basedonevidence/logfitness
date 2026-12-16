# De inlogmail in de taal van de klant (19 november 2026)

De klant meldt zich aan met een code per e-mail (Supabase Auth). Die mail was alleen Nederlands. Vanaf nu bestaat
er één sjabloon dat Engels toont voor wie Engels koos en Nederlands voor al de rest.

## Hoe het werkt

- De taalkeuze van een klant staat bij zijn account, in `user_metadata.taal` (`nl` of `en`, zie
  `assets/services/voorkeuren.js`).
- Het sjabloon van Supabase Auth is een Go-sjabloon en kan die waarde lezen als `.Data.taal`. Staat daar exact
  `en`, dan is de mail Engels. In elk ander geval (geen keuze, `nl`, een onbekende waarde, geen gegevens bij het
  account) is de mail Nederlands, letterlijk dezelfde tekst als voorheen.
- Het onderwerp is ook een sjabloon en volgt dezelfde regel.
- Het sjabloon vergelijkt de waarde alleen en drukt ze nooit af. Dat is bewust: `user_metadata` kan de gebruiker
  zelf wijzigen, dus er mag niets uit in een mail terechtkomen.

Lokaal staat het sjabloon in `supabase/templates/magic_link.html` en het onderwerp in `supabase/config.toml`
(`[auth.email.template.magic_link]`). Op het gehoste project staat het in het dashboard; dat is de stap hieronder.

## Wat Maxime moet doen (één keer, in het Supabase-dashboard)

1. Open het Supabase-dashboard, kies het project van Loggen 2 en ga naar **Authentication → Emails** (het
   tabblad **Templates**; rechtstreeks: `https://supabase.com/dashboard/project/_/auth/templates`).
2. Kies het sjabloon **Magic Link** (in sommige versies van het dashboard heet het "Magic link or OTP"). Dat is de
   mail met de inlogcode.
3. **Kopieer eerst wat er nu staat** (het onderwerp en de volledige inhoud) naar een notitie. Daarmee zet je het
   in één minuut terug.
4. Plak in **Subject**:

   ```text
   {{ if eq (printf "%v" .Data.taal) "en" }}Your MDK login code{{ else }}Je MDK-inlogcode{{ end }}
   ```

5. Plak in **Body** (de bron, niet de voorvertoning) de inhoud van `supabase/templates/magic_link.html`:

   ```html
   {{ if eq (printf "%v" .Data.taal) "en" }}<!doctype html><html lang="en"><body><h1>Your MDK login code</h1><p>Enter this one-time code in the app:</p><p><strong>{{ .Token }}</strong></p><p>Did you not request this code? Then you do not need to do anything.</p></body></html>{{ else }}<!doctype html><html lang="nl"><body><h1>Je MDK-inlogcode</h1><p>Vul deze eenmalige code in de app in:</p><p><strong>{{ .Token }}</strong></p><p>Heb je deze code niet aangevraagd? Dan hoef je niets te doen.</p></body></html>{{ end }}
   ```

   Het dashboard was vanuit de bouwsessie niet te bekijken. Staat er nu een andere Nederlandse tekst of opmaak dan
   in het blok hierboven, zet dan je eigen huidige inhoud tussen `{{ else }}` en `{{ end }}` in de plaats van het
   Nederlandse deel. Zo blijft de Nederlandse mail exact wat ze was.
6. Klik **Save**.

### Wat je daarna moet zien

- **Nederlands (elke bestaande klant, en jijzelf):** log uit, vraag een code aan. Onderwerp `Je MDK-inlogcode`,
  inhoud zoals altijd.
- **Engels:** dat zie je pas bij een account waar de taal Engels bij bewaard is. Zodra het bewaren van de
  taalkeuze bij het account gepubliceerd is: kies met je testaccount English op de pagina Meer, log uit en vraag
  een nieuwe code aan. Onderwerp `Your MDK login code`, inhoud in het Engels. Wil je het vroeger zien, voer dan
  in de SQL Editor voor je eigen testaccount uit (vul het adres in):

  ```sql
  update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data,'{}'::jsonb) || '{"taal":"en"}'::jsonb where email = 'jouw-testadres';
  ```

  en zet het terug met `'{"taal":"nl"}'`.

### Als het niet klopt

- **In het onderwerp staat letterlijk `{{ if eq ...`:** het dashboard behandelt het onderwerp dan niet als
  sjabloon. Zet in Subject het tweetalige onderwerp `Je MDK-inlogcode / Your MDK login code`. De inhoud blijft
  gewoon per taal werken.
- **Er komt geen mail meer, of de app meldt dat de mailservice de code niet kan versturen:** er staat een tikfout
  in het sjabloon. Plak je notitie van stap 3 terug, bewaar, en probeer opnieuw.

## Wat getest is, en hoe

De gedeelde lokale Supabase-stack is niet herstart (andere sessies gebruikten ze op dat moment), dus de lopende
lokale Auth gebruikt nog het oude sjabloon tot de stack opnieuw start (`supabase stop` en `supabase start`). Het
nieuwe sjabloon en het nieuwe onderwerp zijn getest met een aparte, tijdelijke Auth-container van exact dezelfde
versie als de lokale stack (GoTrue v2.196.0), op een eigen lege databank, met de mail opgevangen in de lokale
Mailpit. Alles is daarna opgeruimd. Uitslag per synthetisch account:

| `user_metadata.taal` | Onderwerp | Inhoud |
| --- | --- | --- |
| geen | Je MDK-inlogcode | Nederlands, gelijk aan het vorige sjabloon |
| `nl` | Je MDK-inlogcode | Nederlands, gelijk aan het vorige sjabloon |
| `en` | Your MDK login code | Engels, met de code |
| `EN` (hoofdletters) | Je MDK-inlogcode | Nederlands |
| `5` (een getal) | Je MDK-inlogcode | Nederlands |
| account zonder gegevens | Je MDK-inlogcode | Nederlands |
| adres zonder account | geen mail | geen mail |

Waarom `printf "%v"` in de vergelijking staat: met de kortere vorm `{{ if eq .Data.taal "en" }}` gaf dezelfde
proef voor het account met een getal als taal een fout (`Error sending magic link email`, er vertrok geen mail).
De app bewaart alleen `nl` of `en`, maar een gebruiker kan zijn eigen `user_metadata` wijzigen; met `printf` blijft
ook dan de mail gewoon vertrekken, in het Nederlands.

Niet getest: het gehoste project zelf (het dashboard is alleen voor Maxime), en hoe een mailprogramma de mail
toont. De documentatie van Supabase bevestigt dat `.Data` de `user_metadata` is, dat een sjabloon voorwaarden mag
bevatten en dat een onderwerp sjabloonvariabelen mag gebruiken.

## Een nieuwe klant die op het inlogscherm Engels kiest

Wie zich nog nooit aangemeld heeft, heeft nog geen taal bij zijn account. Kiest die op het inlogscherm English,
dan staat het scherm in het Engels maar is de **eerste mail Nederlands**. Na die eerste aanmelding kan de app de
keuze bij het account bewaren (dat deel bouwt een andere sessie); vanaf dan zijn de mails Engels.

Kan dat eenvoudig beter?

- **Niet via het inlogscherm.** De aanvraag van een code kan geen taal meegeven die het sjabloon ziet: Supabase
  gebruikt meegestuurde gegevens alleen bij het aanmaken van een nieuw account, en de app maakt nooit zelf
  accounts aan. Een eigen route die vóór het aanmelden de taal van een account wijzigt, is geen goed idee:
  iedereen die een adres kent, kan dan de mailtaal van iemand anders omzetten.
- **Wel, zonder risico, als je dat wil (jouw keuze): één Engelse regel onderaan de Nederlandse mail.** Voeg in het
  Nederlandse deel, net voor `</body>`, dit toe:

  ```html
  <p>English: enter this one-time code in the app.</p>
  ```

  Nadeel: elke Nederlandstalige klant ziet die regel ook. Daarom staat ze er nu niet in: de opdracht was dat de
  Nederlandse mail letterlijk gelijk blijft.
- **Ook mogelijk, later:** de coach kiest de taal bij het toevoegen van een klant in het coachportaal, en de
  server zet ze meteen bij het nieuwe account. Dan is ook de allereerste mail juist. Dat is niet gebouwd.

## Niet gewijzigd

De andere mails van Supabase Auth (uitnodiging, adres wijzigen) en de rapportmail van de coach zijn niet
aangeraakt.
