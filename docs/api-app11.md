# De adressen van versie 1.1 (22 december 2026)

Voor wie aan de web-app, de iPhone-app of de Android-app bouwt. Alles staat onder `/api/v2/log/`, met `Authorization: Bearer <token van de aangemelde gebruiker>`.

- Antwoord: `{"ok": true, "data": {…}}` of `{"ok": false, "error": {"code", "message", "veld"?}}`. De voorbeelden hieronder tonen `data`.
- `vandaag` is de kalenderdag van het toestel (`JJJJ-MM-DD`). Zonder `vandaag` rekent de server met de dag in België.
- `taal` is `nl` (standaard) of `en`. Een zin die de server maakt, toont de app letterlijk.
- `user_id` mag erbij als een coach voor of over een klant werkt. De databank beslist of het zijn klant is.
- Fouten: 400 (`VALIDATION`, met `veld`), 401 (`AUTH_REQUIRED`), 403, 409 (`WRITE_UNCONFIRMED`: veilig om opnieuw te sturen), 429 (`RATE_LIMIT`, 300 per minuut), 502 (`SERVICE_ERROR`). Een 404 (`NOT_FOUND`) komt van een server van voor versie 1.1.
- Alle voorbeelden zijn echte antwoorden voor Sam, een verzonnen klant. `tests/api-app11-docs.test.mjs` kijkt na of ze nog kloppen; `SCHRIJF_DOCS=1 node --test tests/api-app11-docs.test.mjs` zet ze opnieuw. Een lange lijst is ingekort met `…`.

## Dagboek: de kaart van een dag

`GET dagboek-kaart?datum=2026-12-22&vandaag=2026-12-22`

<!-- voorbeeld: dagboek-kaart -->
```json
{
  "datum": "2026-12-22",
  "vandaag": "2026-12-22",
  "dag": { "slaap": "7u10", "stappen": "6850" },
  "uit_toestel": ["slaap", "stappen"],
  "bron_toestel": "apple-gezondheid",
  "week": [
    { "datum": "2026-12-16", "ingevuld": true },
    { "datum": "2026-12-17", "ingevuld": true },
    … nog 5
  ],
  "vorig_gewicht": { "datum": "2026-12-18", "kg": 81.2 },
  "training_gelogd": false,
  "vragen": [ { "id": "stress", "door": "coach" }, { "id": "water", "door": "gebruik" } ],
  "geslacht": "man"
}
```

- `dag`: enkel de velden die ingevuld zijn, zoals ze bewaard staan (tekst, een getal met een punt; bij oude rijen soms een getal of een komma).
- `uit_toestel`: de velden waarvan de waarde nog die van het toestel is. Past de klant ze aan, dan valt het veld uit de lijst. `bron_toestel` is `apple-gezondheid`, `health-connect` of `null`.
- `week`: altijd de zeven dagen tot en met `vandaag`, ook als `datum` een andere dag is. Een dag met enkel cijfers van het toestel is niet ingevuld.
- `vorig_gewicht`: de laatste weging voor `datum`, uit Metingen of uit het Dagboek.
- `vragen`: de extra vragen op de kaart, al in volgorde: eerst die van de coach (`door: "coach"`), dan die van de klant (`eigen`), of zonder eigen keuze wat hij in 30 dagen op minstens 5 dagen zelf invulde (`gebruik`). Binnen elke groep geldt de volgorde van de tabel hieronder, niet die waarin de klant ze koos. Vragen die niet bij het geslacht passen, zijn er al uit.
- `training` blijft in `vragen` staan als `training_gelogd` waar is. Toon de vraag dan niet, maar haal ze niet uit de lijst die je bewaart.

De vragen en hun velden in `dag`. Een vast antwoord wordt altijd in het Nederlands bewaard, met precies deze tekst:

