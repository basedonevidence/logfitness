# Oefentekeningen: herkomst en licentie

De lijntekeningen in deze map komen uit **Workout Guide** van **Bryl Lim**:

- bron: https://github.com/bryllim/workout-guide (stand `aac599224bb9780305239607ef98540b7e0ce389`, 27/08/2026)
- licentie: **Creative Commons Attribution-ShareAlike 4.0 International** (CC BY-SA 4.0),
  https://creativecommons.org/licenses/by-sa/4.0/

Workout Guide bouwt voort op de pose-tekeningen van **Everkinetic** (https://github.com/everkinetic/data),
ook onder CC BY-SA 4.0. Bij 76 oefeningen is het eerste beeld een overgetrokken bewerking van een tekening van
Everkinetic; `bronnen.json` noemt per tekening het oorspronkelijke bestand.

## Wat er veranderd is

Per oefening zijn het eerste en het derde beeld van Workout Guide overgenomen (begin- en eindpose). De
SVG-bestanden zijn omgezet naar padgegevens in één JSON-bestand per oefening:

- de coördinaten zijn afgerond op één decimaal;
- de vaste witte vulling is weggelaten, zodat de app de tekening in de eigen tekstkleur toont;
- er is een vierkant kader rond de tekening berekend (`vb`), zodat ze haar vak vult.

De vorm van de tekeningen is verder niet gewijzigd. Het middelste beeld van Workout Guide wordt niet gebruikt.

## Eigen bewerkingen (12/11/2026)

Twee tekeningen bestaan niet bij Workout Guide en zijn voor Loggen 2 afgeleid van een tekening die er wel is. De
licentie laat dat toe, met naamsvermelding en onder dezelfde licentie:

| Bestand | Afgeleid van | Wat er veranderd is |
|---|---|---|
| `svend-press.json` | `pallof-press.json` (Pallof Press) | Kabel en toestel weggehaald, de elleboog afgerond en een schijf tussen de handen getekend. |
| `ab-mat-sit-up.json` | `weighted-crunch.json` (Weighted Crunch) | Schijf en achterste hand weggehaald, de lijn van hals en buik erbij getekend en een matje onder de onderrug gelegd. |

De rest van die twee tekeningen (het figuur) is het werk van Bryl Lim, naar Everkinetic. De bewerking is gemaakt
door `scripts/maak-eigen-oefenbeelden.mjs`: het tekent de twee poses van de basistekening, wist en tekent bij, en
trekt het resultaat opnieuw over tot een pad. `bronnen.json` noemt bij elke bewerking haar basis.

Drie oefeningen van Loggen 2 dragen daarnaast de ongewijzigde tekening van een oefening van Workout Guide die
dezelfde beweging toont (Seagull Row, Dumbbell Pullover en Triceps Dip Machine; zie
`scripts/oefenbeelden-koppeling.json`, `tekening`).

## Licentie van deze bewerking

De bestanden in deze map (`*.json`) zijn een bewerking en vallen zelf ook onder **CC BY-SA 4.0**. Wie ze
verder verspreidt of bewerkt, vermeldt Bryl Lim en Everkinetic, linkt naar de licentie en deelt zijn bewerking
onder dezelfde licentie. De rest van Loggen 2 valt niet onder deze licentie.

## In de app

Waar een tekening groot getoond wordt, staat de vermelding erbij (`assets/features/client/oefenbeeld.js`,
`bronvermeldingHtml`). Die vermelding moet zichtbaar blijven.

## Bijwerken

`node scripts/sync-oefenbeelden.mjs "<map met een kopie van github.com/bryllim/workout-guide>"` schrijft deze
bestanden opnieuw en houdt `data/exercises.json` in de pas. Welke tekening bij welke oefening hoort, staat in
`scripts/oefenbeelden-koppeling.json`. De twee eigen bewerkingen laat dat script staan; ze opnieuw maken doet
`node scripts/maak-eigen-oefenbeelden.mjs`.

## Eigen figuren (12/11/2026)

De 253 bestanden met een naam die met `mdk-` begint, zijn **geen bewerking van een tekening van Workout Guide**.
Het zijn eigen figuren van MDK Personal Coaching, getekend door `scripts/maak-oefenfiguren.mjs`: het lichaam
(`scripts/oefenfiguur/lijf.mjs`) en het materiaal (`scripts/oefenfiguur/spullen.mjs`) zijn daar uit eenvoudige
vormen opgebouwd, en per oefening staat een begin- en een eindhouding in `scripts/oefenfiguur/oefeningen/`. Er is
geen lijn, vorm of coördinaat uit een tekening van Workout Guide of Everkinetic in overgenomen. De licentie
CC BY-SA 4.0 en de naamsvermelding hierboven gelden er dus niet voor; de app toont die vermelding alleen bij de
tekeningen van Workout Guide.

De eigen figuren zijn in dezelfde trant getekend als de andere, zodat de app er één geheel van maakt: een witte
lijn, de eerste pose vet en de tweede in een dunne dubbele lijn. `bronnen.json` noemt ze met `eigen: true` en de
naam van de oefening waar ze bij horen. Welke oefening welke tekening draagt, staat in
`scripts/oefeningen-fed-tekeningen.json`.

## Basisfiguren (27/11/2026)

De 105 bestanden met een naam die met `mdk-basis-` begint, zijn ook eigen figuren van MDK Personal Coaching, met
hetzelfde lichaam en materiaal getekend door `scripts/maak-basisfiguren.mjs`. Een basisfiguur toont een
bewegingsfamilie (een stoot, een sprong, rekken voorover, rollen op een foam roller) en geen bepaalde oefening;
de houdingen staan in `scripts/oefenfiguur/basis.mjs`. Een oefening uit openGym zonder passende tekening draagt
het figuur van haar familie, met een notitie die dat zegt. Welke familie, bepaalt
`scripts/oefeningen-opengym-tekening.mjs`; voor 1554 oefeningen is het beeld met de hand gekozen of na de nalezing verbeterd
(`scripts/oefeningen-opengym-beeld.json`). Er is niets van de beelden van openGym in overgenomen.
