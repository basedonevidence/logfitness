# Oefenlijst: herkomst en licentie

`exercises.json` in deze map is de open oefenlijst van MDK Loggen 2: 1.615 oefeningen. Elke oefening zegt in
`source` waar ze vandaan komt; een oefening zonder `source` is van MDK zelf.

| `source` | Bron | Aantal | Licentie |
|---|---|---|---|
| (geen) | MDK Personal Coaching | 163 | eigen werk |
| `mdk` | MDK Personal Coaching, opgebouwd uit eigen regels | 786 | eigen werk |
| `free-exercise-db` | free-exercise-db, https://github.com/yuhonas/free-exercise-db | 666 | publiek domein (The Unlicense) |

De licenties hieronder zijn op 1 december 2026 aan de bron gelezen. Dit is geen juridisch advies.

## Eigen oefeningen van MDK

**De 163 oefeningen zonder `source`** zijn door MDK Personal Coaching samengesteld. Bij een deel staat een link naar
een demonstratie op een andere website (`demo_url`, `demo_url_alt`) en het nummer of de naam van dezelfde oefening
daar (`wger_id`, `musclewiki_slug`). Dat zijn verwijzingen: de lijst bevat geen uitleg en geen beeld van die
websites.

**De 786 oefeningen met `"source": "mdk"`** zijn opgebouwd door `scripts/eigen-oefeningen/`: per beweging (een
bench press, een roeibeweging, een curl) staat daar met welk materiaal, in welke houding en met welke greep ze
bestaat, en de motor maakt er de oefeningen van. Die regels zijn geschreven uit algemene trainingskennis, niet
afgeleid van de oefenlijst van een ander; geen bestand in die map leest een lijst van buiten. `bron_id` is de
sleutel van de oefening in de regels (bijvoorbeeld `mdk:bench-press/dumbbell/incline+single-arm`). Een oefening
die de lijst al had, is niet nog eens toegevoegd. De oefeningen zijn niet door een trainer nagelezen.

## Oefeningen uit free-exercise-db

De 666 oefeningen met `"source": "free-exercise-db"` komen uit **free-exercise-db** van yuhonas, een herschikking
van **exercises.json** van wrkout (https://github.com/wrkout/exercises.json). Beide zijn door hun uitgever in het
publieke domein geplaatst met **The Unlicense** (https://unlicense.org): kopiëren, wijzigen en verspreiden mag voor
elk doel, ook commercieel, zonder vermelding.

- stand van de bron: `f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5`; `bron_id` is het id van de oefening daar.
- overgenomen: de naam, de spieren en het materiaal, omgezet naar de woorden van deze lijst.
- niet overgenomen: de uitleg bij de oefeningen en de foto's. De uitgever van exercises.json schrijft zelf dat de
  foto's van het internet geplukt zijn en raadt commercieel gebruik ervan af.
- 553 krachtoefeningen dragen de naam van de bron. De 113 rekoefeningen en cardio-oefeningen
  (`scripts/oefeningen-fed-rest.json`) kregen waar nodig een duidelijkere naam ("Hamstring-SMR" werd "Hamstring Foam
  Roll"); welke oefening het in de bron is, zegt `bron_id`.
- Oefeningen die deze lijst al had, zijn niet toegevoegd.

Waar de uitgevers hun gegevens oorspronkelijk haalden, beschrijven ze niet.

## Workout Guide

Deze lijst bevat geen oefening met `"source": "workout-guide"`. Wel gebruikt ze twee dingen van **Workout Guide** van
**Bryl Lim** (https://github.com/bryllim/workout-guide):

1. **De tekeningen.** Een oefening met een `art` die niet met `mdk-` begint, draagt een lijntekening van Workout
   Guide, onder **CC BY-SA 4.0**. De vermelding, wat er gewijzigd is en wat die licentie vraagt, staan in
   `data/exercise-art/ATTRIBUTION.md`. Een `art` die met `mdk-` begint, is een eigen figuur van MDK.
2. **De spieren van de 163 eigen oefeningen zonder `source`.** `spieren` en `hulpspieren` van zo'n oefening zijn
   afgeleid van de oefening van Workout Guide waarvan ze de tekening draagt (het bestand `manifest.json` van Workout
   Guide). Dat deel van Workout Guide valt onder de MIT-licentie:

```
MIT License

Copyright (c) 2026 Bryl Lim

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Nummers

- `ex_001` tot `ex_903`: de oefeningen die ook in de volledige lijst van MDK staan, met hetzelfde nummer.
- `ex_904` tot en met `ex_5400` komen in deze lijst niet voor. Ze zijn vergeven aan oefeningen die alleen in de eigen
  uitrol van MDK bestaan.
- Vanaf `ex_10001`: de oefeningen die alleen in deze lijst staan. Een oefening houdt haar nummer voor altijd
  (`scripts/open-oefenlijst-nummers.json`); een nieuwe krijgt het volgende vrije nummer.