| Id | Velden | Waarde |
| --- | --- | --- |
| `stemming`, `stress`, `spierherstel` | zelfde naam | 1 tot 10 |
| `inslapen` | `inslapen` | `Minder dan 15 minuten`, `15 tot 30 minuten`, `Meer dan 30 minuten`, `Uren wakker gelegen` |
| `doorslapen` | `doorslapen` | `Niet wakker geworden`, `1x kort wakker`, `Meermaals wakker`, `Lang wakker gelegen` |
| `wakker` | `wakker` | `Energiek zonder alarm`, `Energiek met alarm`, `Suf`, `Meerdere alarms en koffie nodig` |
| `slaapScore` | `slaapScore` | 0 tot 100 |
| `water` | `water` | liter, 0 tot 20 |
| `honger` | `honger` | vrije tekst |
| `stoelgang` | `toiletFreq` en `bristol` | heel getal, 0 tot 50; `Type 1 - harde keuteltjes`, `Type 2 - knobbelige worst`, `Type 3 - worst met barsten`, `Type 4 - gladde slang (ideaal)`, `Type 5 - zachte stukjes`, `Type 6 - pluizig`, `Type 7 - waterig` |
| `morningWood`, niet bij een vrouw | `morningWood` | `Ja`, `Nee`, `Soms` |
| `cyclus`, niet bij een man | `cyclus` | vrije tekst |
| `rhr` | `rhr` | 20 tot 250 |
| `hrv` | `hrv` | 0 tot 400 |
| `training` | `training` en `trainingDetails` | `Ja, krachttraining`, `Ja, cardio`, `Ja, andere sport`, `Nee, rustdag`, `Nee, geen tijd of energie`; vrije tekst |

Vaste velden: `energie` (1 tot 10), `slaap` (tekst, bijvoorbeeld `7u10`), `stappen` (heel getal, 0 tot 200.000), `gewicht` (20 tot 400), `notities` (vrije tekst). Een tekst is hoogstens 2.000 tekens.

## Dagboek: antwoorden bewaren

`POST dagboek`

```json
{ "log_date": "2026-12-22", "velden": { "energie": 8, "notities": "Goed geslapen." } }
```

<!-- voorbeeld: dagboek -->
```json
{
  "id": 46,
  "user_id": "11111111-1111-4111-8111-111111111111",
  "updated_at": "2026-12-22T12:00:00.000441+00:00",
  "log_date": "2026-12-22",
  "data": {
    "type": "daglog",
    "datum": "2026-12-22",
    "slaap": "7u10",
    "stappen": "6850",
    "_gezondheid": { "bron": "apple-gezondheid", "op": "2026-12-22T06:30:00.000Z", "velden": { "slaap": "7u10", "stappen": "6850" } },
    "energie": "8",
    "notities": "Goed geslapen."
  }
}
```

- Enkel die velden veranderen, al de rest van de dag blijft staan. `null` of `""` wist een veld.
- Getal of tekst mag allebei: `81.3`, `"81.3"` en `"81,3"` worden `"81.3"`, `"8.500"` stappen wordt `"8500"`.
- Opnieuw sturen kan geen kwaad. Zonder verbinding: voeg de velden per dag samen tot één verzoek en stuur dat later.
- Bij het bewaren van dezelfde dag op twee toestellen gaat er niets verloren. Botst het drie keer, dan volgt 409: stuur opnieuw.
- Een fout antwoord geeft 400 met `veld` en een zin die zegt wat je moet typen, in de taal van `taal` in het verzoek: "Typ je gewicht in kg, bijvoorbeeld 81,3." Er is dan niets bewaard, ook de andere velden niet.
- Een dag later dan morgen, een onbekend veld en `_gezondheid` worden geweigerd.

## Progressie: vier kaarten

`GET progressie?vandaag=2026-12-22&taal=nl`

<!-- voorbeeld: progressie -->
```json
{
  "vandaag": "2026-12-22",
  "nieuw": false,
  "coach": { "id": 1, "datum": "2026-12-20", "regel": "Sterke week, Sam. Je squat gaat mooi vooruit. Hou je eiwit op peil in het weekend, daar zakt het nog weg." },
  "zin": { "soort": "kracht", "tekst": "Je back squat ging in drie maanden van 75 naar 87,5 kg." },
  "kaarten": {
    "gewicht": {
      "getal": "81,3 kg",
      "zin": "1,6 kg minder, doel 78,2",
      "grafiek": { "vorm": "lijn", "punten": [82.9, 82.5, 82.4, 82.3, 82.3, 82, 82, 81.9, 81.8, 81.6, 81.6, 81.5, 81.3], "doel": 78.2 }
    },
    "kracht": { "getal": "Gaat vooruit", "zin": "5 van je 9 oefeningen", "grafiek": { "vorm": "lijn", "punten": [75, 75, 75, 77.5, 77.5, 80, 80, 82.5, 82.5, 85, 85, 87.5, 87.5], "doel": null } },
    "training": { "getal": "3 per week", "zin": "zoals afgesproken", "grafiek": { "vorm": "staaf", "punten": [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 1], "doel": 3 } },
    "voeding": {
      "getal": "142 g eiwit",
      "zin": "gemiddeld per dag, doel 165",
      "inname": [
        { "stof": "kcal", "gemiddeld": 1386, "doel": 2300 },
        { "stof": "eiwit", "gemiddeld": 142, "doel": 165 },
        … nog 3
      ],
      "grafiek": { "vorm": "staaf", "punten": [143, 143, 141, 145, 140, 144, 140, 144, 141, 144, 141, 154], "doel": 165 }
    }
  },
  "gewicht_verborgen": false
}
```

- Altijd over 90 dagen. `getal`, `zin` en `coach.regel` toon je letterlijk.
- `nieuw: true` (nog geen training, minder dan twee wegingen, nog nooit iets gegeten gelogd): toon enkel het lege scherm. De kaarten zijn dan `null`.
- `kaarten.voeding.inname`: wat de klant gemiddeld per dag at naast zijn doel, altijd in de volgorde kcal, eiwit, koolhydraten (`kh`), vet, vezels. `doel` is `null` zonder doel. De apps tonen dit in plaats van `getal` en `zin`; staat het veld er niet, dan tonen ze die twee.
- Een kaart die `null` is, toon je niet. Een grafiek met nul of één punt ook niet: dan staan enkel het getal en de zin er.
- `zin` komt sinds 26/12/2026 op geen enkel scherm meer; oudere versies van de apps tonen hem nog. Hij kan `null` zijn: dan klopt geen enkele zin die goed nieuws is. `soort` is `kracht`, `gewicht`, `training` of `niveau`.
- `coach`: het begin van het laatste gedeelde bericht van de laatste 90 dagen, hoogstens 140 tekens. Een tik opent Van je coach.
- `gewicht_verborgen`: de kaart Gewicht komt mee, maar de app toont ze niet en zet onderaan een kleine knop "Kaart Gewicht terugzetten". Een coach krijgt hier altijd `false`.
- `grafiek.punten`: bij Gewicht het gemiddelde van zeven dagen, even ver uit elkaar in de tijd; bij Kracht de zwaarste set per training van de oefening die het meest vooruitging; bij Training het aantal per week, de laatste is deze week; bij Voeding het gemiddelde per week, met 0 voor een week zonder log.

## Progressie: de pagina Gewicht

`GET progressie-gewicht?vandaag=2026-12-22&taal=nl`

<!-- voorbeeld: progressie-gewicht -->
```json
{
  "getal": "81,3 kg",
  "zin": "1,6 kg minder in 90 dagen",
  "punten": [
    { "datum": "2026-09-25", "kg": 82.9, "gemiddelde": 82.9 },
    { "datum": "2026-09-29", "kg": 82.3, "gemiddelde": 82.6 },
    … nog 22
  ],
  "doel": 78.2,
  "aantal": 24
}
```

- `punten`: elke weging van 90 dagen. `gemiddelde` is de gele lijn (die dag en de zes dagen ervoor), `kg` de grijze punten.
- `aantal`: alle wegingen ooit, voor "Alle 24 metingen".
- Nog geen weging: `getal` en `zin` zijn `null`, `punten` is `[]`.

## Progressie: de pagina Kracht

`GET progressie-kracht?vandaag=2026-12-22&taal=nl`

<!-- voorbeeld: progressie-kracht -->
```json
{
  "oefeningen": [
    {
      "id": "back-squat",
      "naam": "Back Squat (barbell)",
      "groep": "vooruit",
      "tekst": "87,5 kg × 7, op 21 december",
      "punten": [75, 75, 75, 77.5, 77.5, 80, 80, 82.5, 82.5, 85, 85, 87.5, 87.5]
    },
    { "id": "seated-row", "naam": "Seated Row", "groep": "vooruit", "tekst": "55 kg × 10, op 21 december", "punten": [50, 50, 50, 50, 50, 50, 50, 50, 50, 52.5, 52.5, 55, 55] },
    … nog 7
  ],
  "te_weinig": [],
  "aantal": 9,
  "records": 5,
  "trainingen": 38
}
```

- `oefeningen`: eerst `vooruit` (Gaat vooruit), dan `gelijk` (Blijft gelijk), dan `minder` (Iets minder), de recentste eerst. Dezelfde regel als Sterker, Plateau en Terugval in `training-stand`.
- `te_weinig`: oefeningen waarover nog niets te zeggen valt (minder dan vier trainingen, of al vijf weken niet gedaan), zonder `groep`.
- `aantal`: alle oefeningen ooit. `records`: oefeningen met een nieuw record in 90 dagen. `trainingen`: alle trainingen ooit.
- `punten`: de zwaarste set per training in 90 dagen, hoogstens 13; zonder gewicht de meeste herhalingen.

## Jouw MDK'tje: het eerste bericht

`GET opening?vandaag=2026-12-22&uur=13&taal=nl`

<!-- voorbeeld: opening -->
```json
{
  "openingen": [
    { "soort": "gegeten", "tekst": "Hey Sam, je hebt vandaag nog 1.449 kcal. Zal ik iets voorstellen voor vanavond?" },
    { "soort": "klaar", "tekst": "Hey Sam, Full Body B is je volgende training. Past die vandaag?" },
    { "soort": "later", "tekst": "Waarmee kan ik nog helpen, Sam?" }
  ]
}
```

- Elke zin die nu past, de belangrijkste eerst: `nieuw`, `weg`, `getraind`, `gegeten`, `klaar`, en altijd als laatste `later`. Toon de eerste waarvan de `soort` vandaag nog niet getoond is, anders `later`. Onthoud dat op het toestel, per dag.
- `uur` is het uur op het toestel (0 tot 23). Vanaf 21 uur komt `gegeten` niet meer.
- Bewaar dit antwoord niet: een zin van gisteren klopt vandaag niet. Lukt het ophalen niet, toon dan geen opening.

De eerste vraag van een gesprek mag de getoonde zin meesturen naar `POST /api/v2/vraag/chat`, zodat "ja" begrepen wordt:

```json
{ "messages": [{ "role": "user", "content": "Ja, om 18 uur." }], "taal": "nl", "opening": "Hey Sam, Full Body B is je volgende training. Past die vandaag?" }
```

- Letterlijk zoals de server ze gaf, hoogstens 300 tekens, enkel bij de eerste vraag. Zet de opening niet zelf in `messages`.
- De server laat ze stil weg als de klant geen toestemming gaf voor zijn logboek, als het niet de eerste vraag is, of als het geen zin van hierboven is.

## Jouw MDK'tje: een set zonder kilo's

Een training die de klant in de chat zelf invult, loopt helemaal in de app: daar komt de server niet aan te pas. Een training op een schermafbeelding leest de server wel. In `acties` staat dan `soort: "overname"`, `deel: "training"`:

```json
{ "oefeningen": [ { "naam": "Push-up", "sets": [ { "reps": 15, "kg": null }, { "reps": 12, "kg": 0 } ] } ] }
```

- `kg: null`: er stond geen gewicht op het scherm. Vraag het, en vul nooit zelf 0 in. Vroeger ontbrak het veld dan.
- `kg: 0`: er stond 0 op het scherm.
- Blijft het leeg, bewaar dan `weight_kg: null` in de set. De server aanvaardt dat en telt het nergens als gewicht.
- Web: `setsZonderKg(oefening)` en `zetKg(oefening, kg)` in `assets/features/client/mdktje-scherm.js`. De kaart zet onder
  zo'n oefening "Hoeveel kg?"; leeg laten mag en bewaart `weight_kg: null`. iPhone en Android doen hetzelfde.

## Voeding: zelfde als gisteren, en wat je vaak eet

`GET eten-vaak?datum=2026-12-22&maaltijd=lunch&vandaag=2026-12-22&taal=nl`

<!-- voorbeeld: eten-vaak -->
```json
{
  "gisteren": {
    "datum": "2026-12-21",
    "titel": "Volkoren brood, kipfilet",
    "kcal": 368,
    "rijen": [
      {
        "datum": "2026-12-22",
        "maaltijd": "lunch",
        "items": [
          { "name": "Volkoren brood", "grams": 80, "kcal": 196, "eiwit": 8, "kh": 34, "vet": 2, "vezels": 3, "source": "mdk", "confidence": "high", "edited": false, "sourceId": null },
          { "name": "Kipfilet", "grams": 150, "kcal": 172, "eiwit": 36, "kh": 0, "vet": 3, "vezels": 3, "source": "mdk", "confidence": "high", "edited": false, "sourceId": null }
        ],
        "photoUrl": null,
        "remember": false,
        "name": "Volkoren brood, kipfilet"
      }
    ]
  },
  "vaak": [
    {
      "naam": "Volkoren brood",
      "onder": "80 g, 196 kcal",
      "kcal": 196,
      "data": {
        "datum": "2026-12-22",
        "maaltijd": "lunch",
        "items": [ { "name": "Volkoren brood", "grams": 80, "kcal": 196, "eiwit": 8, "kh": 34, "vet": 2, "vezels": 3, "source": "mdk", "confidence": "high", "edited": false, "sourceId": null } ],
        "photoUrl": null,
        "remember": false
      }
    },
    {
      "naam": "Kipfilet",
      "onder": "150 g, 172 kcal",
      "kcal": 172,
      "data": {
        "datum": "2026-12-22",
        "maaltijd": "lunch",
        "items": [ { "name": "Kipfilet", "grams": 150, "kcal": 172, "eiwit": 36, "kh": 0, "vet": 3, "vezels": 3, "source": "mdk", "confidence": "high", "edited": false, "sourceId": null } ],
        "photoUrl": null,
        "remember": false
      }
    },
    … nog 2
  ]
}
```

- `maaltijd` is `ontbijt`, `lunch`, `diner` of `snack` (iets anders geeft 400). `datum` is de dag waarop de klant iets toevoegt.
- `gisteren` is dezelfde maaltijd op de dag voor `datum`, of `null`. Eén tik bewaart elke rij uit `rijen`.
- `vaak`: hoogstens 8 producten, het vaakst eerst (op hoeveel van de laatste 60 dagen), met de portie van de laatste keer. Zijn er bij deze maaltijd minder dan drie, dan komen er producten van andere maaltijden bij, met `"andere_maaltijd": true`.
- Elke `data` (en elke rij in `rijen`) gaat ongewijzigd naar `POST save`: `{ "table": "nutrition_logs", "row": { "log_date": "<datum>", "request_id": "<nieuwe uuid>", "data": { … } } }`. De foto van toen gaat nooit mee.
- `naam` en `onder` toon je letterlijk. `onder` staat in de maat van het product ("4 sneetjes, 280 kcal") als `data/voeding-maten.json` die kent en de klant niet liever gram heeft (`porties_in_gram`), anders in gram. `naam` blijft zoals ze bewaard is; toont de app Engelse productnamen, vertaal dan `data.items[0].name` zoals bij wat al gelogd is.

## Eigen keuzes van de klant

In `user_metadata` van het account, zelfde weg als `lichaam`. De app schrijft ze zelf, de server leest ze mee.

| Sleutel | Waarde | Zonder waarde |
| --- | --- | --- |
| `dagboek_vragen` | de volledige lijst ids die de klant op zijn kaart wil; `[]` is ook een keuze | vragen volgens gebruik |
| `gewicht_verborgen` | `true` of `false` | `false` |
| `porties_in_gram` | `true` of `false` | `false` |

Een vraag van de coach hoeft niet in de lijst: ze komt er altijd bij. Staat ze er wel in, dan blijft ze als eigen vraag op de kaart wanneer de coach ermee stopt.

## In de web-app

Zeven functies uit `assets/services/index.js`. Ze geven precies wat hierboven bij hun adres staat, met de dag en de taal van het toestel erbij.

| Functie | Adres | Zonder verbinding |
| --- | --- | --- |
| `getDagboekKaart(datum)` | `dagboek-kaart` | de kaart van die dag als ze deze week open was; anders een kaart met dezelfde vragen, een lege `dag` en `afgeleid: true` |
| `bewaarDagboek(datum, velden)` | `POST dagboek` | gooit een fout: zet de velden in de wachtrij (`outbox`) |
| `getProgressie()`, `getProgressieGewicht()`, `getProgressieKracht()` | `progressie`, … | het laatste antwoord |
| `getOpeningen(uur)` | `opening` | gooit een fout: toon de gewone begroeting |
| `getEtenVaak(datum, maaltijd)` | `eten-vaak` | het laatste antwoord voor die maaltijd, met `gisteren` enkel als dat echt gisteren was |

- Zonder `datum` of `uur` telt die van het toestel.
- Is er geen kopie, dan is `error.code` `OFFLINE`. Een geweigerd antwoord heeft `error.code` `VALIDATION` en het veld in `error.field`; `error.message` staat al in de taal van de klant.
- `leesVoorkeuren()` en `bewaarVoorkeur(naam, waarde)` kennen de drie sleutels van hierboven. Nog nooit gekozen is `null`.
- `askQuestion(messages, { foto, opening })` uit `assets/services/vraag.js` stuurt de getoonde zin mee.
- De functies komen pas binnen als je ze voor het eerst oproept (`assets/services/kaarten.js`).

## De coach en de vragen per klant

`targets.data.dagboek_vragen`, een lijst ids in een nieuwe doelenversie. `metCoachVragen(vorige, ids)` uit `assets/services/dagboek-vragen.js` maakt die versie: al de rest van de vorige blijft staan. `coachVragenVan(data)` leest ze. De server houdt rekening met de rij die vandaag geldt.

## Meting

`body_metrics.data.waist_cm`: taille in cm, 30 tot 250, met de gewone `save`. Gewicht blijft overal 20 tot 400 kg.
