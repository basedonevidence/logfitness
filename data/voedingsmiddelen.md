# MDK Voedingsmiddelen Database v1.1

**Bron**: dit bestand, in de repo van Loggen 2. Het Drive-origineel (`MDK Don't Die/voedingsmiddelen.md`) bestaat niet meer.
**Sync**: na elke wijziging `node scripts/sync-voedingsmiddelen.mjs`; de tests falen zolang de JSON achterloopt.

Per voedingsmiddel zijn de waarden per **100g of per standaard portie** vermeld (kolom "portie"). Macro's in grammen: kcal, E (eiwit), V (vet), KH (koolhydraten). Vezels apart. Micro-codes: omega-3, vitd, mag, kal, cal, fe, b12, zn.

**Aliases**: kommagescheiden lijst van Vlaamse synoniemen, spreektaal en varianten waaronder dit item ook gevonden mag worden. Gebruik `-` als er geen aliases zijn. Voorbeeld: `boterham, snee wit, witte boterham`.

**English en English aliases** (taalkeuze fase 4, 19/11/2026): de twee laatste kolommen. `English` is de naam die een klant met een Engelse app ziet (Brits Engels; een streekproduct houdt zijn naam met een korte omschrijving erbij, bv. `Stoofvlees (Flemish beef stew, dish)`). `English aliases` zijn Engelse zoekwoorden, met de gangbare Amerikaanse varianten (zucchini, eggplant, cilantro, shrimp, chips), of `-`. Een zoekwoord dat al in de Nederlandse kolom staat, hoeft er niet opnieuw in: met Engels zoekt de app in beide. `droog gewogen` heet altijd `dry (uncooked)` en zijn gekookte tegenhanger `cooked`. Bewaard wordt altijd de Nederlandse naam (kolom Item); de Engelse kolommen gaan naar `data/voedingsmiddelen-en.json`, dat alleen een Engelstalige klant ophaalt. `tests/voedingslijst-engels.test.mjs` eist een Engelse naam voor elke rij.

**Subcategorie**: optionele `### X.Y Naam` koppen binnen een hoofdcategorie om groepen te splitsen (bv `### 2.1 Kip` binnen `## 2. VLEES EN GEVOGELTE`). Niet verplicht.

**Droog of nat gewogen**: rijst, pasta, noedels, granen en peulvruchten staan als paar: `…, gekookt` (nat gewogen, na het koken) en `…, droog gewogen` (uit de verpakking, voor het koken). Zoeken op "rijst nat" of "rijst droog" vindt het juiste item.

**Maaltijden thuis (categorie 21)**: één bord per gerecht, uitgerekend uit een vast recept met ingrediënten uit deze lijst. Kcal naar boven afgerond op 10, eiwit naar beneden op een hele gram: het blijft een schatting. De recepten staan in `docs/voedingsmiddelen-maaltijden.md`.

---

## 1. GRANEN, BROOD EN PASTA

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Wit brood (sneetje) | boterham, witte boterham, snee wit, snee brood | 30g | 80 | 2.5 | 0.5 | 15 | 1 | - | White bread (slice) | slice of bread, white toast, sandwich bread, bread |
| Bruin brood (sneetje) | bruine boterham, snee bruin, bruin snee | 30g | 75 | 3 | 0.6 | 13 | 2 | mag, fe | Brown bread (slice) | slice of brown bread, brown toast, bread |
| Volkoren brood (sneetje) | volkoren boterham, volkoren snee, vk boterham | 30g | 70 | 3.5 | 0.8 | 12 | 2.5 | mag, fe | Wholemeal bread (slice) | whole wheat bread, wholewheat bread, wholegrain bread, bread |
| Zuurdesembrood (sneetje) | zuurdesem, desembrood, sourdough | 40g | 110 | 4 | 0.8 | 22 | 2 | mag | Sourdough bread (slice) | sourdough slice |
| Pistolet | broodje, klein broodje, sandwich brood, pistolets | 60g | 170 | 5 | 1.5 | 32 | 1.5 | - | Pistolet (crusty bread roll) | bread roll, crusty roll, white roll |
| Boterkoek | koffiekoek, koek bij de koffie | 70g | 280 | 5 | 14 | 32 | 1 | - | Boterkoek (Belgian butter pastry) | butter pastry, breakfast pastry, danish pastry |
| Croissant | croissantje, croisant | 60g | 280 | 5 | 16 | 28 | 1 | - | Croissant | - |
| Pain perdu (sneetje) | wentelteefje, verloren brood, french toast | 50g | 180 | 6 | 8 | 22 | 1 | - | French toast (slice) | eggy bread |
| Pannenkoek | pannekoek, crepe, flensje | 80g | 200 | 6 | 8 | 25 | 1 | - | Pancake | pancakes, crepes |
| Wrap tortilla | wrap, tortilla, fajita, wrapje | 50g | 145 | 4 | 4 | 22 | 1.5 | - | Tortilla wrap | wraps, flour tortilla |
| Pita brood | pita, pitabroodje | 60g | 165 | 5.5 | 1 | 33 | 1.5 | - | Pitta bread | pita bread, pitta |
| Pasta, gekookt | spaghetti, penne, fusilli, tagliatelle, witte pasta, witte spaghetti, pasta, gekookte pasta, deegwaren, natte pasta, pasta nat, witte pasta nat, deegwaren nat, pasta nat gewogen, witte pasta nat gewogen, deegwaren nat gewogen, pasta gekookt, witte pasta gekookt, deegwaren gekookt | 100g | 130 | 5 | 1 | 25 | 1.5 | - | Pasta, cooked | cooked pasta, pasta cooked, boiled pasta, white pasta |
| Volkoren pasta, gekookt | volkoren spaghetti, volkoren pasta, vk pasta, bruine pasta, volkoren pasta nat, volkoren spaghetti nat, volkoren pasta nat gewogen, volkoren spaghetti nat gewogen, volkoren pasta gekookt, volkoren spaghetti gekookt | 100g | 125 | 5 | 1 | 24 | 4 | mag, fe | Wholewheat pasta, cooked | whole wheat pasta, wholemeal pasta, wholegrain pasta, brown pasta, cooked wholewheat pasta |
| Tortellini gekookt | tortellini, gevulde pasta | 100g | 180 | 8 | 5 | 25 | 1.5 | cal | Tortellini, cooked | filled pasta, stuffed pasta |
| Macaroni gekookt | macaroni, macaronis | 100g | 130 | 5 | 1 | 25 | 1.5 | - | Macaroni, cooked | cooked macaroni, elbow pasta |
| Havervlokken droog | havermout, havervlokken, oats, oatmeal, porridge, havermout droog, droge havermout, havervlokken droog gewogen, havermout droog gewogen | 50g | 190 | 7 | 3.5 | 30 | 5 | mag, fe | Rolled oats, dry | porridge oats, oat flakes, dry oats, oats dry, uncooked oats, raw oats, rolled oats |
| Quinoa, gekookt | quinoa, gekookte quinoa, quinoa nat, quinoa nat gewogen, quinoa gekookt | 100g | 120 | 4 | 2 | 21 | 3 | mag, fe | Quinoa, cooked | cooked quinoa |
| Aardappel gekookt | patat, gekookte aardappel, aardappelen, patatten, gekookte patatten | 100g | 80 | 2 | 0.1 | 17 | 2 | kal | Potato, boiled | boiled potatoes, potatoes, cooked potato, potato, boiled potato |
| Krielaardappel gekookt | krielen, krieltjes, kriel, kriel aardappel, krielaardappelen, mini krieltjes | 100g | 85 | 2 | 0.1 | 18 | 2 | kal | Baby potato, boiled | baby potatoes, new potatoes, small potatoes |
| Patatjes (frituur, wel olie) | frietjes, frieten, friet, frites, frituur frieten | 100g | 280 | 4 | 14 | 35 | 3 | kal | Fries (chip shop, fried in oil) | chips, french fries, belgian fries |
| Frietjes (frituur) | frietjes, frieten, friet, frites | 100g | 320 | 4 | 17 | 38 | 3 | kal | Fries (chip shop) | chips, french fries, belgian fries |
| Puree (met boter en melk) | aardappelpuree, puree, mash, stamppot basis | 100g | 110 | 2 | 4 | 15 | 1.5 | kal, cal | Mashed potato (with butter and milk) | mashed potatoes, potato puree |
| Couscous, gekookt | couscous, kuskus, natte couscous, gekookte couscous, couscous bereid, couscous nat, couscous nat gewogen, couscous gekookt | 100g | 110 | 4 | 0.2 | 23 | 1.5 | - | Couscous, cooked | cooked couscous |
| Granola | granola, muesli granola | 40g | 180 | 4 | 7 | 25 | 3 | mag, fe | Granola | - |
| Muesli | muesli, musli, ontbijtgranen | 50g | 180 | 5 | 3 | 32 | 5 | mag, fe | Muesli | cereal |
| Cornflakes | cornflakes, kelloggs, ontbijtgranen | 30g | 110 | 2 | 0.3 | 25 | 1 | fe | Cornflakes | corn flakes, cereal |
| Krentenbrood (sneetje) | krentenbrood, rozijnenbrood, snee krenten | 40g | 130 | 3.5 | 2 | 24 | 1.5 | - | Currant bread (slice) | raisin bread, fruit loaf |
| Peperkoek (sneetje) | peperkoek, ontbijtkoek, kruidkoek | 30g | 80 | 1.5 | 0.5 | 17 | 0.5 | - | Peperkoek (spiced honey cake, slice) | gingerbread loaf, spice cake, pain d'epices, honey cake |
| Croque monsieur | croque, croque monsieur, croque mr, tosti | 200g | 480 | 22 | 24 | 42 | 2 | cal | Croque monsieur | toastie, ham and cheese toastie, toasted sandwich, grilled cheese with ham |
| Pizza diepvries (halve) | pizza diepvries, dr oetker, ristorante, pizza thuis | 200g | 480 | 18 | 20 | 55 | 3 | - | Frozen pizza (half) | pizza, oven pizza |
| Lasagne (gerecht) | lasagne, lasagna | 300g | 480 | 22 | 25 | 40 | 3 | fe, cal | Lasagne (dish) | - |
| Risotto (gerecht) | risotto | 300g | 420 | 12 | 14 | 60 | 2 | - | Risotto (dish) | - |
| Gnocchi gekookt | gnocchi | 200g | 260 | 8 | 1.5 | 52 | 2 | - | Gnocchi, cooked | - |
| Bagel | bagel | 90g | 245 | 9 | 1.5 | 48 | 2 | - | Bagel | - |
| Stokbrood (sneetje) | stokbrood, baguette, frans brood | 30g | 80 | 2.5 | 0.3 | 16 | 0.7 | - | Baguette (slice) | french bread, french stick |
| Aardappelgratin | aardappelgratin, gratin dauphinois, aardappel gratin, gratin, romige aardappelschotel, gratinaardappel | 200g | 290 | 6 | 18 | 26 | 2.4 | cal, kal | Potato gratin | dauphinoise potatoes, potatoes au gratin, scalloped potatoes |
| Bake-off afbakbroodje | afbakbroodje, bake off broodje, afbak broodje, bakoff, afbakbroodjes, partybroodje | 55g | 150 | 4.8 | 1.5 | 28 | 1.5 | - | Part-baked bread roll | bake at home roll, part baked roll, bake off roll |
| Basmatirijst, gekookt | basmatirijst, basmati, basmati rijst, gekookte basmati, langgraanrijst, basmatirice, basmati nat, basmatirijst nat, basmati nat gewogen, basmatirijst nat gewogen, basmati gekookt, basmatirijst gekookt | 150g | 195 | 4 | 0.5 | 43 | 1.2 | - | Basmati rice, cooked | cooked basmati, long grain rice |
| Beschuit | beschuit, beschuitje, beschuiten, rusk, bolletje beschuit, bastogne beschuit, cracotte, cracottes | 10g | 40 | 1.1 | 0.6 | 7.4 | 0.4 | - | Rusk (beschuit) | rusks, crispbake, dutch rusk |
| Boekweit, gekookt | boekweit, buckwheat, kasha, gekookte boekweit, boekweitkorrels, boekweit nat, boekweit nat gewogen, boekweit gekookt | 150g | 140 | 5 | 1 | 28 | 4 | mag, fe | Buckwheat, cooked | cooked buckwheat |
| Briochebroodje | brioche, briochebroodje, brioche broodje, zoet broodje brioche, franse brioche, briochebrood | 50g | 175 | 4.5 | 7.5 | 22 | 1 | - | Brioche roll | brioche bun |
| Bulgur, gekookt | bulgur, boulgour, gekookte bulgur, tarwegrutten, bulghur, bulgur nat, bulgur nat gewogen, bulgur gekookt | 150g | 125 | 4.5 | 0.3 | 25.5 | 5 | mag, fe | Bulgur wheat, cooked | cracked wheat, cooked bulgur |
| Cannelloni (gerecht) | cannelloni, canneloni, gevulde cannelloni, cannelloni ricotta, pasta cannelloni | 250g | 345 | 15 | 15 | 36 | 3 | cal | Cannelloni (dish) | - |
| Ciabatta (broodje) | ciabatta, ciabattabroodje, italiaans broodje, ciabatta broodje, ciabattas | 80g | 216 | 7.2 | 2.4 | 40 | 2 | - | Ciabatta (roll) | ciabatta roll |
| Volkoren couscous, gekookt | volkoren couscous, couscous volkoren, whole wheat couscous, bruine couscous, couscous bruin, volkoren couscous nat, volkoren couscous nat gewogen, volkoren couscous gekookt | 150g | 170 | 6 | 0.6 | 33 | 4.5 | mag | Wholewheat couscous, cooked | wholemeal couscous, brown couscous |
| Cracker (volkoren) | cracker, crackers, volkoren cracker, tuc, crackertje, krokante cracker, sodacracker | 8g | 33 | 0.9 | 0.9 | 5.3 | 0.5 | - | Cracker (wholemeal) | wholegrain cracker, whole wheat cracker |
| Desembroodje (klein) | desembroodje, zuurdesembroodje, sourdough roll, desem broodje, klein desembrood, desembol | 60g | 150 | 5 | 0.8 | 29 | 1.8 | - | Sourdough roll (small) | - |
| Farfalle gekookt | farfalle, farfalle gekookt, vlinderpasta, strikjespasta, gekookte farfalle, vlinderpastas | 180g | 250 | 8.6 | 1.4 | 50 | 2.7 | - | Farfalle, cooked | bow tie pasta, bow-tie pasta, butterfly pasta |
| Focaccia | focaccia, foccacia, italiaans plat brood, focaccia brood, focacciabrood | 80g | 224 | 5.6 | 7.2 | 33 | 1.8 | - | Focaccia | italian flatbread |
| Fusilli gekookt | fusilli, fusilli gekookt, spiraalpasta, draaipasta, gekookte fusilli, fusili | 180g | 250 | 8.6 | 1.4 | 50 | 2.7 | - | Fusilli, cooked | spiral pasta, rotini |
| Gepofte aardappel | gepofte aardappel, pofaardappel, baked potato, jacket potato, gepofte aardappelen, ovenaardappel | 200g | 180 | 4 | 0.2 | 40 | 4.4 | kal | Jacket potato | baked potatoes |
| Gerst (parelgerst), gekookt | gerst, parelgerst, pearl barley, gort, gekookte gerst, gerstekorrels, gerst nat, parelgerst nat, gerst nat gewogen, parelgerst nat gewogen, gerst gekookt, parelgerst gekookt | 150g | 185 | 3.5 | 0.8 | 40 | 5.4 | mag | Pearl barley, cooked | barley, cooked barley |
| Gierst, gekookt | gierst, millet, gekookte gierst, gierstpap, millet gekookt, gierst nat, gierst nat gewogen, gierst gekookt | 150g | 175 | 5.1 | 1.5 | 34 | 2.5 | mag, fe | Millet, cooked | cooked millet |
| Hamburgerbroodje | hamburgerbroodje, burgerbroodje, hamburgerbol, bun, burger bun, hamburgerbun, broodje hamburger | 50g | 140 | 4.5 | 2.5 | 24 | 1.1 | - | Burger bun | hamburger bun, bap |
| Havermout gekookt (met water) | havermout, havermout gekookt, porridge, oatmeal, havermoutpap, gekookte havermout, pap haver | 250g | 150 | 5 | 3 | 24 | 3.5 | mag, fe | Porridge, cooked (with water) | cooked oats, cooked oatmeal, oats cooked |
| Hotdogbroodje | hotdogbroodje, hotdog broodje, hotdogbol, hot dog bun, hotdogbun, broodje hotdog | 45g | 128 | 4 | 2.2 | 22 | 1 | - | Hot dog bun | hot dog roll |
| Instant noodles (bereid) | instant noodles, instantnoedels, noodles, mi-noedels, instant mie, cup noodles, noedels instant | 230g | 280 | 6 | 11 | 39 | 2 | - | Instant noodles (prepared) | pot noodle, ramen, instant ramen |
| Kaiserbroodje | kaiserbroodje, kaiser, kaiserbol, hard broodje, wit hard broodje, kaiserbroodjes, kadetje | 55g | 150 | 5 | 1.5 | 28 | 1.3 | - | Kaiser roll | crusty white roll, hard roll |
| Knackebrod (cracker) | knackebrod, knackebrod cracker, knackebrood, roggecracker, wasa, crispbread, knackebrot, knackebroodje | 10g | 33 | 1 | 0.3 | 6.2 | 1.6 | - | Crispbread (cracker) | rye crispbread, ryvita |
| Krentenbol | krentenbol, krentenbollen, krentenbroodje, krentenbolletje, raisin bun, bol met krenten, krentenbolle | 55g | 160 | 4.5 | 2 | 29 | 1.8 | fe | Currant bun | fruit bun, teacake |
| Lasagnebladen, gekookt | lasagnebladen, lasagne bladen, lasagnevellen, pasta lasagne, verse lasagnebladen, lasagneplaten, lasagnebladen nat, lasagnebladen nat gewogen, lasagnebladen gekookt | 100g | 150 | 5.5 | 1 | 29 | 1.6 | - | Lasagne sheets, cooked | lasagna sheets, lasagna noodles |
| Maistortilla | maistortilla, mais tortilla, corn tortilla, taco tortilla, maistortillas | 30g | 65 | 1.7 | 0.8 | 13 | 1.5 | - | Corn tortilla | maize tortilla, taco shell |
| Maiswafel | maiswafel, mais wafel, corn cake, maiswafels, gepofte maiswafel, maiswafeltje | 10g | 38 | 0.9 | 0.4 | 7.8 | 0.5 | - | Corn cake | corn cakes, puffed corn cake, corn thins |
| Meergranenbrood (sneetje) | meergranenbrood, meergranen brood, meergranenbroodje, multigrain brood, sneetje meergranen, meergranen, bruin brood meergranen | 35g | 83 | 3.2 | 1.1 | 13.5 | 2.2 | mag, fe | Multigrain bread (slice) | multi-grain bread, granary bread, seeded bread |
| Melba toast | melba toast, melba, toastje, melbatoast, toast melba, croutes melba | 5g | 20 | 0.6 | 0.2 | 3.8 | 0.3 | - | Melba toast | - |
| Naanbrood | naanbrood, naan, naan brood, indiaas brood, garlic naan, naanbroodje | 90g | 270 | 8.1 | 5.4 | 46 | 2.2 | - | Naan bread | - |
| Orzo gekookt | orzo, orzo gekookt, risoni, pastarijst, gekookte orzo, kritharaki | 150g | 195 | 6.5 | 0.9 | 39 | 2 | - | Orzo, cooked | cooked orzo |
| Overnight oats | overnight oats, overnight oat, havermout nacht, geweekte havermout, overnightoats, oats overnight | 250g | 280 | 10 | 7 | 42 | 5 | mag, cal | Overnight oats | soaked oats |
| Pandanrijst (jasmijn), gekookt | pandanrijst, pandan, jasmijnrijst, jasmine rice, geurige rijst, thaise rijst, jasmijn rijst, pandanrijst nat, jasmijnrijst nat, pandanrijst nat gewogen, jasmijnrijst nat gewogen, pandanrijst gekookt, jasmijnrijst gekookt | 150g | 205 | 3.8 | 0.4 | 45 | 0.8 | - | Jasmine rice (pandan), cooked | thai rice, fragrant rice, cooked jasmine rice |
| Paneermeel | paneermeel, paneer meel, breadcrumbs, broodkruim, paneermix, paneer, paneermeel fijn | 15g | 53 | 1.7 | 0.4 | 10.5 | 0.6 | - | Breadcrumbs | bread crumbs, panko |
| Penne gekookt | penne, penne gekookt, pennepasta, penne rigate, buispasta, gekookte penne | 180g | 250 | 8.6 | 1.4 | 50 | 2.7 | - | Penne, cooked | cooked penne |
| Polenta, gekookt | polenta, maisgriesmeel, gekookte polenta, maispap, cornmeal, italiaanse polenta, maisgries, polenta bereid, polenta nat, polenta nat gewogen, polenta gekookt | 150g | 105 | 2.4 | 0.5 | 22.5 | 1.4 | - | Polenta, cooked | cooked polenta, cooked cornmeal |
| Ravioli (gevuld, gekookt) | ravioli, gevulde pasta, ravioli gekookt, raviolis, verse ravioli, ricotta ravioli | 200g | 280 | 11 | 8 | 40 | 2.6 | cal | Ravioli (filled, cooked) | filled pasta, stuffed pasta |
| Risottorijst, gekookt | risottorijst, arborio, arborio rijst, risotto rijst, carnaroli, rondkorrelrijst, risottorijst nat, arborio nat, risottorijst nat gewogen, arborio nat gewogen, risottorijst gekookt, arborio gekookt | 150g | 200 | 3.6 | 0.5 | 44 | 1 | - | Risotto rice, cooked | arborio rice, cooked risotto rice |
| Roggebrood (sneetje) | roggebrood, rogge brood, sneetje roggebrood, rogge, fries roggebrood, roggebroodje | 30g | 60 | 2 | 0.4 | 11.5 | 2.4 | mag, fe | Rye bread (slice) | pumpernickel |
| Rosti | rosti, rosti aardappel, aardappelrosti, rostis, zwitserse rosti, geraspte aardappelkoek | 125g | 205 | 2.5 | 11 | 24 | 2.2 | kal | Rösti | potato rosti, hash brown |
| Sandwich (zacht broodje) | sandwich, zacht broodje, sandwichbroodje, melkbroodje, sandwiches, zoet broodje, sandwich broodje | 45g | 140 | 3.8 | 3.8 | 22 | 0.9 | - | Sandwich roll (soft milk roll) | soft roll, milk roll, soft bread roll, finger roll |
| Spaghetti, gekookt | spaghetti, spaghetti gekookt, gekookte spaghetti, pasta spaghetti, witte spaghetti, spaghetti wit, spaghetti pasta, spaghetti nat, spaghetti nat gewogen | 180g | 250 | 9 | 1.4 | 50 | 2.5 | - | Spaghetti, cooked | cooked spaghetti |
| Spaghetti volkoren gekookt | spaghetti volkoren, volkoren spaghetti, whole wheat spaghetti, volkoren pasta lang, bruine spaghetti | 180g | 245 | 9.5 | 1.8 | 48 | 7 | mag, fe | Wholewheat spaghetti, cooked | wholemeal spaghetti, brown spaghetti |
| Speltbrood (sneetje) | speltbrood, spelt brood, sneetje spelt, speltbroodje, spelt sneetje, spelt | 35g | 85 | 3.3 | 1 | 14 | 2 | mag, fe | Spelt bread (slice) | - |
| Sushirijst, gekookt | sushirijst, sushi rijst, sushirice, gekookte sushirijst, kleefrijst sushi, japanse rijst, sushi rice, sushirijst nat, sushi rijst nat, sushirijst nat gewogen, sushi rijst nat gewogen, sushirijst gekookt, sushi rijst gekookt | 150g | 210 | 3.6 | 0.4 | 47 | 0.9 | - | Sushi rice, cooked | sticky rice, japanese rice |
| Tagliatelle gekookt | tagliatelle, tagliatelli, linten pasta, verse tagliatelle, gekookte tagliatelle, lintpasta | 180g | 250 | 9 | 1.8 | 48 | 2.5 | - | Tagliatelle, cooked | ribbon pasta, fettuccine |
| Tarwebloem | tarwebloem, bloem, patentbloem, tarwemeel wit, witte bloem, wheat flour, bloem tarwe, zelfrijzend bakmeel | 30g | 104 | 3 | 0.4 | 22 | 0.8 | - | Wheat flour | flour, plain flour, all-purpose flour, white flour, self-raising flour |
| Tarwetortilla wrap | tortilla, tarwetortilla, tortilla wrap, wheat tortilla, tarwe wrap, mexicaanse tortilla, tortillawrap | 40g | 120 | 3.2 | 2.8 | 20 | 1.4 | - | Wheat tortilla wrap | flour tortilla, mexican tortilla |
| Turks brood | turks brood, turksbrood, turks broodje, pide, plat turks brood, turkse pide | 75g | 195 | 6.4 | 1.8 | 37 | 1.9 | - | Turkish bread | turkish flatbread |
| Volkoren knackebrod (cracker) | volkorencracker, volkoren knackebrod, bruine cracker, volkoren crispbread, volkoren roggecracker | 11g | 37 | 1.2 | 0.4 | 6.5 | 1.9 | mag, fe | Wholegrain crispbread (cracker) | wholemeal crispbread, brown cracker |
| Volkorenbrood (sneetje) | volkorenbrood, volkoren brood, sneetje volkoren, volkoren boterham, volkorenbroodje, brood volkoren, sneetje volkorenbrood, wholewheat brood | 35g | 82 | 3.3 | 1 | 13.5 | 2.5 | mag, fe | Wholemeal bread (slice, 35 g) | whole wheat bread, wholewheat bread, wholegrain bread |
| Waldkornbroodje | waldkorn, waldkornbroodje, waldkorn broodje, meergranenbroodje hard, waldkornbol, donker broodje | 75g | 190 | 7 | 2 | 33 | 3.5 | mag, fe | Waldkorn roll (multigrain roll) | multigrain roll, seeded roll, granary roll |
| Witte rijst, gekookt | witte rijst, rijst gekookt, gekookte rijst, white rice, rijst wit, langkorrelrijst, gekookte witte rijst, rijst, natte rijst, rijst nat, witte rijst nat, rijst nat gewogen, witte rijst nat gewogen, witte rijst gekookt | 150g | 195 | 4 | 0.4 | 43 | 0.9 | - | White rice, cooked | rice, cooked rice, rice cooked, boiled rice, steamed rice, long grain rice |
| Wokpasta gekookt | wokpasta, wok noodles, wok noedels, bami, bami gekookt, wokmie | 180g | 230 | 7 | 2.5 | 42 | 2.2 | - | Wok noodles, cooked | stir-fry noodles, stir fry noodles |
| Zilvervliesrijst (volkoren), gekookt | zilvervliesrijst, zilvervlies, bruine rijst, brown rice, volkoren rijst, zilvervliesrice, vk rijst, zilvervliesrijst nat, volkoren rijst nat, bruine rijst nat, zilvervliesrijst nat gewogen, volkoren rijst nat gewogen, bruine rijst nat gewogen, zilvervliesrijst gekookt, volkoren rijst gekookt, bruine rijst gekookt | 150g | 165 | 3.8 | 1.4 | 33 | 2.7 | mag | Brown rice (wholegrain), cooked | wholegrain rice, cooked brown rice, brown rice cooked |
| Zoeteaardappelfriet (oven) | zoeteaardappelfriet, zoete aardappelfriet, sweet potato fries, zoete aardappel friet, patat zoete aardappel, bataat friet, zoete aardappel airfryer, airfryer zoete aardappel, zoete aardappelfrietjes airfryer | 150g | 225 | 3 | 9 | 33 | 4.5 | kal | Sweet potato fries (oven) | sweet potato chips, air fryer sweet potato fries |
| Witte rijst, droog gewogen | rijst, witte rijst, rauwe rijst, rijst rauw, langkorrelrijst droog, rijst droog, witte rijst droog, droge rijst, droge witte rijst, rijst ongekookt, witte rijst ongekookt, rijst droog gewogen, witte rijst droog gewogen | 75g | 266 | 5.2 | 0.4 | 58.5 | 0.8 | - | White rice, dry (uncooked) | rice, dry rice, rice dry, raw rice, long grain rice, uncooked rice, rice uncooked |
| Zilvervliesrijst (volkoren), droog gewogen | zilvervliesrijst, volkoren rijst, bruine rijst, zilvervliesrijst droog, volkoren rijst droog, bruine rijst droog, droge zilvervliesrijst, droge volkoren rijst, droge bruine rijst, zilvervliesrijst ongekookt, volkoren rijst ongekookt, bruine rijst ongekookt, zilvervliesrijst droog gewogen, volkoren rijst droog gewogen, bruine rijst droog gewogen | 75g | 266 | 5.6 | 1.9 | 54.8 | 2.6 | mag | Brown rice (wholegrain), dry (uncooked) | wholegrain rice, dry brown rice, brown rice dry |
| Basmatirijst, droog gewogen | basmati, basmatirijst, basmati rauw, rauwe basmatirijst, basmati rijst droog, basmati droog, basmatirijst droog, droge basmati, droge basmatirijst, basmati ongekookt, basmatirijst ongekookt, basmati droog gewogen, basmatirijst droog gewogen | 75g | 268 | 6 | 0.6 | 59 | 1 | - | Basmati rice, dry (uncooked) | dry basmati, raw basmati |
| Pandanrijst (jasmijn), droog gewogen | pandanrijst, jasmijnrijst, pandan, thaise rijst droog, pandanrijst droog, jasmijnrijst droog, pandan droog, droge pandanrijst, droge jasmijnrijst, droge pandan, pandanrijst ongekookt, jasmijnrijst ongekookt, pandan ongekookt, pandanrijst droog gewogen, jasmijnrijst droog gewogen, pandan droog gewogen | 75g | 270 | 5.5 | 0.6 | 60 | 0.8 | - | Jasmine rice (pandan), dry (uncooked) | thai rice, fragrant rice, dry jasmine rice |
| Risottorijst, droog gewogen | risottorijst, arborio, carnaroli, risottorijst droog, arborio droog, risotto rijst droog, droge risottorijst, droge arborio, droge risotto rijst, risottorijst ongekookt, arborio ongekookt, risotto rijst ongekookt, risottorijst droog gewogen, arborio droog gewogen, risotto rijst droog gewogen | 75g | 262 | 5.2 | 0.4 | 58.5 | 0.8 | - | Risotto rice, dry (uncooked) | arborio rice, dry risotto rice |
| Sushirijst, droog gewogen | sushirijst, sushi rijst, sushirijst droog, sushi rijst droog, droge sushirijst, droge sushi rijst, sushirijst ongekookt, sushi rijst ongekookt, sushirijst droog gewogen, sushi rijst droog gewogen | 75g | 262 | 4.9 | 0.4 | 59.2 | 0.8 | - | Sushi rice, dry (uncooked) | japanese rice, dry sushi rice |
| Pasta, droog gewogen | pasta, pasta rauw, tarwepasta droog, pasta droog, spaghetti droog, penne droog, macaroni droog, fusilli droog, farfalle droog, tagliatelle droog, deegwaren droog, droge pasta, droge spaghetti, droge penne, droge macaroni, droge fusilli, droge farfalle, droge tagliatelle, droge deegwaren, pasta ongekookt, spaghetti ongekookt, penne ongekookt, macaroni ongekookt, fusilli ongekookt, farfalle ongekookt, tagliatelle ongekookt, deegwaren ongekookt, pasta droog gewogen, spaghetti droog gewogen, penne droog gewogen, macaroni droog gewogen, fusilli droog gewogen, farfalle droog gewogen, tagliatelle droog gewogen, deegwaren droog gewogen | 75g | 265 | 9.5 | 1.2 | 53 | 2.5 | - | Pasta, dry (uncooked) | dry pasta, pasta dry, raw pasta, dry spaghetti, dry penne, dry macaroni, dry fusilli, uncooked pasta, pasta uncooked |
| Volkoren pasta, droog gewogen | volkoren pasta, volkorenpasta, bruine pasta, volkoren pasta droog, volkoren spaghetti droog, volkorenpasta droog, droge volkoren pasta, droge volkoren spaghetti, droge volkorenpasta, volkoren pasta ongekookt, volkoren spaghetti ongekookt, volkorenpasta ongekookt, volkoren pasta droog gewogen, volkoren spaghetti droog gewogen, volkorenpasta droog gewogen | 75g | 259 | 9.8 | 1.7 | 46.5 | 6 | mag, fe | Wholewheat pasta, dry (uncooked) | whole wheat pasta, wholemeal pasta, wholegrain pasta, brown pasta, dry wholewheat pasta |
| Lasagnebladen, droog gewogen | lasagnebladen, lasagnevellen, lasagneplaten, lasagnebladen droog, lasagne bladen droog, lasagnevellen droog, droge lasagnebladen, droge lasagne bladen, droge lasagnevellen, lasagnebladen ongekookt, lasagne bladen ongekookt, lasagnevellen ongekookt, lasagnebladen droog gewogen, lasagne bladen droog gewogen, lasagnevellen droog gewogen | 75g | 265 | 9.5 | 1.2 | 53 | 2.5 | - | Lasagne sheets, dry (uncooked) | lasagna sheets, dry lasagne sheets |
| Mie (eiernoedels), gekookt | mie, eiernoedels, egg noodles, mienoedels, chinese mie, gekookte mie, noodles, mie gekookt, eiermie, gele mie, noedels ei, mie nat, eiernoedels nat, noedels nat, mie nat gewogen, eiernoedels nat gewogen, noedels nat gewogen, eiernoedels gekookt, noedels gekookt | 150g | 206 | 7 | 2 | 40 | 2 | - | Egg noodles (mie), cooked | chinese noodles, cooked noodles, cooked egg noodles |
| Mie (eiernoedels), droog gewogen | mie, eiernoedels, mienestjes, mie nestjes, mie droog, eiernoedels droog, noedels droog, droge mie, droge eiernoedels, droge noedels, mie ongekookt, eiernoedels ongekookt, noedels ongekookt, mie droog gewogen, eiernoedels droog gewogen, noedels droog gewogen | 75g | 285 | 10.5 | 3 | 53.2 | 2.2 | - | Egg noodles (mie), dry (uncooked) | noodle nests, dry noodles, dry egg noodles |
| Rijstnoedels (mihoen), gekookt | rijstnoedels, mihoen, bihoon, rice noodles, vermicelli rijst, bihun, rijstvermicelli, bihoen, gekookte mihoen, rijstnoedels nat, mihoen nat, rijstnoedels nat gewogen, mihoen nat gewogen, rijstnoedels gekookt, mihoen gekookt | 150g | 161 | 2.5 | 0.3 | 37 | 1 | - | Rice noodles (vermicelli), cooked | rice vermicelli, rice sticks, cooked rice noodles |
| Rijstnoedels (mihoen), droog gewogen | rijstnoedels, mihoen, bihoen, rijstnoedels droog, mihoen droog, droge rijstnoedels, droge mihoen, rijstnoedels ongekookt, mihoen ongekookt, rijstnoedels droog gewogen, mihoen droog gewogen | 75g | 270 | 4.5 | 0.4 | 60 | 1.1 | - | Rice noodles (vermicelli), dry (uncooked) | rice vermicelli, rice sticks, dry rice noodles |
| Udon noedels, gekookt | udon, udon noedels, udon noodles, japanse udon, dikke noedels, udonnoedels, japanse noedels, gekookte udon | 150g | 185 | 5 | 0.5 | 40 | 1.5 | - | Udon noodles, cooked | japanese noodles, thick noodles |
| Linzenpasta, gekookt | linzenpasta, rode linzenpasta, kikkererwtenpasta, peulvruchtenpasta, eiwitpasta, proteine pasta, protein pasta, linzenpasta nat, eiwitpasta nat, linzenpasta nat gewogen, eiwitpasta nat gewogen, linzenpasta gekookt, eiwitpasta gekookt | 150g | 222 | 16.4 | 1.4 | 32 | 4.5 | fe, mag | Lentil pasta, cooked | red lentil pasta, chickpea pasta, legume pasta, high protein pasta |
| Linzenpasta, droog gewogen | linzenpasta, rode linzenpasta, kikkererwtenpasta, peulvruchtenpasta, eiwitpasta, proteine pasta, linzenpasta droog, eiwitpasta droog, proteine pasta droog, droge linzenpasta, droge eiwitpasta, droge proteine pasta, linzenpasta ongekookt, eiwitpasta ongekookt, proteine pasta ongekookt, linzenpasta droog gewogen, eiwitpasta droog gewogen, proteine pasta droog gewogen | 75g | 255 | 18.8 | 1.5 | 36.8 | 5.2 | fe, mag | Lentil pasta, dry (uncooked) | red lentil pasta, chickpea pasta, legume pasta, protein pasta, dry lentil pasta |
| Couscous, droog gewogen | couscous, kuskus, couscous korrels, couscous droog, kuskus droog, droge couscous, droge kuskus, couscous ongekookt, kuskus ongekookt, couscous droog gewogen, kuskus droog gewogen | 75g | 270 | 9.4 | 0.8 | 54 | 3.8 | - | Couscous, dry (uncooked) | dry couscous |
| Volkoren couscous, droog gewogen | volkoren couscous, couscous volkoren, volkoren couscous droog, couscous volkoren droog, droge volkoren couscous, droge couscous volkoren, volkoren couscous ongekookt, couscous volkoren ongekookt, volkoren couscous droog gewogen, couscous volkoren droog gewogen | 75g | 266 | 9.4 | 1.4 | 51 | 6.8 | mag | Wholewheat couscous, dry (uncooked) | wholemeal couscous, whole wheat couscous |
| Parelcouscous, gekookt | couscous parels, parelcouscous, perlcouscous, pearl couscous, israelische couscous, maftoul, parel couscous, parelcouscous nat, parelcouscous nat gewogen, parelcouscous gekookt | 150g | 175 | 6 | 0.5 | 36 | 2 | - | Pearl couscous, cooked | israeli couscous, giant couscous |
| Parelcouscous, droog gewogen | parelcouscous, couscous parels, pearl couscous, parelcouscous droog, droge parelcouscous, parelcouscous ongekookt, parelcouscous droog gewogen | 75g | 270 | 9.4 | 0.9 | 54.8 | 2.2 | - | Pearl couscous, dry (uncooked) | israeli couscous, giant couscous |
| Quinoa, droog gewogen | quinoa, quinoa korrels, quinoa droog, droge quinoa, quinoa ongekookt, quinoa droog gewogen | 75g | 274 | 10.5 | 4.5 | 42.8 | 5.2 | mag, fe | Quinoa, dry (uncooked) | dry quinoa, raw quinoa |
| Bulgur, droog gewogen | bulgur, boulgour, tarwegrutten, bulgur droog, boulgour droog, droge bulgur, droge boulgour, bulgur ongekookt, boulgour ongekookt, bulgur droog gewogen, boulgour droog gewogen | 75g | 259 | 9 | 1.1 | 47.2 | 7.5 | mag, fe | Bulgur wheat, dry (uncooked) | cracked wheat, dry bulgur |
| Ebly (tarwekorrels), gekookt | ebly, tarwekorrels, zachte tarwe, gekookte ebly, ebly nat, tarwekorrels nat, ebly nat gewogen, tarwekorrels nat gewogen, ebly gekookt, tarwekorrels gekookt | 150g | 207 | 7.5 | 1 | 40.2 | 3 | - | Ebly (wheat grains), cooked | tender wheat, wheat berries, cooked wheat |
| Ebly (tarwekorrels), droog gewogen | ebly, tarwekorrels, zachte tarwe, ebly droog, tarwekorrels droog, droge ebly, droge tarwekorrels, ebly ongekookt, tarwekorrels ongekookt, ebly droog gewogen, tarwekorrels droog gewogen | 75g | 259 | 9.4 | 1.3 | 50.2 | 3.8 | - | Ebly (wheat grains), dry (uncooked) | tender wheat, wheat berries, dry wheat |
| Gierst, droog gewogen | gierst, millet, gierst droog, droge gierst, gierst ongekookt, gierst droog gewogen | 75g | 270 | 8.2 | 3 | 51 | 3 | mag, fe | Millet, dry (uncooked) | dry millet |
| Boekweit, droog gewogen | boekweit, boekweitkorrels, boekweitgrutten, buckwheat, boekweit droog, boekweitkorrels droog, droge boekweit, droge boekweitkorrels, boekweit ongekookt, boekweitkorrels ongekookt, boekweit droog gewogen, boekweitkorrels droog gewogen | 40g | 137 | 5.2 | 1.4 | 25 | 4 | mag, fe, zn | Buckwheat, dry (uncooked) | buckwheat groats, dry buckwheat |
| Gerst (parelgerst), droog gewogen | gerst, parelgerst, gort, gerst droog, parelgerst droog, gort droog, droge gerst, droge parelgerst, droge gort, gerst ongekookt, parelgerst ongekookt, gort ongekookt, gerst droog gewogen, parelgerst droog gewogen, gort droog gewogen | 75g | 262 | 7.1 | 0.9 | 52.5 | 6.8 | mag | Pearl barley, dry (uncooked) | barley, dry barley |
| Polenta, droog gewogen | polenta, maisgries, maisgriesmeel, polentagries, polenta droog, maisgries droog, droge polenta, droge maisgries, polenta ongekookt, maisgries ongekookt, polenta droog gewogen, maisgries droog gewogen | 75g | 270 | 6 | 0.9 | 57.8 | 1.5 | - | Polenta, dry (uncooked) | cornmeal, maize meal, dry polenta |
| Proteine wrap (1 stuk) | proteine wrap, proteinewrap, protein wrap, eiwitwrap, high protein wrap, wrap proteine, low carb wrap | 40g | 116 | 8.8 | 3 | 11.2 | 3.6 | - | Protein wrap (1 piece) | - |
| Volkoren wrap (1 stuk) | volkoren wrap, volkorenwrap, volkoren tortilla, bruine wrap, wrap volkoren, wholegrain wrap | 60g | 180 | 5.4 | 4.2 | 27.6 | 4.2 | mag | Wholemeal wrap (1 piece) | whole wheat wrap, wholewheat tortilla, brown wrap |
| Proteinebrood (sneetje) | proteinebrood, proteine brood, eiwitbrood, eiwit brood, high protein brood, protein brood, koolhydraatarm brood, low carb brood | 35g | 91 | 7.7 | 3.8 | 4.2 | 3.1 | mag, fe | Protein bread (slice) | high protein bread, low carb bread |
| Toastbrood (sneetje) | toastbrood, toast, toastje, sandwichbrood, toast brood, croque brood | 25g | 66 | 2 | 0.9 | 12.2 | 0.6 | - | Toasting bread (slice) | sandwich loaf, sliced white bread, toastie bread |
| Pizzabodem (zonder beleg) | pizzabodem, pizza bodem, pizzadeeg, pizzadeeg gebakken, pizzabodem gebakken | 100g | 270 | 8 | 4 | 50 | 2.5 | - | Pizza base (no toppings) | pizza crust, pizza dough |

## 2. VLEES EN GEVOGELTE

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Kipfilet gegrild | kip, kipfilet, kippenwit, gegrilde kip, kipsteak, kipfilet gebakken, gebakken kipfilet, kipreepjes, kipfiletreepjes, kipblokjes | 100g | 165 | 31 | 4 | 0 | 0 | fe | Chicken breast, grilled | chicken, chicken breast, chicken fillet, chicken breast fillet, grilled chicken, fried chicken breast, chicken strips, diced chicken |
| Kalkoenfilet | kalkoen, turkey, kalkoenwit | 100g | 135 | 30 | 1.5 | 0 | 0 | fe | Turkey breast | turkey fillet, turkey breast fillet, turkey steak |
| Kalkoenfilet (vleeswaren, schel) | kalkoen vleeswaren, gerookte kalkoen, schel kalkoen, kalkoen broodbeleg | 25g | 30 | 6 | 0.4 | 1 | 0 | - | Turkey breast (deli meat, slice) | turkey slices, sliced turkey, turkey cold cuts, turkey lunch meat |
| Biefstuk (rund) | biefstuk, runderbiefstuk, rundsteak | 100g | 220 | 28 | 12 | 0 | 0 | fe, zn | Beef steak (lean) | lean steak, rump steak, sirloin steak |
| Entrecote (rund) | entrecote, rib eye, ribeye | 100g | 270 | 26 | 18 | 0 | 0 | fe, zn | Entrecôte (rib-eye steak) | rib-eye steak, ribeye steak |
| Steak (rund) | steak, rundsteak, runderlapje | 100g | 230 | 27 | 13 | 0 | 0 | fe, zn | Steak (beef) | beef steak |
| Gehakt rund (gebraden) | rundsgehakt, rundergehakt, runds gehakt, gebraden gehakt | 100g | 250 | 25 | 17 | 0 | 0 | fe, zn | Beef mince (fried) | minced beef, ground beef, cooked beef mince |
| Gehakt half-om-half | gehakt, half-om-half, gemengd gehakt, gehakt gemengd | 100g | 270 | 23 | 19 | 0 | 0 | fe, zn | Mixed pork and beef mince | mince, minced meat, ground meat, mixed mince |
| Varkenshaasje | varkenshaas, varken haas, porkfilet, mignonnette | 100g | 145 | 22 | 6 | 0 | 0 | fe, b12 | Pork tenderloin | pork fillet |
| Beenhem (vleeswaren, schel) | beenham, hesp, hesp schel, gekookte ham, broodbeleg ham, ham, gekookte hesp, hesp plak, ham plak, schouderham, achterham | 25g | 30 | 5 | 1 | 0 | 0 | - | Cooked ham (deli meat, slice) | ham slice, sliced ham, boiled ham, sandwich ham |
| Spek gebakken | spek, spekreepjes, lardons, gebakken spek | 50g | 220 | 14 | 18 | 0 | 0 | - | Lardons, fried | bacon bits, bacon pieces, fried bacon, bacon lardons, pancetta cubes |
| Bacon | bacon, spek engels, ontbijtspek | 30g | 130 | 9 | 10 | 0 | 0 | - | Bacon | streaky bacon, bacon rashers, breakfast bacon |
| Hamburger (rund) | hamburger, burger, rundsburger, beefburger | 150g | 380 | 27 | 28 | 2 | 0 | fe, zn | Hamburger (beef) | beef burger, burger patty |
| Worst (chipolata) | worst, chipolata, braadworst, merguez | 80g | 210 | 12 | 17 | 1 | 0 | - | Sausage (chipolata) | sausages, pork sausage, banger |
| Salami (schel) | salami, salami schel, chorizo dun | 15g | 60 | 3 | 5 | 0 | 0 | - | Salami (slice) | salami slice |
| Kipcurry (gerecht) | kipcurry, kip curry, curry kip | 200g | 350 | 30 | 18 | 18 | 2 | fe | Chicken curry (dish) | curry chicken |
| Ribbetje BBQ | ribbetjes, spare ribs, spareribs, ribs bbq | 200g | 480 | 32 | 38 | 5 | 0 | fe | BBQ ribs | barbecue ribs, pork ribs |
| Kalfsburger | kalfsburger, kalfsbiefstuk, kalfs burger, kalfsvlees burger | 130g | 280 | 24 | 19 | 2 | 0 | fe, b12 | Veal burger | - |
| Rosbief (vleeswaren, schel) | rosbief, roastbeef | 25g | 35 | 6 | 1 | 0 | 0 | fe | Roast beef (deli meat, slice) | roast beef slices, sliced roast beef |
| Kippenwit (vleeswaren, schel) | kippenwit, kip schel, kip vleeswaren | 25g | 28 | 5.5 | 0.5 | 0 | 0 | - | Chicken breast (deli meat, slice) | chicken slices, sliced chicken, chicken cold cuts, chicken lunch meat |
| Pate | pate, paté, leverkaas, leverpate | 50g | 160 | 7 | 13 | 2 | 0 | fe, b12 | Pâté | liver pate, meat pate |
| Americain (vleeswaren, schel) | americain, filet americain, prepare | 25g | 60 | 4 | 5 | 0 | 0 | fe | Filet americain (Belgian raw beef spread) | steak tartare spread, beef tartare, raw beef spread |
| Filet danvers (schel) | filet danvers, filet d anvers, gedroogd rundsvlees | 25g | 35 | 7 | 0.5 | 0 | 0 | fe | Filet d'Anvers (smoked cured beef, slice) | smoked beef, cured beef, antwerp fillet |
| Kipnuggets | kipnuggets, nuggets, chicken nuggets | 150g | 350 | 18 | 20 | 22 | 1 | - | Chicken nuggets | - |
| Cordon bleu | cordon bleu, schnitzel met ham en kaas | 200g | 500 | 26 | 32 | 22 | 1 | cal | Cordon bleu | schnitzel with ham and cheese |
| Schnitzel | schnitzel, escalope, wiener schnitzel | 150g | 380 | 24 | 18 | 22 | 1 | fe | Schnitzel | breaded cutlet, breaded pork, breaded escalope |
| Stoofvlees (gerecht) | stoofvlees, stoverij, carbonnades, vlaams stoofvlees | 250g | 380 | 32 | 18 | 12 | 1 | fe | Stoofvlees (Flemish beef stew, dish) | flemish stew, beef stew, carbonade flamande, beef and beer stew |
| Boulet luikois | boulet, boulets sauce, vleesballetjes luikse | 130g | 350 | 22 | 25 | 5 | 0 | fe | Boulet liégeois (Liège meatball in sauce) | liege meatball, boulets liegeois, meatball in sauce |
| Ardense ham (plak) | ardense ham, ardeense ham, jambon dardenne, rauwe ham ardennen, belgische rauwe ham, ardenner ham | 25g | 58 | 7.5 | 3 | 0 | 0 | b12, zn | Ardennes ham (slice) | belgian cured ham, dry-cured ham, smoked ham |
| Blinde vink (gebakken) | blinde vink, blinde vinken, kalfsvink, blindevink, blinde vinkje, gevulde kalfslap | 100g | 230 | 16 | 17 | 3 | 0 | b12, zn | Blinde vink (stuffed veal roll, fried) | veal olive, beef olive, veal roulade |
| Bloedworst (gebakken) | bloedworst, beuling, pens, black pudding, bloedpens, boudin noir | 100g | 280 | 12 | 23 | 7 | 0 | b12, fe, zn | Black pudding (fried) | blood sausage |
| Boterhamworst (plak) | boterhamworst, boterham worst, vleesworst, broodworst, boterhamworst plak | 25g | 58 | 3 | 4.8 | 1 | 0 | b12 | Luncheon sausage (slice) | luncheon meat, lunch meat, polony |
| Bratwurst (gebakken) | bratwurst, braadworst, duitse worst, grillworst, bratwurstje | 100g | 290 | 13 | 26 | 2 | 0 | b12, zn | Bratwurst (fried) | german sausage |
| Bresaola (plak) | bresaola, gedroogd rundvlees, italiaans rookvlees, gedroogde runderham, bresaola plak | 20g | 34 | 6.5 | 0.8 | 0 | 0 | b12, zn, fe | Bresaola (slice) | air-dried beef, cured beef |
| Casselerrib (plak) | casselerrib, kasseler, casseler, gerookt varkensvlees, gerookte rib, casselerrib plak | 30g | 48 | 6 | 2.5 | 0 | 0 | b12, zn | Kassler (smoked pork loin, slice) | smoked pork, gammon |
| Cervelaatworst (plak) | cervelaat, cervelaatworst, servelaat, cervelat, cervelas, cervelaat plak | 30g | 110 | 5 | 9.5 | 1 | 0 | b12, zn | Cervelat sausage (slice) | summer sausage |
| Chorizo (plak) | chorizo, spaanse worst, chorizoworst, gedroogde chorizo, spanish sausage, chorizo plak | 30g | 135 | 7 | 11 | 1 | 0 | b12, zn | Chorizo (slice) | - |
| Coppa (plak) | coppa, coppa di parma, gedroogde nekham, italiaanse coppa, coppa ham, coppa plak | 25g | 78 | 6 | 6 | 0 | 0 | b12, zn | Coppa (slice) | capocollo, cured pork neck |
| Droge worst | droge worst, fuet, gedroogde worst, salami stick, boerenmetworst, droge metworst, droge worstjes, saucisson | 30g | 135 | 7 | 11 | 1 | 0 | b12, zn | Dry sausage | dried sausage, cured sausage |
| Eendenborst (gebakken) | eendenborst, eendenfilet, duck breast, eendenborstfilet, gebakken eend, magret de canard | 100g | 200 | 24 | 11 | 0 | 0 | b12, zn, fe | Duck breast (fried) | pan-fried duck, duck fillet |
| Eendenbout (geconfijt) | eendenbout, confit de canard, duck leg, gekonfijte eend, eendenpoot, eendenboutje | 100g | 250 | 22 | 18 | 0 | 0 | b12, fe | Duck leg (confit) | duck confit, confit duck |
| Frikandel (gefrituurd) | frikandel, frikadel, fricandel, frituur frikandel, frikandelletje, frikandel speciaal, worstje frituur | 100g | 280 | 11 | 24 | 7 | 1 | b12 | Frikandel (deep-fried minced-meat sausage) | chip shop sausage, fried sausage, curryworst |
| Gehaktbal (rund, gebakken) | gehaktbal, gehaktballen, meatball, bal gehakt, gehaktballetje, vleesbal, gehaktbal rund | 100g | 270 | 17 | 20 | 5 | 0 | b12, zn, fe | Meatball (beef, fried) | meatballs, beef meatball |
| Gehaktballetjes (in tomatensaus) | gehaktballetjes, balletjes in tomatensaus, meatballs, mini gehaktballetjes, balletjes, gehaktballen tomaat | 150g | 210 | 13 | 13 | 10 | 1 | b12, fe | Meatballs (in tomato sauce) | small meatballs, mini meatballs |
| Gehaktbrood (gebakken) | gehaktbrood, meatloaf, vleesbrood, gehaktcake, gebakken gehaktbrood | 100g | 250 | 16 | 18 | 6 | 0 | b12, fe, zn | Meatloaf (baked) | meat loaf |
| Gerookte kalkoenworst (plak) | kalkoenworst, gerookte kalkoenworst, turkey sausage, kalkoenworst plak, kalkoenboterhamworst | 25g | 35 | 4.5 | 1.5 | 0.5 | 0 | b12, zn | Smoked turkey sausage (slice) | - |
| Grillworst (plak) | grillworst, grilworst, grilled sausage, grillworstje, vleeswaren grillworst, grillworst plak | 30g | 85 | 4 | 7 | 1 | 0 | b12, zn | Grillworst (grilled sausage, slice) | - |
| Half-om-half gehakt (gebakken) | half-om-half gehakt, half om half, h-o-h gehakt, gemengd gehakt, gehakt half om half, hoh gehakt, half-om-half | 100g | 260 | 19 | 20 | 0 | 0 | b12, zn, fe | Mixed pork and beef mince (fried) | mince, minced meat, ground meat, mixed mince, cooked mince |
| Hele kip (geroosterd) | hele kip, gegrilde kip, grillkip, gebraden kip, roast chicken, braadkip, rotisserie kip, gegrilde hele kip | 100g | 215 | 22 | 14 | 0 | 0 | b12, zn | Whole chicken (roasted) | rotisserie chicken, roasted chicken |
| Hotdogworst | hotdogworst, hotdog worst, hot dog, frankfurter worst, hotdogworstje, wiener, hotdog sausage | 50g | 135 | 6 | 12 | 1 | 0 | b12, zn | Hot dog sausage | hot dogs, frankfurter sausage |
| Kalfslapje (gebakken) | kalfslapje, kalfsvlees, kalfslap, veal, kalfsschnitzel, kalfsoester, kalfslapjes, mager kalfsvlees | 100g | 172 | 27 | 7 | 0 | 0 | b12, zn | Veal escalope (fried) | veal steak, veal cutlet |
| Kalkoenfilet gerookt (plak) | gerookte kalkoenfilet, kalkoen gerookt, smoked turkey, gerookte kalkoen, kalkoenrookvlees, kalkoenfilet plak | 25g | 26 | 5 | 0.5 | 0.3 | 0 | b12, zn | Smoked turkey breast (slice) | smoked turkey slices |
| Kalkoengehakt (gebakken) | kalkoengehakt, gehakt kalkoen, turkey mince, gemalen kalkoen, mager kalkoengehakt, kalkoenengehakt | 100g | 150 | 20 | 7 | 0 | 0 | b12, zn | Turkey mince (fried) | minced turkey, ground turkey |
| Kalkoenrollade (gebraden) | kalkoenrollade, kalkoen rollade, turkey roll, gevulde kalkoen, kalkoenrol, kerstrollade kalkoen | 100g | 150 | 22 | 6 | 1 | 0 | b12, zn | Turkey roll (roasted) | turkey roulade, rolled turkey roast, turkey joint |
| Kip cordon bleu (gebakken) | kip cordon bleu, chicken cordon bleu, kipcordon, gevulde kipfilet ham kaas, cordon bleu kip | 100g | 240 | 16 | 15 | 11 | 1 | b12, cal | Chicken cordon bleu (fried) | - |
| Kipdijfilet | kipdij, kipdijen, kippendij, kippendijen, kipdijfilet, chicken thigh, kippendijfilet, dijfilet kip | 100g | 177 | 18.5 | 11 | 0 | 0 | b12, zn, fe | Chicken thigh fillet | chicken thighs, boneless chicken thigh |
| Kipfilet gerookt (vleeswaren, plak) | gerookte kipfilet, kipfilet gerookt, smoked chicken, rookkip, kiprookvlees, gerookte kip plak | 100g | 110 | 22 | 2 | 1 | 0 | b12, zn | Smoked chicken breast (deli meat, slice) | smoked chicken slices |
| Kipgehakt | kipgehakt, gehakt kip, chicken mince, kippengehakt, mager kipgehakt, gemalen kip | 100g | 143 | 19 | 7 | 0 | 0 | b12, zn | Chicken mince | minced chicken, ground chicken |
| Kipgyros (gekruid, gebakken) | kipgyros, kip gyros, gyros kip, chicken gyros, kipgyrosvlees, gyros kippenvlees | 100g | 185 | 19 | 11 | 2 | 0 | b12, zn | Chicken gyros (seasoned, fried) | - |
| Kiphaasjes (gebakken) | kiphaasjes, kiphaasje, chicken inner fillet, kipfilethaasjes, mini kipfilet, kiphaas | 100g | 150 | 24 | 5 | 1 | 0 | b12, zn | Chicken mini fillets (fried) | chicken tenders, chicken tenderloins, chicken inner fillets |
| Kippenbout | kippenbout, kippenbouten, drumstick, kippepoot, kippenpoot, bout kip, chicken drumstick, kippenboutje, kippenbil, kippenbillen | 100g | 172 | 18 | 11 | 0 | 0 | b12, zn | Chicken leg | chicken legs, drumsticks, chicken leg quarter |
| Kippenvleugel | kippenvleugel, kippenvleugels, chicken wing, chicken wings, kipvleugel, kipvleugels, wings, kippenvleugeltjes | 100g | 203 | 18 | 14.5 | 0 | 0 | b12, zn | Chicken wing | - |
| Kipshoarma (gekruid, gebakken) | kipshoarma, kip shoarma, chicken shoarma, shoarma kip, kipshoarmavlees, shoarma kippenvlees | 100g | 185 | 19 | 11 | 2 | 0 | b12, zn | Chicken shawarma (seasoned, fried) | chicken kebab meat |
| Kipworst (gebakken) | kipworst, kipworstjes, kippenworst, chicken sausage, kipsaucijs, kipworstje | 100g | 190 | 16 | 13 | 2 | 0 | b12, zn | Chicken sausage (fried) | - |
| Knakworst | knakworst, knakworstjes, knackworst, unox knakworst, frankfurter, vienna sausage, knakworstje, worstje blik | 50g | 130 | 6 | 11 | 1 | 0 | b12, zn | Knakworst (small frankfurter) | frankfurters, tinned hot dogs, canned hot dogs, cocktail sausage |
| Konijn (gestoofd) | konijn, konijnenvlees, konijnenbout, rabbit, gestoofd konijn, konijnenboutje, lapin | 100g | 175 | 29 | 6 | 0 | 0 | b12, zn, fe | Rabbit (stewed) | braised rabbit |
| Lamsbout (gebraden) | lamsbout, lamsboutje, leg of lamb, gebraden lamsbout, lamsvlees bout | 100g | 215 | 26 | 12 | 0 | 0 | b12, zn, fe | Leg of lamb (roasted) | roast lamb, lamb leg |
| Lamsgehakt (gebakken) | lamsgehakt, gehakt lam, lamb mince, gemalen lamsvlees | 100g | 280 | 21 | 21 | 0 | 0 | b12, zn, fe | Lamb mince (fried) | minced lamb, ground lamb |
| Lamskotelet (gebakken) | lamskotelet, lamskoteletje, lamskarbonade, lamb chop, kotelet lam | 100g | 250 | 24 | 17 | 0 | 0 | b12, zn, fe | Lamb chop (fried) | lamb cutlet, lamb chops |
| Lamsracks (gebakken) | lamsrack, lamsracks, rack of lamb, lamskoteletten rack, lamskroon, carre dagneau | 100g | 240 | 24 | 16 | 0 | 0 | b12, zn, fe | Rack of lamb (fried) | lamb rack |
| Leverworst (smeerbaar) | leverworst, smeerleverworst, leverpastei worst, liver sausage, smeerbare leverworst | 20g | 65 | 3 | 5.5 | 1 | 0 | b12, fe | Liver sausage (spreadable) | liverwurst, liver spread |
| Mortadella (plak) | mortadella, mortadela, italiaanse worst, bologna, mortadella ham, mortadella plak | 30g | 92 | 4.5 | 8 | 0.5 | 0 | b12 | Mortadella (slice) | - |
| Parmaham (plak) | parmaham, parma ham, prosciutto, prosciutto di parma, italiaanse rauwe ham, parmaham plak | 25g | 62 | 7 | 3.5 | 0 | 0 | b12, zn | Parma ham (slice) | italian cured ham, dry-cured ham |
| Procureurlapje (gebakken) | procureurlapje, procureur, procureurlap, nekkarbonade, varkensnek, pork collar, collar steak | 100g | 255 | 22 | 18 | 0 | 0 | b12, zn | Pork collar steak (fried) | pork neck steak, pork shoulder steak |
| Pulled chicken (gegaard) | pulled chicken, gepulld kip, getrokken kip, pulled kip, bbq pulled chicken, gepulde kip | 100g | 150 | 24 | 4 | 3 | 0 | b12, zn | Pulled chicken (cooked) | shredded chicken |
| Pulled pork (gegaard) | pulled pork, gepulld varkensvlees, getrokken varkensvlees, pulled varken, bbq pulled pork | 100g | 200 | 24 | 10 | 4 | 0 | b12, zn | Pulled pork (cooked) | shredded pork |
| Riblappen (gestoofd) | riblappen, riblap, gestoofde riblappen, sukade rib, runderlappen, stooflappen, riblappen rund, beef stew | 100g | 215 | 28 | 11 | 0 | 0 | b12, zn, fe | Braising steak, rib (stewed) | stewing beef, braised beef, stewing steak |
| Rookworst (gekookt) | rookworst, gelderse rookworst, unox rookworst, smoked sausage, gerookte worst, rookworstje | 75g | 215 | 10 | 18 | 2 | 0 | b12, zn | Rookworst (Dutch smoked sausage, cooked) | kielbasa |
| Runderhamburger (gebakken) | runderhamburger, hamburger, gebakken hamburger, beef burger, burger, rundvleesburger, hamburgerschijf, runderburger | 100g | 250 | 20 | 18 | 1 | 0 | b12, zn, fe | Beef burger (fried) | hamburger patty, burger patty |
| Runderrookvlees (plak) | rookvlees, runderrookvlees, gerookt rundvlees, beef bresaola, gerookte runderlap, fricandeau rookvlees | 20g | 30 | 6 | 0.5 | 0 | 0 | b12, zn, fe | Smoked beef (slice) | smoked beef slices, cured smoked beef |
| Saucijs (verse worst, gebakken) | saucijs, verse worst, saucijsjes, saucijzen, braadworst varken, verse braadworst, saucijsje | 100g | 290 | 13 | 25 | 3 | 0 | b12, zn | Fresh sausage (fried) | pork sausage, fried sausage, banger |
| Saucijzenbroodje | saucijzenbroodje, saucijzenbrood, saucijzebroodje, sausage roll, worstenbroodje, saucijs broodje | 100g | 330 | 9 | 21 | 27 | 1 | b12 | Sausage roll (puff pastry) | - |
| Serranoham (plak) | serranoham, serrano, serrano ham, jamon serrano, spaanse ham, gedroogde ham serrano | 25g | 60 | 8 | 3 | 0 | 0 | b12, zn | Serrano ham (slice) | spanish ham, dry-cured ham |
| Shoarmavlees (lam/rund) | shoarmavlees, shoarma, shoarma lam, shoarma rund, gekruid shoarmavlees, doner vlees, shoarma vlees, shawarma | 100g | 230 | 20 | 16 | 2 | 0 | b12, zn, fe | Shawarma meat (lamb/beef) | doner meat, kebab meat |
| Slavink (gebakken) | slavink, slavinken, slavinkje, gehakt in spek, vink | 100g | 280 | 15 | 24 | 2 | 0 | b12, zn, fe | Slavink (mince wrapped in bacon, fried) | bacon-wrapped mince roll |
| Snackworst (droog) | snackworst, snack worst, droge snackworst, worst snack, kabanossi, cabanossi, droge worst snack | 30g | 130 | 7 | 10.5 | 1 | 0 | b12, zn | Snack sausage (dry) | meat stick, pepperami, kabanos |
| Snijworst (plak) | snijworst, snijworstje, gerookte snijworst, boerensnijworst, droge snijworst, snijworst plak | 25g | 95 | 5 | 8 | 1 | 0 | b12, zn | Snijworst (Dutch dry sausage, slice) | sliced dry sausage |
| Speklapje (gebakken) | speklapje, speklap, speklapjes, varkensspeklap, pork belly, buikspek, doorregen speklap | 100g | 320 | 16 | 28 | 0 | 0 | b12, zn | Pork belly slice (fried) | streaky pork, belly pork |
| Sucadelappen (gestoofd) | sucadelappen, sucadelap, sukadelappen, sukade, gestoofde sucadelappen, sucade rund, stoofvlees sucade, sucadelapje | 100g | 220 | 28 | 12 | 0 | 0 | b12, zn, fe | Braising steak, chuck (stewed) | stewing beef, braised beef, chuck steak |
| Varkensgehakt (gebakken) | varkensgehakt, gehakt varken, pork mince, gemalen varkensvlees, varkensgehakt mager | 100g | 250 | 19 | 19 | 0 | 0 | b12, zn | Pork mince (fried) | minced pork, ground pork |
| Varkenskotelet (gebakken) | varkenskotelet, varkenskarbonade, karbonade, pork chop, kotelet, varkenskoteletje, koteletje | 100g | 230 | 24 | 15 | 0 | 0 | b12, zn | Pork chop (fried) | pork cutlet, pork chops |
| Varkenslapje (mager, gebakken) | varkenslapje, varkenslap, varkenslapjes, pork chop, varkensschnitzel, mager varkenslapje, karbonade zonder been | 100g | 195 | 26 | 10 | 0 | 0 | b12, zn | Pork steak (lean, fried) | pork escalope, lean pork, boneless pork chop |
| Witte pens (gebakken) | witte pens, witte beuling, white pudding, boudin blanc, witte worst | 100g | 260 | 11 | 22 | 6 | 0 | b12, zn | White pudding (fried) | white sausage |
| Worstenbrood | worstenbrood, worstebrood, saucijzenbroodje, sausage roll, worstenbroodje, vlaams worstenbrood | 100g | 320 | 9 | 20 | 26 | 1 | b12 | Worstenbrood (Flemish sausage roll) | flemish sausage roll |
| Gepaneerde kip (krokante kip, oven) | krokante kip, kip krokant, kipkrokant, crispy chicken, gepaneerde kip, gepaneerde kipfilet, kippenboomstammetje, kippenboomstammetjes, crunchies kip | 100g | 210 | 16 | 10 | 14 | 1 | b12 | Breaded chicken (crispy chicken, oven) | breaded chicken breast, chicken goujons, chicken tenders, southern fried chicken |
| Kipburger (gebakken, 1 stuk) | kipburger, kippenburger, kip burger, chicken burger, kipburgers | 100g | 200 | 15 | 11 | 10 | 1 | b12 | Chicken burger (fried, 1 piece) | chicken patty |

## 3. VIS EN ZEEVRUCHTEN

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Zalm gegrild | zalm, gegrilde zalm, zalmfilet, salmon | 100g | 210 | 22 | 13 | 0 | 0 | omega-3, vitd, b12 | Salmon, grilled | salmon fillet, grilled salmon |
| Zalm gerookt | gerookte zalm, rookzalm, smoked salmon | 50g | 80 | 12 | 4 | 0 | 0 | omega-3, vitd | Smoked salmon | - |
| Makreel | makreel, mackerel | 100g | 260 | 19 | 20 | 0 | 0 | omega-3, vitd, b12 | Mackerel | - |
| Sardienen in olie | sardienen, sardines, sardine | 90g | 200 | 25 | 11 | 0 | 0 | omega-3, vitd, cal | Sardines in oil | tinned sardines, canned sardines |
| Haring | haring, maatjes, maatjesharing | 100g | 220 | 18 | 16 | 0 | 0 | omega-3, vitd, b12 | Herring | matjes, soused herring |
| Tonijn in water | tonijn blik, tonijn uit blik, blik tonijn, tonijn in water | 80g | 90 | 20 | 1 | 0 | 0 | omega-3 | Tuna in water | tuna, tinned tuna, canned tuna, tuna in brine, tuna in spring water |
| Tonijn vers | tonijn vers, verse tonijn, tonijnsteak, tonijn sashimi | 100g | 130 | 28 | 2 | 0 | 0 | omega-3 | Fresh tuna | tuna steak, tuna sashimi |
| Kabeljauw | kabeljauw, cod, witte vis | 100g | 80 | 18 | 0.7 | 0 | 0 | b12 | Cod | white fish |
| Forel | forel, trout | 100g | 150 | 21 | 7 | 0 | 0 | omega-3, vitd | Trout | - |
| Garnalen gepeld | garnalen, shrimps, gepelde garnalen, noordzeegarnalen | 100g | 100 | 22 | 1 | 0 | 0 | b12 | Prawns, peeled | shrimp, peeled shrimp, peeled prawns, north sea shrimp, grey shrimp |
| Krabsalade (industrieel) | krabsalade, krab salade, surimi salade | 100g | 200 | 8 | 15 | 8 | 0.5 | - | Crab salad (shop-bought) | surimi salad, crab stick salad, seafood salad |
| Mosselen (gerecht 1kg) | mosselen, moules, mosselpot | 1000g | 380 | 60 | 8 | 16 | 0 | fe, b12, omega-3 | Mussels (dish, 1 kg) | pot of mussels, mussel pot |
| Scampi gekookt | scampi, scampis, gamba, scampi diabolique basis | 100g | 100 | 22 | 1 | 0 | 0 | b12 | Scampi (king prawns), cooked | prawns, shrimp, cooked prawns, langoustine tails |
| Surimi | surimi, krabsticks, krabstick | 50g | 50 | 6 | 0.5 | 6 | 0 | - | Surimi | crab sticks, crab stick, seafood sticks |
| Sushi (8 stuks) | sushi, maki, nigiri | 200g | 320 | 9 | 4 | 60 | 1 | - | Sushi (8 pieces) | - |
| Visstick | visstick, vissticks, fishstick, fish finger | 60g | 130 | 7 | 7 | 10 | 0.5 | - | Fish finger | fish fingers, fish stick, fish sticks |
| Vispannetje (gerecht) | vispannetje, vis ovenschotel, waterzooi vis | 250g | 280 | 22 | 12 | 18 | 2 | - | Fish gratin (vispannetje, dish) | fish pie, fish bake, fish casserole |
| Ansjovis (in olie) | ansjovis, ansjovisfilet, anchovis, anchovy, ansjovis in olie, ansjovisjes | 15g | 30 | 4 | 1.5 | 0 | 0 | omega-3 | Anchovies (in oil) | anchovy fillets |
| Coquilles (sint-jakobsschelpen) | coquilles, sint-jakobsschelpen, jakobsschelpen, sint jacobsschelp, scallops, coquille, sint-jakobsvruchten | 100g | 88 | 17 | 0.8 | 2.4 | 0 | b12 | Scallops | king scallops, coquilles st jacques |
| Dorade (filet) | dorade, doradefilet, dorade filet, goudbrasem, sea bream, dorade royale | 100g | 96 | 19 | 2 | 0 | 0 | b12, omega-3 | Sea bream (fillet) | gilthead bream |
| Fishfingers / vissticks (gebakken) | fishfingers, vissticks, vis sticks, fish fingers, gepaneerde visreepjes, iglo vissticks, visstick | 100g | 235 | 13 | 11 | 19 | 1 | - | Fish fingers (fried) | fish sticks |
| Gamba's (gepeld, gekookt) | gamba, gamba's, gambas, grote garnalen, king prawns, reuzengarnalen, gepelde gamba's | 100g | 99 | 21 | 1.4 | 0.2 | 0 | b12, zn | King prawns (peeled, cooked) | jumbo shrimp, large prawns, tiger prawns |
| Garnalenkroket | garnalenkroket, garnaalkroket, garnalenkroketje, shrimp croquette, garnaalkroketten | 60g | 150 | 5 | 9 | 12 | 0.6 | - | Shrimp croquette | prawn croquette, belgian shrimp croquette |
| Gerookte forel (filet) | gerookte forel, forelfilet gerookt, smoked trout, gerookte forelfilet, forel gerookt | 100g | 165 | 21 | 9 | 0 | 0 | omega-3, b12, vitd | Smoked trout (fillet) | - |
| Gerookte heilbot | gerookte heilbot, heilbot gerookt, smoked halibut, gerookte heilbotfilet | 100g | 135 | 21 | 5 | 0 | 0 | omega-3, b12, vitd | Smoked halibut | - |
| Gerookte makreel (filet) | gerookte makreel, makreelfilet gerookt, smoked mackerel, gerookte makreelfilet, makreel gerookt | 100g | 230 | 19 | 17 | 0 | 0 | omega-3, vitd, b12 | Smoked mackerel (fillet) | - |
| Gerookte zalmsnippers | zalmsnippers, gerookte zalmsnippers, zalmreepjes, smoked salmon bits, zalmsnippertjes | 100g | 180 | 22 | 10 | 0 | 0 | omega-3, vitd, b12 | Smoked salmon trimmings | smoked salmon pieces, smoked salmon strips |
| Haringfilet (zoetzuur, Hollandse nieuwe) | hollandse nieuwe, maatjesharing, maatjes, zoute haring, nieuwe haring, maatjesfilet | 100g | 210 | 17 | 15 | 1 | 0 | omega-3, vitd, b12 | Herring fillet (soused, Dutch new herring) | matjes herring, salted herring, new herring |
| Heilbot (filet) | heilbot, heilbotfilet, heilbot filet, halibut, heilbotje | 100g | 110 | 21 | 2.3 | 0 | 0 | b12, omega-3 | Halibut (fillet) | - |
| Inktvis (calamari, gefrituurd) | calamari, inktvis, inktvisringen, calamares, gefrituurde inktvis, squid, pijlinktvis | 100g | 175 | 15 | 7 | 13 | 0.5 | b12, zn | Squid (calamari, deep-fried) | fried calamari, squid rings |
| Kabeljauwfilet (gebakken) | kabeljauw, kabeljauwfilet, gebakken kabeljauw, kabeljauw gebakken, cod, kabeljauwmoot, witvis kabeljauw | 100g | 90 | 21 | 1 | 0 | 0 | b12 | Cod fillet (fried) | fried cod, pan-fried cod |
| Kabeljauwhaakjes (gepaneerd) | kabeljauwhaakjes, vishaakjes, gepaneerde kabeljauw, fishfingers groot, visnuggets kabeljauw | 100g | 215 | 13 | 11 | 17 | 1 | - | Cod pieces (breaded) | breaded cod, cod goujons, cod nuggets |
| Kibbeling | kibbeling, gefrituurde kibbeling, kibbeling vis, gepaneerde kabeljauw, kibbeling met saus | 150g | 340 | 21 | 18 | 24 | 1 | - | Kibbeling (battered fried fish pieces) | battered cod bites, fried fish bites |
| Kokkels | kokkels, kokkel, cockles, kokkeltjes, zeekokkels | 100g | 80 | 14 | 1 | 4 | 0 | fe, b12, zn | Cockles | - |
| Koolvis (filet) | koolvis, koolvisfilet, koolvis filet, pollak, koolvisje, koolvis filet vers | 100g | 81 | 18 | 0.9 | 0 | 0 | b12 | Coley (fillet) | saithe, coalfish |
| Krab (vlees) | krab, krabvlees, krabbenvlees, crab, krabpoten, gekookte krab | 100g | 83 | 18 | 1 | 0 | 0 | b12, zn, omega-3 | Crab (meat) | crab meat, crabmeat |
| Kreeft (gekookt) | kreeft, kreeftvlees, gekookte kreeft, lobster, kreeftje, kreeftstaart | 100g | 90 | 19 | 0.9 | 0 | 0 | b12, zn | Lobster (cooked) | - |
| Lekkerbek | lekkerbek, lekkerbekje, gefrituurde vis, gepaneerde vis, fish lekkerbek, lekkerbekjes | 150g | 360 | 20 | 21 | 24 | 1.2 | - | Lekkerbek (battered fried fish fillet) | battered fish, fried fish |
| Oesters | oesters, oester, oysters, zeeoesters, verse oesters, platte oester | 100g | 68 | 7 | 2 | 4 | 0 | zn, b12, fe, omega-3 | Oysters | - |
| Paling (gerookt) | paling, gerookte paling, palingfilet, aal, gerookte aal, eel | 100g | 280 | 18 | 23 | 0 | 0 | omega-3, vitd, b12 | Smoked eel | - |
| Pangasius (filet) | pangasius, panga, pangasiusfilet, pangafilet, pangasius filet, witvis pangasius | 100g | 90 | 15 | 3 | 0 | 0 | b12 | Pangasius (fillet) | basa, river cobbler |
| Pangasius gepaneerd (visstick stijl) | gepaneerde pangasius, pangasius gepaneerd, gepaneerde witvis, panga gepaneerd | 100g | 195 | 12 | 10 | 15 | 0.8 | - | Breaded pangasius (fish-finger style) | breaded white fish, breaded basa |
| Pollak (filet) | pollak, witte koolvis, pollack, pollakfilet, vlaswijting | 100g | 82 | 18 | 1 | 0 | 0 | b12 | Pollack (fillet) | pollock |
| Rolmops (zure haring) | rolmops, zure haring, zuurharing, pickled herring, haring zuur, rolmopsje | 100g | 190 | 14 | 12 | 6 | 0 | omega-3, vitd, b12 | Rollmops (pickled herring) | rollmop |
| Roodbaars (filet) | roodbaars, roodbaarsfilet, roodbaars filet, redfish, noordzeebaars | 100g | 94 | 19 | 2 | 0 | 0 | b12, omega-3 | Redfish (fillet) | ocean perch, rose fish |
| Sardines in tomatensaus | sardines in tomaat, sardines tomatensaus, sardientjes in tomaat, sardienen tomaat, sardines tomato | 100g | 185 | 17 | 11 | 3 | 0.3 | omega-3, cal, vitd, b12 | Sardines in tomato sauce | - |
| Schol (filet) | schol, scholfilet, schol filet, pladijs, scholletje, plaice | 100g | 86 | 17 | 1.5 | 0 | 0 | b12 | Plaice (fillet) | - |
| Sint-jakobsschelpen gebakken in boter | coquilles gebakken, gebakken sint-jakobsschelpen, scallops gebakken, coquilles in boter | 100g | 140 | 16 | 7 | 3 | 0 | b12 | Scallops fried in butter | pan-fried scallops |
| Tilapia (filet) | tilapia, tilapiafilet, tilapia filet, tilapiavis, witvis tilapia | 100g | 96 | 20 | 1.7 | 0 | 0 | b12 | Tilapia (fillet) | - |
| Tong (vis) | tong, tongfilet, tong vis, zeetong, sole, tongvis | 100g | 86 | 18 | 1.2 | 0 | 0 | b12 | Sole (fish) | dover sole, sole fillet |
| Tonijn in olie (uitgelekt) | tonijn in olie, tonijn olie, tuna in oil, tonijnblik olie, tonijn op olie | 100g | 190 | 25 | 10 | 0 | 0 | b12 | Tuna in oil (drained) | tinned tuna in oil, canned tuna in oil |
| Tonijnsalade | tonijnsalade, tonijn salade, tuna salad, tonijnslaatje, tonijnsla, salade tonijn | 100g | 220 | 11 | 17 | 5 | 0.5 | - | Tuna salad | tuna mayo, tuna mayonnaise |
| Venusschelpen (vongole) | venusschelpen, vongole, clams, venusschelp, vongole verace | 100g | 86 | 15 | 1 | 4 | 0 | fe, b12, zn | Clams (vongole) | - |
| Victoriabaars (nijlbaars filet) | victoriabaars, nijlbaars, victoria baars, nile perch, victoriabaarsfilet | 100g | 94 | 19 | 2 | 0 | 0 | b12 | Nile perch (fillet) | victoria perch |
| Visburger (witvis, gepaneerd) | visburger, vis burger, fish burger, gepaneerde visburger, witvis burger | 100g | 225 | 12 | 12 | 18 | 1 | - | Fish burger (white fish, breaded) | - |
| Visfilet in roomsaus (kant-en-klaar) | visfilet roomsaus, vis in roomsaus, kabeljauw roomsaus, visschotel roomsaus, vis roomsaus | 250g | 290 | 24 | 17 | 10 | 0.5 | b12 | Fish fillet in cream sauce (ready meal) | fish in cream sauce |
| Visnuggets | visnuggets, vis nuggets, fish nuggets, visballetjes gepaneerd, visbites | 100g | 230 | 12 | 13 | 17 | 1 | - | Fish nuggets | fish bites |
| Visstick naturel | visstick naturel, visstick, vis stick, gepaneerde visstick, fish stick, visreepje, visstaafje | 100g | 230 | 13 | 11 | 18 | 1 | - | Fish finger, plain | fish fingers |
| Wijting (filet) | wijting, wijtingfilet, wijting filet, whiting, wijtingvis | 100g | 90 | 18 | 1.3 | 0 | 0 | b12 | Whiting (fillet) | - |
| Wulken (alikruiken) | wulken, alikruiken, kreukels, whelks, wulk, zeeslakken | 100g | 90 | 18 | 0.5 | 2 | 0 | b12, mag, fe | Whelks (winkles) | sea snails, periwinkles |
| Zalm in folie (oven) | zalm folie, zalm uit de oven, ovenzalm, zalm gegaard, zalm papillot, gestoomde zalm, zalm oven | 100g | 210 | 21 | 13 | 0.5 | 0 | omega-3, vitd, b12 | Salmon baked in foil (oven) | oven-baked salmon, baked salmon, steamed salmon, salmon en papillote |
| Zalm uit blik | zalm blik, zalm uit blik, canned salmon, zalm in blik, blikzalm, roze zalm | 100g | 160 | 21 | 8 | 0 | 0 | omega-3, vitd, b12, cal | Tinned salmon | pink salmon |
| Zalmburger | zalmburger, zalm burger, salmon burger, visburger zalm, zalmhamburger | 100g | 195 | 16 | 13 | 4 | 0.5 | omega-3, b12, vitd | Salmon burger | - |
| Zalmsalade | zalmsalade, zalm salade, salmon salad, zalmslaatje, zalmsla, salade zalm | 100g | 230 | 10 | 19 | 5 | 0.5 | omega-3 | Salmon salad | - |
| Zeebaars (filet) | zeebaars, zeebaarsfilet, zeebaars filet, bar, sea bass, zeebaarsje | 100g | 97 | 18 | 2.5 | 0 | 0 | b12, omega-3 | Sea bass (fillet) | seabass, branzino |
| Zeeduivel (staartvis) | zeeduivel, staartvis, lotte, monkfish, zeeduivelfilet, hozemond | 100g | 76 | 15 | 1.5 | 0 | 0 | b12 | Monkfish | anglerfish, monkfish tail |
| Zwaardvis (steak) | zwaardvis, zwaardvissteak, swordfish, zwaardvisfilet, espadon | 100g | 144 | 20 | 7 | 0 | 0 | omega-3, vitd, b12 | Swordfish (steak) | - |

## 4. EIEREN

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Ei gekookt (1) | gekookt ei, hardgekookt ei, zachtgekookt ei, eitje gekookt | 60g | 90 | 7 | 6.5 | 0.5 | 0 | vitd, fe, b12 | Boiled egg (1) | egg, eggs, cooked egg |
| Ei gebakken (1, met boter) | spiegelei, gebakken ei, gebakken eitje, gebakken eieren | 65g | 100 | 7 | 8 | 0.5 | 0 | vitd, fe, b12 | Fried egg (1, with butter) | fried eggs |
| Omelet (2 eieren met boter) | omelet, eieromelet, omeletje | 130g | 220 | 14 | 17 | 1 | 0 | vitd, fe, b12 | Omelette (2 eggs with butter) | - |
| Roerei (2 eieren met melk) | roerei, scrambled eggs, roereieren | 140g | 200 | 14 | 14 | 2 | 0 | vitd, fe, b12, cal | Scrambled eggs (2 eggs with milk) | scrambled egg |
| Eiwitten alleen (1) | eiwit, egg white, eiwit los, enkel eiwit | 35g | 18 | 4 | 0 | 0.3 | 0 | - | Egg white only (1) | egg whites |
| Eiwitshake (1 schep whey) | eiwitshake, protein shake, whey shake, shake whey | 30g | 120 | 24 | 1.5 | 3 | 0 | cal | Protein shake (1 scoop whey) | whey protein shake, whey protein |
| Eiwitshake (1 schep whey + 250ml melk) | eiwitshake melk, whey met melk, protein shake melk | 280g | 240 | 32 | 6 | 15 | 0 | cal, b12 | Protein shake (1 scoop whey + 250 ml milk) | whey with milk, protein shake with milk |
| Quiche lorraine (1 portie) | quiche, quiche lorraine, quiche met spek | 150g | 360 | 12 | 22 | 25 | 1 | - | Quiche lorraine (1 portion) | bacon quiche |
| Eiersalade | eiersalade, eiersla, ei salade | 100g | 230 | 8 | 20 | 2 | 0 | vitd | Egg salad | egg mayo, egg mayonnaise |
| Boerenomelet (portie) | boerenomelet, boeren omelet, omelet met aardappel, omelet met groente en spek, boerenomeletje, omelet boeren, gevulde omelet boeren | 250g | 320 | 18 | 22 | 12 | 2 | vitd, b12 | Farmer's omelette (portion) | country omelette, omelette with potato and bacon |
| Cloud eggs (1 ei) | cloud eggs, cloud egg, wolkeneieren, opgeklopt eiwit met dooier, oeufs nuage, cloudeggs, wolkenei | 60g | 80 | 6.5 | 5.3 | 0.5 | 0 | vitd, b12 | Cloud eggs (1 egg) | - |
| Croque madame (1 stuk) | croque madame, croque-madame, tosti met ei, croquemadame, ham kaas tosti met ei, croque met spiegelei, croque madam | 200g | 450 | 24 | 26 | 28 | 2 | vitd, b12, cal | Croque madame (1 piece) | toastie with fried egg |
| Eggs Benedict (1 muffin met ei) | eggs benedict, egg benedict, ei benedict, gepocheerd ei hollandaise, benedict, eggsbenedict, eieren benedict | 180g | 380 | 16 | 28 | 16 | 1 | vitd, b12 | Eggs Benedict (1 muffin with egg) | poached egg hollandaise |
| Ei hardgekookt (1) | ei hardgekookt, hardgekookt ei, hard boiled egg, hard ei, hardgekookte eieren, hard gekookt eitje, gekookt ei | 55g | 72 | 6.3 | 5 | 0.4 | 0 | vitd, b12 | Hard-boiled egg (1) | hard boiled eggs |
| Ei in bouillon (1) | ei in bouillon, gepocheerd ei bouillon, ei in soep, egg drop, ei in heldere soep, bouillon met ei, eierbouillon | 200g | 95 | 8 | 5.5 | 2 | 0 | vitd, b12 | Egg in broth (1) | egg drop soup, poached egg in broth |
| Ei zachtgekookt (1) | ei zachtgekookt, zachtgekookt ei, soft boiled egg, zacht ei, eitje zachtgekookt, zachtgekookte eieren, dippie ei | 55g | 72 | 6.3 | 5 | 0.4 | 0 | vitd, b12 | Soft-boiled egg (1) | soft boiled eggs, dippy egg, runny egg |
| Eierburrito ontbijt (1 stuk) | eierburrito, breakfast burrito, ontbijtburrito, burrito met ei, eier burrito, egg burrito, ontbijt burrito | 200g | 420 | 19 | 22 | 36 | 3 | vitd, b12, fe | Breakfast egg burrito (1 piece) | - |
| Eierdooier (1) | eierdooier, eidooier, eigeel, dooier, egg yolk, eidooiers, dooiers, eierdooiers | 17g | 55 | 2.7 | 4.5 | 0.6 | 0 | vitd, b12, fe | Egg yolk (1) | egg yolks, yolk |
| Eieren Florentine (portie) | eieren florentine, eggs florentine, ei florentine, gepocheerd ei spinazie, florentine eieren, eggs florentijn, eieren florentijn | 200g | 350 | 17 | 26 | 14 | 2 | vitd, b12, fe | Eggs Florentine (portion) | poached egg with spinach |
| Eierfoeyong (portie) | eierfoeyong, egg foo young, foe yong hai, foeyonghai, chinese omelet, eier foeyong, foeyong | 200g | 280 | 17 | 19 | 8 | 2 | vitd, b12 | Egg foo young (portion) | egg fu yung, chinese omelette |
| Eierkoek (1) | eierkoek, eierkoeken, eierkoekje, koek met ei, eier koek, soft cake egg, eierkoekjes | 55g | 130 | 3 | 1.5 | 26 | 1 | - | Eierkoek (Dutch egg sponge cake, 1) | egg cake, soft sponge cake |
| Eiermuffin (1 stuk) | eiermuffin, egg muffin, ei muffin, eimuffin, eiermuffins, omelet muffin, frittata muffin, egg bites | 60g | 95 | 8 | 6.5 | 1.5 | 0 | vitd, b12 | Egg muffin (1 piece) | - |
| Eiernog alcoholvrij (glas) | eiernog, eggnog, eiernogje, advocaat alcoholvrij, eierdrank, egg nog, eierdrankje | 150ml | 200 | 7 | 9 | 22 | 0 | vitd, b12, cal | Eggnog, alcohol-free (glass) | non-alcoholic eggnog |
| Eierpannenkoek (1 stuk) | eierpannenkoek, ei pannenkoek, eierpannekoek, dunne pannenkoek ei, eierpannenkoeken, omelet pannenkoek, eierpannekoeken | 120g | 215 | 11 | 11 | 18 | 1 | vitd, b12 | Egg pancake (1 piece) | thin egg crepe |
| Eiersalade met avocado (portie) | eiersalade met avocado, avocado eiersalade, ei avocado salade, eier avocado salade, gezonde eiersalade, avocado egg salad, eiersalade avocado | 100g | 180 | 8 | 15 | 2 | 2 | vitd, b12, kal | Egg salad with avocado (portion) | - |
| Eiersalade met tonijn (portie) | eiersalade met tonijn, ei tonijnsalade, tonijn eiersalade, ei tonijn salade, eier tonijn salade, tonijnsalade met ei, eiersalade tonijn | 100g | 215 | 13 | 17 | 2 | 0 | vitd, b12, omega-3 | Egg salad with tuna (portion) | tuna egg salad |
| Eiersalade naturel (portie) | eiersalade, eiersalade naturel, ei salade, egg salad, eiersalade mayonaise, eiersla, eiersalade naturel ah, gevulde eiersalade | 100g | 230 | 9 | 21 | 2 | 0 | vitd, b12 | Egg salad, plain (portion) | egg mayo, egg mayonnaise |
| Eierwrap (1 stuk) | eierwrap, egg wrap, ei wrap, wrap met ei, eierwraps, ontbijtwrap ei, wrap ei | 150g | 290 | 14 | 14 | 26 | 2 | vitd, b12 | Egg wrap (1 piece) | - |
| Eiwitdrank kant-en-klaar (flesje) | eiwitdrank flesje, protein egg drink, eiwit shake kant en klaar, vloeibaar eiwit drank, proteine drankje, egg protein drink, eiwitdrankje | 250ml | 120 | 25 | 1 | 3 | 0 | b12, cal | Protein drink, ready-to-drink (bottle) | ready to drink protein shake |
| Eiwitomelet (4 eiwitten) | eiwitomelet, eiwit omelet, omelet eiwitten, egg white omelette, proteine omelet, witomelet, omelet van eiwitten | 140g | 75 | 16 | 0.5 | 1 | 0 | - | Egg white omelette (4 egg whites) | - |
| Eiwitpannenkoek (2 stuks) | eiwitpannenkoek, protein pancake, proteine pannenkoek, eiwitpannenkoeken, fitness pannenkoek, eiwit pannenkoek, proteinepannenkoek | 150g | 230 | 22 | 7 | 18 | 2 | b12, cal | Protein pancake (2 pieces) | protein pancakes |
| Eiwitwafel (1 stuk) | eiwitwafel, protein waffle, proteine wafel, eiwit wafel, fitness wafel, protein waffel, eiwitwafels | 70g | 150 | 13 | 5 | 14 | 2 | b12, cal | Protein waffle (1 piece) | - |
| Frittata (portie) | frittata, fritata, italiaanse omelet, ovenomelet, frittatta, frittata groente, frittata met groente | 200g | 280 | 18 | 20 | 6 | 1 | vitd, b12, cal | Frittata (portion) | italian omelette, oven omelette |
| Gebakken ei met spek en avocado (portie) | ei met spek en avocado, ei avocado spek, gebakken ei avocado, brunchbord ei, ei spek avocado, avocado bacon egg, ei spek avocado bord | 180g | 340 | 14 | 30 | 5 | 4 | vitd, b12, kal | Fried egg with bacon and avocado (portion) | egg bacon avocado |
| Gekookt ei medium (1) | gekookt ei, gekookt eitje, medium ei, gekookte eieren, boiled egg, ei gekookt, gekookt ei medium, eitje gekookt | 55g | 72 | 6.3 | 5 | 0.4 | 0 | vitd, b12 | Boiled egg, medium (1) | medium boiled egg, eggs |
| Gepocheerd ei (1) | gepocheerd ei, gepocheerde eieren, poached egg, gepocheerd, ei gepocheerd, eitje gepocheerd, gepocheerde eitjes | 55g | 72 | 6.3 | 5 | 0.4 | 0 | vitd, b12 | Poached egg (1) | poached eggs |
| Gevulde eieren (2 helften) | gevulde eieren, deviled eggs, gevuld ei, gevulde eitjes, eieren gevuld, mimosa eieren, gevulde eitjes mayonaise | 60g | 120 | 6.5 | 10 | 1 | 0 | vitd, b12 | Devilled eggs (2 halves) | stuffed eggs |
| Heel ei rauw (1) | heel ei rauw, rauw ei, raw egg, ei rauw, rauwe eieren, los ei, heel ei, ei | 55g | 78 | 6.3 | 5.3 | 0.4 | 0 | vitd, b12 | Whole egg, raw (1) | egg, eggs, whole egg |
| Japanse tamagoyaki (portie) | tamagoyaki, japanse omelet, gerolde omelet, tamago, japans ei, tamagoyaki omelet, gerolde japanse omelet | 100g | 165 | 11 | 11 | 4 | 0 | vitd, b12 | Japanese tamagoyaki (portion) | japanese rolled omelette |
| Kwarteleieren gekookt (5 stuks) | kwarteleieren, kwartelei, kwarteleitjes, quail eggs, gekookte kwarteleieren, kwartel eieren, gekookt kwartelei | 45g | 70 | 6 | 5 | 0.2 | 0 | vitd, b12, fe | Quail eggs, boiled (5 pieces) | - |
| Mini eierwafeltjes hartig (3 stuks) | mini eierwafels, hartige eierhapjes, eierbites, mini omeletjes, eierwafeltjes, egg bites, eierhapjes | 90g | 150 | 12 | 10 | 2 | 0 | vitd, b12 | Mini savoury egg waffles (3 pieces) | - |
| Omelet groente (2 eieren) | omelet groente, groente omelet, omelet met groenten, vegetarische omelet, omelette legumes, groenteomelet, groentenomelet | 180g | 245 | 16 | 17 | 5 | 2 | vitd, b12 | Vegetable omelette (2 eggs) | veggie omelette |
| Omelet ham-kaas (2 eieren) | omelet ham kaas, ham kaas omelet, omelet met ham en kaas, ham-kaas omelet, omelette ham cheese, hamkaasomelet, omelet ham en kaas | 150g | 340 | 25 | 25 | 2 | 0 | vitd, b12, cal | Ham and cheese omelette (2 eggs) | - |
| Omelet met champignons (2 eieren) | omelet met champignons, champignonomelet, omelet paddenstoelen, mushroom omelette, omelet zwammen, champignon omelet, champignonsomelet | 170g | 215 | 15 | 16 | 3 | 1 | vitd, b12 | Mushroom omelette (2 eggs) | - |
| Omelet met kaas (2 eieren) | omelet met kaas, kaasomelet, cheese omelette, omelet kaas, kaas omelet, kaasomeletje, omelet gekruld kaas | 140g | 310 | 20 | 25 | 1.5 | 0 | vitd, b12, cal | Cheese omelette (2 eggs) | - |
| Omelet met spinazie en feta (2 eieren) | omelet spinazie feta, spinazie omelet, feta omelet, omelet met spinazie, griekse omelet, spinazie feta omelet, omelet feta spinazie | 180g | 275 | 18 | 20 | 4 | 2 | vitd, b12, cal, fe | Spinach and feta omelette (2 eggs) | greek omelette |
| Omelet naturel (2 eieren) | omelet, omelet naturel, plain omelette, gewone omelet, omeletje, omelet natuur, eieromelet, omelette | 130g | 230 | 13 | 19 | 1 | 0 | vitd, b12 | Plain omelette (2 eggs) | - |
| Onsen ei (1) | onsen ei, onsen egg, onsen tamago, japans gepocheerd ei, slow cooked egg, onsenei, onsen eitje | 55g | 72 | 6.3 | 5 | 0.4 | 0 | vitd, b12 | Onsen egg (1) | - |
| Ovenei (1 ei in ovenschaaltje) | ovenei, oven ei, gebakken ei oven, baked egg, ei uit de oven, oeufs cocotte, oveneitje, ei in de oven | 70g | 110 | 7 | 8.5 | 1 | 0 | vitd, b12 | Baked egg (1 egg in a ramekin) | shirred egg, oeufs en cocotte |
| Pannenkoek naturel (1) | pannenkoek, pannenkoek naturel, pannekoek, plain pancake, dunne pannenkoek, pannenkoeken, pannenkoek natuur, flensje | 100g | 220 | 7 | 7 | 32 | 1 | b12 | Plain pancake (1) | pancakes, crepe |
| Roerei met boter (2 eieren) | roerei, roerei met boter, scrambled eggs, roereieren, roer ei, roereitjes, geroerd ei, roerei boter | 120g | 250 | 13.5 | 21.5 | 1.5 | 0 | vitd, b12 | Scrambled eggs with butter (2 eggs) | - |
| Roerei met kaas (2 eieren) | roerei met kaas, scrambled eggs cheese, roerei kaas, cheesy scrambled eggs, roereieren kaas, ei kaas roerei, kaas roerei | 140g | 280 | 19 | 22 | 2 | 0 | vitd, b12, cal | Scrambled eggs with cheese (2 eggs) | - |
| Roerei met zalm (portie) | roerei met zalm, scrambled eggs salmon, roerei zalm, ei met gerookte zalm, roereieren zalm, eieren zalm, roerei gerookte zalm | 160g | 280 | 22 | 20 | 1 | 0 | vitd, b12, omega-3 | Scrambled eggs with salmon (portion) | scrambled eggs with smoked salmon |
| Roerei zonder boter (2 eieren) | roerei zonder boter, scrambled eggs droog, roerei droog, roereieren zonder vet, scrambled egg, roer ei zonder boter, roereitjes droog | 120g | 155 | 13 | 11 | 1 | 0 | vitd, b12 | Scrambled eggs without butter (2 eggs) | scrambled eggs no butter |
| Scotch egg (1 stuk) | scotch egg, schotse eieren, ei in gehakt, scotch eggs, gepaneerd ei met worst, scotchegg, schots ei | 120g | 290 | 16 | 20 | 12 | 1 | vitd, b12, fe | Scotch egg (1 piece) | - |
| Shakshuka (portie) | shakshuka, shakshouka, eieren in tomatensaus, chakchouka, eieren tomaat, shaksjoeka, ei in tomatensaus, gepocheerde eieren tomaat, eitjes tomatensaus | 300g | 240 | 14 | 15 | 12 | 3 | vitd, b12, fe | Shakshuka (portion) | eggs in tomato sauce |
| Spek en eieren (portie) | spek en eieren, bacon and eggs, eieren met spek, ham en eieren, spek eieren, baconeggs, ei met spek, eggs and bacon | 150g | 360 | 22 | 29 | 1 | 0 | vitd, b12 | Bacon and eggs (portion) | - |
| Spiegelei met boter (1) | spiegelei, spiegelei met boter, gebakken ei, sunny side up, spiegeleitje, gebakken eitje, ei gebakken, spiegeleieren | 60g | 95 | 6.3 | 8 | 0.4 | 0 | vitd, b12 | Sunny-side-up egg with butter (1) | fried egg, fried eggs |
| Spiegelei zonder boter (1) | spiegelei zonder boter, spiegelei droog, gebakken ei zonder boter, sunny side up, spiegeleitje, ei spiegel zonder vet, gebakken eitje | 55g | 75 | 6.3 | 5.3 | 0.4 | 0 | vitd, b12 | Sunny-side-up egg without butter (1) | fried egg no butter, dry fried egg |
| Strapatsada (Griekse eieren met tomaat) (portie) | strapatsada, kagianas, griekse eieren tomaat, eieren met feta tomaat, strapatsada eieren, sfougato, griekse roerei tomaat | 250g | 250 | 14 | 17 | 9 | 2 | vitd, b12, cal | Strapatsada (Greek eggs with tomato) (portion) | greek scrambled eggs with tomato |
| Tortilla espanola (portie) | tortilla espanola, spaanse tortilla, aardappelomelet, tortilla de patatas, spaanse aardappelomelet, tortilla aardappel, spaanse omelet | 200g | 330 | 14 | 20 | 22 | 2 | vitd, b12 | Spanish tortilla (portion) | spanish omelette, potato omelette |
| Uitsmijter (3 eieren, ham en kaas) | uitsmijter, uitsmijter ham kaas, uitsmijter ham en kaas, uitsmijtertje, eieren op brood ham kaas, gebakken eieren brood, uitsmijters | 330g | 560 | 33 | 32 | 32 | 3 | vitd, b12, cal | Uitsmijter (3 fried eggs on bread, ham and cheese) | fried eggs on bread, open sandwich with fried eggs |
| Vloeibaar eiwit (100ml) | vloeibaar eiwit, liquid egg white, eiwit vloeibaar, eggwhites, vloeibare eiwitten, eiwit uit pak, egg white | 100ml | 50 | 11 | 0.2 | 0.7 | 0 | - | Liquid egg white (100 ml) | liquid egg whites, carton egg whites |
| Wentelteefjes (1 stuk) | wentelteefjes, french toast, wentelteefje, gewenteld brood, verloren brood, pain perdu, gewikkeld brood | 80g | 180 | 6 | 7 | 23 | 1 | b12 | French toast (1 piece) | eggy bread |

## 5. ZUIVEL

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Melk halfvol | melk, halfvolle melk, half volle melk | 200ml | 95 | 7 | 3 | 10 | 0 | cal, vitd, b12 | Semi-skimmed milk | milk, 2% milk, reduced-fat milk, low-fat milk, half-fat milk |
| Melk volle | volle melk, full fat melk | 200ml | 130 | 7 | 7 | 10 | 0 | cal, vitd, b12 | Whole milk | full-fat milk, full cream milk |
| Yoghurt natuur magere | magere yoghurt, light yoghurt, yoghurt 0%, natuuryoghurt mager | 150g | 70 | 7 | 0.2 | 10 | 0 | cal, b12 | Low-fat natural yoghurt | fat-free yoghurt, 0% yoghurt, plain low-fat yogurt, nonfat yogurt, low-fat yogurt, yogurt, yoghurt |
| Yoghurt natuur volle | volle yoghurt, natuuryoghurt, volle natuur yoghurt | 150g | 95 | 5.5 | 5 | 7 | 0 | cal, vitd, b12 | Full-fat natural yoghurt | plain yoghurt, whole milk yogurt, plain yogurt, natural yogurt, yogurt, yoghurt |
| Skyr natuur | skyr, skyr ijslands, ijslandse yoghurt | 150g | 90 | 18 | 0.3 | 6 | 0 | cal, b12 | Skyr, plain | natural skyr, icelandic yoghurt, icelandic yogurt |
| Skyr met fruit | skyr fruit, fruit skyr, skyr met aardbei | 150g | 100 | 16 | 0.3 | 10 | 0.5 | cal, b12 | Skyr with fruit | strawberry skyr |
| Kwark magere | kwark, magere kwark, platte kaas, plattekaas, magere verse kaas, verse kaas mager, plattekaas mager | 150g | 90 | 18 | 0.4 | 5 | 0 | cal, b12 | Low-fat quark (plattekaas) | quark, fat-free quark, fromage frais, fromage blanc, curd cheese |
| Ricotta | ricotta, italiaanse kaas | 100g | 175 | 11 | 13 | 3 | 0 | cal | Ricotta | - |
| Mozzarella | mozzarella, buffalo mozzarella | 100g | 250 | 18 | 19 | 2 | 0 | cal, b12 | Mozzarella | - |
| Mozzarella light | light mozzarella, magere mozzarella | 100g | 180 | 22 | 9 | 2 | 0 | cal, b12 | Light mozzarella | reduced-fat mozzarella, low-fat mozzarella |
| Feta | feta, fetakaas, griekse kaas | 50g | 130 | 7 | 10 | 2 | 0 | cal | Feta | feta cheese, greek cheese |
| Gouda jong | jonge kaas, gouda jong, kaas jong, jong belegen, kaas, plak kaas, kaas plak, sneetje kaas, boterhamkaas, jonge kaas plak | 30g | 110 | 8 | 9 | 0 | 0 | cal, b12 | Gouda, mild (young) | cheese, cheese slice, slice of cheese, young gouda, mild cheese, sandwich cheese |
| Gouda oud | oude kaas, gouda oud, kaas oud, oud belegen | 30g | 120 | 10 | 9 | 0 | 0 | cal, b12 | Gouda, mature (old) | old gouda, aged gouda, mature cheese |
| Parmezaan | parmezaan, parmesan, parmigiano, parmezaanse kaas | 20g | 80 | 7 | 6 | 0 | 0 | cal, b12 | Parmesan | parmesan cheese |
| Cottage cheese | cottage cheese, cottage, huttenkase | 100g | 100 | 12 | 4 | 3 | 0 | cal | Cottage cheese | - |
| Schuddebuikje (zuivel dessert) | schuddebuikje, zuiveldessert, dessertje, fristi | 100g | 110 | 4 | 3 | 17 | 0 | cal | Schuddebuikje (dairy dessert) | dairy dessert, milk dessert |
| Chocomousse Aldi | chocomousse, chocolademousse, mousse chocolade | 100g | 200 | 4 | 12 | 22 | 1 | - | Chocolate mousse (Aldi) | choc mousse |
| Tiramisu ijsje | tiramisu ijs, tiramisu ijsje, ijsje tiramisu | 80g | 220 | 4 | 12 | 24 | 0.5 | - | Tiramisu ice cream | - |
| Slagroom (10g) | slagroom, whipped cream, opgeklopte room | 10g | 35 | 0.2 | 3.5 | 0.5 | 0 | - | Whipped cream (10 g) | squirty cream |
| Brie | brie, brie kaas | 40g | 130 | 8 | 11 | 0.4 | 0 | cal | Brie | - |
| Camembert | camembert | 40g | 120 | 8 | 10 | 0.5 | 0 | cal | Camembert | - |
| Geitenkaas | geitenkaas, chevre, geite kaas, geiten brie | 30g | 100 | 6 | 8 | 0 | 0 | cal | Goat's cheese | goat cheese, goats cheese |
| Blauwschimmel kaas | roquefort, gorgonzola, blauwschimmel, bleu, blue cheese | 30g | 105 | 6 | 9 | 0.5 | 0 | cal | Blue cheese | stilton, blue-veined cheese |
| Vla (vanille) | vla, vanillevla, vla vanille | 150g | 130 | 4.5 | 3 | 21 | 0 | cal | Vanilla custard (vla) | custard, dutch custard |
| Roomijs vanille (bolletje) | vanille ijs, bolletje vanille, ijs vanille, schepijs | 60g | 125 | 2 | 7 | 14 | 0 | cal | Vanilla ice cream (scoop) | ice cream, scoop of ice cream |
| Magnum (1) | magnum, ijsje magnum | 80g | 240 | 3 | 16 | 22 | 0.5 | - | Magnum (1) | magnum ice cream |
| Chocomel (250ml) | chocomel, chocolademelk drank, cecemel | 250ml | 175 | 8 | 5 | 25 | 1 | cal, b12 | Chocomel chocolate milk (250 ml) | chocolate milk |
| Babybel | babybel, mini babybel, babybel kaasje, rood kaasje, babybel original | 20g | 61 | 4.4 | 4.7 | 0 | 0 | cal, b12 | Babybel | mini cheese |
| Ben & Jerry's (ijs) | ben and jerrys, ben en jerrys, ben & jerrys, benenjerry, roomijs ben jerrys, cookie dough ijs | 100ml | 250 | 4 | 14 | 28 | 1 | cal | Ben & Jerry's (ice cream) | cookie dough ice cream |
| Boerenkaas oud | boerenkaas, oude boerenkaas, boerenkaas oud, extra belegen boerenkaas | 100g | 402 | 26 | 33 | 0 | 0 | cal, b12, zn | Farmhouse cheese, mature (boerenkaas) | mature farmhouse gouda, aged farmhouse cheese |
| Boursin (kruidenroomkaas) | boursin, boursin kruiden, kruidenroomkaas, boursin knoflook, boursin ail et fines herbes | 30g | 124 | 2 | 12.5 | 1 | 0 | - | Boursin (herb cream cheese) | garlic and herb cheese |
| Calippo | calippo, calippo ijs, knijpijs, waterijs knijp, calippo orange | 105ml | 100 | 0 | 0 | 24 | 0 | - | Calippo | ice lolly, popsicle, push-up ice lolly |
| Cheddar (plak) | cheddar, cheddar kaas, cheddar plak, cheddar plakjes, engelse kaas, cheddar cheese | 100g | 410 | 25 | 34 | 1.5 | 0 | cal, b12, zn | Cheddar (slice) | - |
| Chocoladevla | chocoladevla, chocovla, chocolade vla, vla chocolade, chocovla campina | 150ml | 135 | 4.5 | 4.5 | 19 | 0.5 | cal | Chocolate custard (chocoladevla) | chocolate vla, chocolate pudding |
| Comte | comte, comté, comte kaas, franse comte | 100g | 417 | 28 | 34 | 0.5 | 0 | cal, b12, zn | Comté | - |
| Cornetto (ijsje) | cornetto, ijshoorntje, hoorntje ijs, cornetto classico, ijswafel, ijshoorn | 90ml | 180 | 2.3 | 10 | 20 | 0.5 | - | Cornetto (ice cream cone) | ice cream cone |
| Creme fraiche | creme fraiche, cremefraiche, crème fraîche, creme fraiche vol, franse zure room | 30g | 89 | 0.7 | 9 | 1 | 0 | - | Crème fraîche | - |
| Creme fraiche light | creme fraiche light, cremefraiche light, magere creme fraiche, light creme fraiche | 30g | 40 | 1 | 3.5 | 1.5 | 0 | - | Light crème fraîche | low-fat creme fraiche, half-fat creme fraiche |
| Drinkyoghurt | drinkyoghurt, drink yoghurt, yoghurt drink, yofresh, goedemorgen drinkyoghurt | 250ml | 160 | 7 | 4 | 24 | 0 | cal, b12 | Drinking yoghurt | yogurt drink, drinkable yogurt |
| Edammer (plak) | edammer, edam, edammer kaas, edammer plak, edammer 30, edammer plakjes | 100g | 340 | 26 | 26 | 0 | 0 | cal, b12, zn | Edam (slice) | edam cheese |
| Emmentaler (plak) | emmentaler, emmental, emmenthaler, zwitserse kaas, emmentaler plak, emmentaler gaten | 100g | 380 | 28 | 30 | 0 | 0 | cal, b12, zn | Emmental (slice) | swiss cheese |
| Geitenkaas zacht (smeer) | geitenkaas smeer, zachte geitenkaas, geiten roomkaas, chevre frais, verse geitenkaas | 30g | 75 | 4 | 6.5 | 0.5 | 0 | cal | Soft goat's cheese (spreadable) | soft goat cheese, fresh goat cheese |
| Geitenyoghurt | geitenyoghurt, geiten yoghurt, yoghurt van geitenmelk, geitemelk yoghurt | 150g | 98 | 6 | 6 | 6 | 0 | cal, b12 | Goat's milk yoghurt | goat yoghurt, goat yogurt |
| Geraspte kaas (jong belegen) | geraspte kaas, geraspte gouda, rasp kaas, kaas geraspt, pizza kaas, geraspte jong belegen | 30g | 105 | 7 | 8.5 | 0 | 0 | cal, b12 | Grated cheese (medium Gouda) | shredded cheese, grated gouda, pizza cheese |
| Geraspte mozzarella | geraspte mozzarella, mozzarella rasp, pizza mozzarella, geraspte mozarella | 30g | 85 | 7 | 6 | 1 | 0 | cal, b12 | Grated mozzarella | shredded mozzarella |
| Griekse yoghurt 0% | griekse yoghurt 0, griekse yoghurt mager, grieks 0, fage 0, magere griekse yoghurt | 150g | 86 | 15 | 0.5 | 5 | 0 | cal, b12 | Greek yoghurt 0% | fat-free greek yogurt, nonfat greek yogurt, low-fat greek yoghurt |
| Griekse yoghurt vol (10%) | griekse yoghurt, greek yogurt, griekse yoghurt vol, grieks yoghurt, volle griekse yoghurt | 150g | 172 | 7 | 15 | 3 | 0 | cal, b12 | Greek yoghurt, full-fat (10%) | full-fat greek yogurt |
| Gruyere | gruyere, gruyère, gruyere kaas, zwitserse gruyere | 100g | 413 | 30 | 32 | 0.4 | 0 | cal, b12, zn | Gruyère | - |
| Halfvolle melk lactosevrij | lactosevrije melk, lactosevrij melk, lactose vrije melk, melk zonder lactose, lactofree melk | 250ml | 115 | 8.5 | 4 | 12 | 0 | cal, b12 | Lactose-free semi-skimmed milk | lactose-free milk, lactose free milk |
| Halloumi | halloumi, haloumi, grillkaas, cypriotische kaas, bakkaas halloumi | 100g | 330 | 22 | 26 | 2 | 0 | cal, b12 | Halloumi | grilling cheese |
| Hangop | hangop, hangop dessert, uitgelekte yoghurt, hangop toetje | 150g | 120 | 7 | 5 | 11 | 0 | cal, b12 | Hangop (strained yoghurt dessert) | strained yoghurt, strained yogurt |
| Havarti | havarti, havarti kaas, deense havarti, havarti plak | 100g | 370 | 24 | 30 | 0 | 0 | cal, b12 | Havarti | - |
| Jong belegen kaas (plak) | jong belegen, jong belegen kaas, belegen kaas, goudse belegen, jong belegen plak, gouda belegen, kaas belegen, belegen plak | 100g | 355 | 25 | 28 | 0 | 0 | cal, b12, zn | Medium Gouda cheese (slice) | medium cheese, semi-mature gouda, cheese slice |
| Kaasblokjes (jong belegen) | kaasblokjes, kaas blokjes, blokjes kaas, borrelkaas, kaasblokjes natuur | 30g | 107 | 7 | 8.7 | 0 | 0 | cal, b12 | Cheese cubes (medium Gouda) | cubed cheese |
| Kaasplak 30+ (jong belegen) | plakjes kaas, kaas plakjes, jong belegen plak, goudse plak, kaasplak 30+, belegen kaas plak | 100g | 350 | 26 | 27 | 0 | 0 | cal, b12, zn | Cheese slice 30+ (medium Gouda) | cheese slices, reduced-fat cheese slice |
| Karnemelk | karnemelk, buttermilk, botermelk, karnemelk mager, karnemelk glas | 250ml | 83 | 8 | 1.5 | 10 | 0 | cal, b12 | Buttermilk | - |
| Kefir natuur | kefir, kefir natuur, kefir melk, drinkkefir, kefirmelk | 250ml | 105 | 9 | 4 | 10 | 0 | cal, b12 | Kefir, plain | natural kefir |
| Kookroom | kookroom, cooking cream, room kookroom, kookroom 15, culinair kookroom | 50ml | 105 | 1.5 | 10 | 2 | 0 | - | Cooking cream | single cream, light cream |
| Kruidenkaas smeer | kruidenkaas, kruidenkaas smeer, roomkaas kruiden, knoflook kruidenkaas, kruidensmeerkaas | 30g | 105 | 2.5 | 10 | 1.5 | 0 | - | Herb cheese spread | herb cream cheese, garlic and herb cream cheese |
| Leerdammer (plak) | leerdammer, leerdammer kaas, leerdammer plak, leerdammer original, leerdammer plakjes | 100g | 363 | 27 | 28 | 0 | 0 | cal, b12 | Leerdammer (slice) | - |
| Maasdammer (plak) | maasdammer, maasdam, maasdammer kaas, maasdammer plak, maasdam plakjes | 100g | 360 | 25 | 28 | 0 | 0 | cal, b12 | Maasdam (slice) | - |
| Magere kwark met fruit | kwark met fruit, fruitkwark, magere kwark fruit, kwark aardbei, vruchtenkwark | 200g | 160 | 15 | 0.4 | 24 | 0.5 | cal, b12 | Low-fat quark with fruit | fruit quark |
| Magere melk | magere melk, mager melk, skim milk, skimmed milk, magere koemelk, melk mager, magere melk glas | 250ml | 88 | 8.5 | 0.3 | 12.5 | 0 | cal, b12 | Skimmed milk | fat-free milk, nonfat milk |
| Mascarpone | mascarpone, mascarpone kaas, italiaanse roomkaas, mascarpone room | 30g | 131 | 1.5 | 13.5 | 1 | 0 | - | Mascarpone | - |
| Milkshake (vanille) | milkshake, milk shake, melkshake, milkshake vanille, vanille milkshake, shake | 250ml | 215 | 7 | 7 | 31 | 0 | cal | Milkshake (vanilla) | - |
| Paneer | paneer, panir, indiase kaas, verse kaas paneer | 100g | 296 | 18 | 23 | 4 | 0 | cal | Paneer | indian cheese |
| Panna cotta | panna cotta, pannacotta, italiaans dessert, panna cotta toetje | 100g | 230 | 3 | 18 | 15 | 0 | - | Panna cotta | - |
| Proteine kwark | proteine kwark, protein kwark, high protein kwark, eiwitkwark, milbona proteine kwark, arla protein kwark | 200g | 130 | 20 | 0.5 | 11 | 0 | cal, b12 | Protein quark | high protein quark |
| Proteine yoghurt | proteine yoghurt, protein yoghurt, high protein yoghurt, eiwityoghurt, milbona proteine yoghurt, arla protein yoghurt, hipro, oikos, ehrmann | 200g | 130 | 20 | 1 | 9 | 0 | cal, b12 | Protein yoghurt | high protein yogurt, protein yogurt |
| Pudding (vanille) | pudding, vanillepudding, pudding vanille, dessertpudding, pudding toetje | 125g | 120 | 3.5 | 3 | 19 | 0 | cal | Pudding (vanilla) | vanilla pudding |
| Raketje (waterijs) | raketje, raket, waterijs, ola raket, split, waterijsje, rocket ijs | 55ml | 50 | 0 | 0 | 12 | 0 | - | Rocket ice lolly (raketje) | ice lolly, popsicle, water ice |
| Rijstpap | rijstpap, rijstpudding, rice pudding, rijstebrij, rijstpap vanille | 150g | 155 | 4.5 | 4 | 24 | 0.5 | cal | Rice pudding | - |
| Roomkaas light (Philadelphia balance) | roomkaas light, philadelphia light, philadelphia balance, light cream cheese, magere roomkaas | 30g | 45 | 2.5 | 3.5 | 1.2 | 0 | - | Light cream cheese (Philadelphia Balance) | low-fat cream cheese, light soft cheese |
| Roomkaas naturel (Philadelphia) | roomkaas, philadelphia, cream cheese, philadelphia naturel, roomkaas naturel, smeerkaas roomkaas | 30g | 76 | 2 | 7 | 1.2 | 0 | - | Cream cheese, plain (Philadelphia) | soft cheese |
| Schepijs chocolade (bolletje) | chocolade ijs, roomijs chocolade, schepijs chocolade, chocolade bolletje ijs, chocolate ice cream | 50g | 110 | 2 | 6 | 12 | 0.5 | - | Chocolate ice cream (scoop) | - |
| Skyr drink (proteine) | skyr drink, kwark drink, proteine drink, arla skyr drink, drink kwark | 250ml | 150 | 14 | 0.5 | 22 | 0 | cal, b12 | Skyr drink (protein) | protein drink |
| Slagroom vloeibaar | slagroom vloeibaar, vloeibare slagroom, room, vloeibare room, whipping cream, slagroom 35 | 30ml | 102 | 0.6 | 10.5 | 1 | 0 | - | Whipping cream, liquid | cream, double cream, heavy cream, liquid cream |
| Smeerkaas naturel | smeerkaas, smeerkaas naturel, kaassmeer, smeltkaas, smeerkaas plakjes, la vache qui rit | 20g | 51 | 2.5 | 4 | 1 | 0 | cal | Cheese spread, plain | processed cheese spread, spreadable cheese, laughing cow |
| Softijs | softijs, soft ijs, draai-ijs, mcflurry, soft serve, zacht ijs | 100g | 190 | 4 | 6 | 30 | 0 | cal | Soft-serve ice cream | soft ice cream, mr whippy |
| Vla halfvol vanille | vla halfvol, halfvolle vla, vanillevla halfvol, light vla, vla halfvol vanille | 150ml | 105 | 4.5 | 2.3 | 16 | 0 | cal | Semi-skimmed vanilla custard (vla) | low-fat custard |
| Volle kwark | volle kwark, kwark vol, volvette kwark, roomkwark | 150g | 150 | 11 | 9 | 4 | 0 | cal, b12 | Full-fat quark | whole milk quark |
| Yoghurt Griekse stijl met fruit | griekse yoghurt fruit, yoghurt griekse stijl, grieks fruit yoghurt, fruityoghurt grieks | 150g | 135 | 5 | 7 | 13 | 0 | cal | Greek-style yoghurt with fruit | greek style yogurt with fruit, fruit yogurt |
| Yoghurt naturel (vol) | volle yoghurt, yoghurt naturel, yoghurt vol, naturel yoghurt, volle yoghurt naturel, full fat yogurt, yoghurt natuur | 150g | 91 | 5.3 | 5.3 | 5.3 | 0 | cal, b12 | Natural yoghurt (full-fat) | plain yoghurt, plain yogurt, whole milk yogurt, natural yogurt, yogurt, yoghurt |
| Yoghurtdrank probiotica (Yakult) | yakult, yoghurtdrank, probiotica drank, yakult flesje, actimel | 65ml | 42 | 0.8 | 0.1 | 9.5 | 0 | - | Probiotic yoghurt drink (Yakult) | probiotic drink, yogurt drink |
| Zure room | zure room, sour cream, zure room vol, zurroom | 30g | 58 | 0.8 | 6 | 1 | 0 | - | Sour cream | soured cream |
| Proteine pudding (high protein) | proteine pudding, proteinepudding, high protein pudding, protein pudding, eiwitpudding, pudding proteine, pudding high protein, milbona high protein pudding, ehrmann pudding | 200g | 150 | 19 | 3 | 10.5 | 0.6 | cal | Protein pudding (high protein) | - |
| Proteine mousse chocolade (high protein) | proteine mousse, proteinemousse, eiwitmousse, high protein mousse, protein mousse, fitmousse, chocolade fitmousse, mousse proteine, chocomousse proteine | 200g | 190 | 19 | 5 | 15 | 1.5 | cal | Chocolate protein mousse (high protein) | - |
| Burrata | burrata, burratina, burrata kaas, verse burrata | 125g | 300 | 18.5 | 25 | 2 | 0 | cal | Burrata | - |

## 6. GROENTEN

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Spinazie rauw | spinazie, rauwe spinazie, verse spinazie, baby spinazie | 100g | 25 | 3 | 0.4 | 1 | 2 | mag, fe, kal | Spinach, raw | fresh spinach, baby spinach, raw spinach |
| Spinazie gekookt | gekookte spinazie, spinazie gestoofd, gestoofde spinazie | 100g | 30 | 4 | 0.5 | 1 | 2.5 | mag, fe, kal | Spinach, cooked | cooked spinach, wilted spinach |
| Broccoli | broccoli, broccolini | 100g | 35 | 3 | 0.4 | 4 | 3 | cal, kal | Broccoli | - |
| Boerenkool | boerenkool, kale, palmkool | 100g | 40 | 3 | 0.7 | 4 | 4 | cal, kal, fe | Kale | curly kale |
| Courgette | courgette, zucchini | 100g | 17 | 1.2 | 0.3 | 2 | 1 | kal | Courgette | - |
| Paprika rood | paprika, rode paprika, paprika gele, paprika groen | 100g | 30 | 1 | 0.3 | 5 | 2 | kal | Red pepper | pepper, bell pepper, red bell pepper, sweet pepper, capsicum |
| Tomaat | tomaat, tomaten, cherrytomaat, kerstomaat, coeur de boeuf, coeur de boeuf tomaat, vleestomaat, trostomaat | 100g | 18 | 0.9 | 0.2 | 3 | 1 | kal | Tomato | tomatoes, cherry tomato, vine tomato, beef tomato |
| Komkommer | komkommer, cucumber | 100g | 15 | 0.7 | 0.1 | 3 | 0.5 | kal | Cucumber | - |
| Wortel | wortel, wortels, wortelen, carrots | 100g | 35 | 0.8 | 0.2 | 7 | 2.5 | kal | Carrot | - |
| Bloemkool | bloemkool, cauliflower | 100g | 25 | 2 | 0.3 | 3 | 2 | kal | Cauliflower | - |
| Champignons | champignons, paddenstoelen, champignon | 100g | 22 | 3 | 0.3 | 3 | 1 | kal, vitd | Mushrooms | button mushrooms, white mushrooms, mushroom |
| Sla | sla, kropsla, ijsbergsla, salade groen, gemengde sla, slamix, sla mix, salademix, slaharten, groene sla, batavia | 100g | 15 | 1 | 0.2 | 2 | 1.3 | kal | Lettuce | salad leaves, mixed salad, green salad, salad mix, iceberg lettuce |
| Rucola | rucola, rocket, arugula | 50g | 13 | 1.3 | 0.3 | 1.5 | 0.8 | cal, kal | Rocket | rocket leaves |
| Avocado | avocado, guacamole basis | 100g | 160 | 2 | 15 | 2 | 7 | mag, kal | Avocado | - |
| Aubergine | aubergine, eggplant | 100g | 25 | 1 | 0.2 | 5 | 3 | kal | Aubergine | - |
| Erwten gekookt | erwten, doperwten, peas, erwtjes | 100g | 85 | 6 | 0.3 | 14 | 5 | mag, fe, kal | Peas, cooked | garden peas, green peas, cooked peas |
| Witte bonen | witte bonen, cannellini, navy beans | 100g | 110 | 8 | 0.5 | 19 | 7 | mag, fe, kal | White beans | haricot beans, cannellini beans |
| Kikkererwten, gekookt | kikkererwten, chickpeas, kikkererwt, garbanzos, kikkererwten nat, kikkererwten nat gewogen, kikkererwten gekookt | 100g | 165 | 9 | 3 | 27 | 8 | mag, fe, kal | Chickpeas, cooked | garbanzo beans, cooked chickpeas, tinned chickpeas, canned chickpeas |
| Linzen (groen/bruin), gekookt | linzen, lentils, groene linzen, groene linzen gekookt, bruine linzen gekookt, linzen nat, linzen nat gewogen, linzen gekookt | 100g | 115 | 9 | 0.4 | 20 | 8 | mag, fe | Lentils (green/brown), cooked | cooked lentils, green lentils, brown lentils |
| Wokgroenten mix | wokgroenten, wok mix, groente mix, roerbak groenten | 100g | 35 | 2 | 0.3 | 6 | 2.5 | kal | Stir-fry vegetable mix | wok vegetables, stir fry vegetables, stir-fry veg |
| Griekse salade (resto-portie) | griekse salade, feta salade, salade grec | 250g | 380 | 12 | 30 | 12 | 4 | cal, kal | Greek salad (restaurant portion) | feta salad |
| Ui | ui, uien, ajuin, rode ui, rode uien | 100g | 40 | 1 | 0.1 | 9 | 1.5 | - | Onion | onions, red onion |
| Knoflook | knoflook, look, look teen | 5g | 7 | 0.3 | 0 | 1.5 | 0.1 | - | Garlic | garlic clove |
| Prei | prei, leek | 100g | 30 | 1.5 | 0.3 | 6 | 2 | kal | Leek | leeks |
| Selder | selder, selderij, bleekselder, selderie | 100g | 16 | 0.7 | 0.2 | 3 | 1.6 | kal | Celery | leaf celery |
| Witloof | witloof, witlof, chicon, brussels lof | 100g | 17 | 1 | 0.1 | 3 | 3 | kal | Chicory (Belgian endive) | belgian endive, endive |
| Rode bieten | rode biet, biet, rode bietjes, beetroot | 100g | 45 | 1.5 | 0.2 | 9 | 2.5 | fe | Beetroot | beet, beets, red beet |
| Pompoen | pompoen, butternut, butternut pompoen, squash | 100g | 30 | 1 | 0.1 | 6 | 1.5 | kal | Pumpkin | butternut squash |
| Zoete aardappel | zoete aardappel, sweet potato, batat, pataat | 100g | 90 | 2 | 0.1 | 20 | 3 | kal | Sweet potato | sweet potatoes, yam |
| Olijven | olijven, olijfjes, zwarte olijven, groene olijven | 30g | 40 | 0.3 | 4 | 0.7 | 1 | - | Olives | black olives, green olives |
| Hummus | hummus, kikkererwtenpasta, houmous | 30g | 70 | 2.5 | 5 | 4 | 1.5 | - | Hummus | - |
| Falafel (3 stuks) | falafel, falafels, kikkererwtenballetjes | 60g | 200 | 7 | 12 | 17 | 3 | fe | Falafel (3 pieces) | chickpea balls |
| Andijvie | andijvie, endive, andijvie rauw, krulandijvie, andijvies | 100g | 17 | 1.3 | 0.2 | 1.5 | 2 | - | Endive (escarole) | escarole, curly endive, frisee |
| Artisjok | artisjok, artisjokken, artichoke, artisjokharten, artisjokbodem | 100g | 47 | 3.3 | 0.2 | 4.5 | 5.4 | mag, kal | Artichoke | artichoke hearts |
| Bietjes gekookt | bietjes gekookt, gekookte bietjes, gekookte rode bieten, cooked beetroot, kant en klaar bietjes | 100g | 43 | 1.6 | 0.2 | 7 | 2.5 | - | Beetroot, cooked | cooked beets, ready-cooked beetroot |
| Bleekselderij | bleekselderij, bleekselder, celery, stengelselderij, selderij stengel | 100g | 16 | 0.7 | 0.2 | 2 | 1.6 | - | Celery sticks | celery stalk |
| Bruine bonen | bruine bonen, bruine boon, brown beans, bruintjes | 100g | 110 | 7.5 | 0.5 | 15 | 6.5 | fe, mag | Brown beans | dutch brown beans |
| Cherrytomaatjes | cherrytomaten, cherrytomaatjes, cherry tomaat, kerstomaatjes, snoeptomaatjes, cherry tomatoes, cherrytomaat, kerstomaat | 100g | 20 | 1 | 0.2 | 3 | 1.2 | - | Cherry tomatoes | cherry tomato |
| Chinese kool | chinese kool, chinakool, napa, chinese cabbage, chinese kolen | 100g | 16 | 1.2 | 0.2 | 1.4 | 1.2 | - | Chinese cabbage | chinese leaf, napa cabbage |
| Coleslaw | coleslaw, koolsalade, witte koolsalade, coleslaw salade | 100g | 150 | 1.2 | 13 | 7 | 2 | - | Coleslaw | cabbage salad |
| Edamame | edamame, sojabonen jong, soja boontjes, edamame bonen, groene sojabonen | 100g | 121 | 11 | 5 | 5 | 5 | fe, mag, kal | Edamame | edamame beans, soya beans, soybeans |
| Gegrilde groenten (mix) | gegrilde groenten, gegrilde groente mix, grilled vegetables, geroosterde groenten, mediterrane groenten | 150g | 120 | 2.5 | 8 | 9 | 3.5 | - | Grilled vegetables (mix) | roasted vegetables, mediterranean vegetables |
| Groene asperges | asperge, asperges, groene asperge, green asparagus, groene asperges | 100g | 20 | 2.2 | 0.2 | 2 | 2.1 | - | Green asparagus | asparagus |
| Jalapeño | jalapeno, jalapenos, jalapeno pepers, groene chili | 15g | 4 | 0.1 | 0.1 | 0.6 | 0.4 | - | Jalapeño | jalapeno pepper, green chilli |
| Kapucijners | kapucijners, kapucijner, marrowfat peas, grauwe erwten | 100g | 99 | 7 | 0.6 | 13 | 6 | fe, mag | Marrowfat peas (kapucijners) | - |
| Kastanjechampignons | kastanjechampignons, kastanjechampignon, chestnut mushrooms, bruine champignons, kastanje champignon | 100g | 22 | 3 | 0.3 | 1 | 2 | kal | Chestnut mushrooms | brown mushrooms, cremini mushrooms |
| Kidneybonen | kidneybonen, kidney bonen, rode bonen, red kidney beans, kidney beans | 100g | 116 | 8.7 | 0.5 | 15 | 7.4 | fe, mag, kal | Kidney beans | red beans |
| Knolselderij | knolselder, knolselderij, celeriac, selderknol, knolselderie | 100g | 42 | 1.5 | 0.3 | 7 | 1.8 | - | Celeriac | celery root |
| Koolrabi | koolrabi, kohlrabi, raapkool, koolrabies | 100g | 27 | 1.7 | 0.1 | 3.7 | 3.6 | - | Kohlrabi | - |
| Lente-ui | lente-ui, bosui, bosuitjes, spring onion, green onion, lente ui, bosuien | 100g | 32 | 1.8 | 0.2 | 5 | 2.6 | - | Spring onion | scallion, scallions, salad onion |
| Little gem sla | little gem, little gem sla, gem lettuce, kropsla klein, sla little gem | 100g | 17 | 1.2 | 0.3 | 1.5 | 1.5 | - | Little gem lettuce | - |
| Mais uit blik | mais, maiskorrels, corn, mais blik, zoete mais, suikermais blik | 100g | 81 | 2.9 | 1 | 14 | 2.5 | - | Sweetcorn, tinned | canned corn, tinned sweetcorn, sweet corn, corn kernels |
| Maiskolf | mais, maiskolf, corn, corn on the cob, maiskolven, suikermais, kolf | 100g | 86 | 3.3 | 1.2 | 15 | 2.7 | mag | Corn on the cob | sweetcorn cob |
| Meiraapjes | meiraapjes, raapjes, raap, turnip, witte raapjes, meiraap, snijraapjes | 100g | 28 | 0.9 | 0.1 | 5 | 2 | - | Baby turnips | turnips |
| Oesterzwammen | oesterzwam, oesterzwammen, oyster mushrooms, oester zwam | 100g | 33 | 3.3 | 0.4 | 3.8 | 2.3 | - | Oyster mushrooms | - |
| Paksoi | paksoi, pak choi, bok choy, paksoy, chinese bladkool | 100g | 13 | 1.5 | 0.2 | 1.2 | 1 | - | Pak choi | - |
| Paprika geel | paprika geel, gele paprika, yellow pepper, paprika, gele paprikas | 100g | 27 | 1 | 0.2 | 4.7 | 1.7 | - | Yellow pepper | bell pepper, yellow bell pepper, sweet pepper, capsicum |
| Pastinaak | pastinaak, pastinaken, parsnip, pinksternakel, pastinaakwortel | 100g | 75 | 1.2 | 0.3 | 13.5 | 4.9 | kal | Parsnip | parsnips |
| Peultjes | peultjes, peultje, mangetout, snow peas, peulen | 100g | 42 | 2.8 | 0.2 | 5.5 | 2.6 | - | Mangetout | snow pea |
| Pompoenblokjes (flespompoen) | flespompoen, butternut, butternut squash, pompoenblokjes, flespompoen blokjes, pompoen | 100g | 45 | 1 | 0.1 | 9.7 | 2 | kal | Butternut squash cubes | diced butternut squash, pumpkin cubes |
| Portobello | portobello, portobellos, grote champignon, portobello paddenstoel | 100g | 26 | 2.5 | 0.4 | 2.3 | 1.3 | kal | Portobello mushroom | - |
| Postelein | postelein, purslane, postelijn, zomerpostelein | 100g | 20 | 2 | 0.4 | 1.5 | 1.5 | omega-3, mag | Purslane | - |
| Raapstelen | raapstelen, turnip greens, raapsteel, raapstelens | 100g | 22 | 1.5 | 0.2 | 2 | 2.4 | cal, fe | Turnip greens | turnip tops |
| Rabarber | rabarber, rhubarb, rabarbersteel, rabarberstelen | 100g | 21 | 0.9 | 0.2 | 2.7 | 1.8 | cal | Rhubarb | - |
| Radijs | radijs, radijsjes, radish, radijsje, radijzen | 100g | 16 | 0.7 | 0.1 | 2 | 1.6 | - | Radish | radishes |
| Ratatouille | ratatouille, groentestoof, franse groentestoof, ratatouile | 200g | 110 | 2.5 | 6 | 11 | 3.5 | - | Ratatouille | vegetable stew |
| Rettich | rettich, daikon, witte rammenas, japanse radijs, witte radijs | 100g | 18 | 0.6 | 0.1 | 2.8 | 1.6 | - | Daikon (white radish) | mooli |
| Rodekool | rodekool, rode kool, red cabbage, rooie kool, rode kolen | 100g | 31 | 1.4 | 0.2 | 4.9 | 2.5 | - | Red cabbage | - |
| Savooikool | savooi, savooikool, groene kool, savoy cabbage, savooien | 100g | 27 | 2 | 0.1 | 3.5 | 3 | - | Savoy cabbage | green cabbage |
| Shiitake | shiitake, shitake, shiitakes, shiitake paddenstoel, shii take | 100g | 34 | 2.2 | 0.5 | 4.3 | 2.5 | - | Shiitake mushrooms | - |
| Sjalot | sjalot, sjalotten, sjalotje, shallot, grijze sjalot | 100g | 72 | 2.5 | 0.1 | 14 | 3.2 | - | Shallot | shallots |
| Snijbiet | snijbiet, snijbieten, swiss chard, warmoes, snijbietblad | 100g | 19 | 1.8 | 0.2 | 1.5 | 1.6 | fe, mag | Swiss chard | chard |
| Snijbonen | snijbonen, snijboon, sliced beans, snij boon | 100g | 33 | 2 | 0.2 | 4 | 3.5 | - | Runner beans | flat beans, sliced runner beans |
| Spaanse peper | spaanse peper, rode peper, chili, chilipeper, hot pepper, pepertje | 15g | 6 | 0.3 | 0.1 | 0.9 | 0.2 | - | Chilli pepper | chili pepper, red chilli, chile |
| Sperziebonen | sperziebonen, sperzieboon, green beans, haricots verts, boontjes, prinsessenbonen | 100g | 31 | 1.8 | 0.2 | 3.6 | 3.4 | - | Green beans | french beans, string beans, fine beans |
| Spitskool | spitskool, puntkool, pointed cabbage, spitskolen | 100g | 28 | 1.5 | 0.2 | 4 | 2.5 | - | Pointed cabbage | sweetheart cabbage, hispi cabbage |
| Spruitjes | spruitjes, spruiten, spruit, spruitje, brussels sprouts, spruitkool | 100g | 43 | 3.4 | 0.3 | 4.4 | 3.8 | - | Brussels sprouts | sprouts |
| Sugarsnaps | sugarsnaps, sugar snaps, suikererwten, snap peas, sugarsnap | 100g | 42 | 2.8 | 0.2 | 5.5 | 2.6 | - | Sugar snap peas | - |
| Taugé | tauge, bean sprouts, sojascheuten, kiemgroente, sojabonen kiemen | 100g | 23 | 3 | 0.2 | 1.5 | 1.8 | - | Bean sprouts | beansprouts |
| Tomatenblokjes uit blik | tomatenblokjes, tomaten blik, gepelde tomaten, chopped tomatoes, tomaat blik, gehakte tomaten | 100g | 24 | 1.2 | 0.2 | 3.8 | 1.3 | - | Chopped tomatoes, tinned | canned tomatoes, tinned tomatoes, diced tomatoes, peeled tomatoes |
| Tuinbonen | tuinbonen, tuinboon, broad beans, fava, fava bonen, labbonen | 100g | 88 | 7.6 | 0.6 | 11 | 5.4 | fe, mag | Broad beans | fava beans |
| Veldsla | veldsla, mache, lamb's lettuce, corn salad, vogelsla | 100g | 21 | 2 | 0.4 | 1.5 | 1.5 | fe | Lamb's lettuce | lambs lettuce |
| Venkel | venkel, venkelknol, fennel, venkels | 100g | 31 | 1.2 | 0.2 | 4.2 | 3.1 | kal | Fennel | - |
| Verse gember | gember, verse gember, ginger, gemberwortel, gimber | 5g | 4 | 0.1 | 0 | 0.9 | 0.1 | - | Fresh ginger | ginger root |
| Witte asperges | asperge, asperges, witte asperge, white asparagus, witte asperges | 100g | 20 | 2.2 | 0.2 | 2 | 2.1 | - | White asparagus | asparagus |
| Witte kool | witte kool, white cabbage, kool, sluitkool, witte kolen | 100g | 25 | 1.3 | 0.1 | 4.1 | 2.5 | - | White cabbage | cabbage |
| Zongedroogde tomaten | zongedroogde tomaten, zongedroogde tomaat, sundried tomatoes, gedroogde tomaat, zongerijpte tomaten | 30g | 63 | 1.4 | 4.2 | 4.5 | 1.2 | - | Sun-dried tomatoes | sun dried tomatoes |
| Zuurkool | zuurkool, sauerkraut, zure kool, zuurkolen | 100g | 19 | 1.1 | 0.1 | 2.5 | 2.9 | - | Sauerkraut | - |
| Zwarte bonen | zwarte bonen, zwarte boon, black beans, frijoles | 100g | 114 | 8 | 0.5 | 15 | 7 | fe, mag | Black beans | - |
| Linzen (groen/bruin), droog gewogen | linzen, groene linzen, bruine linzen, puy linzen, linzen droog, groene linzen droog, bruine linzen droog, droge linzen, droge groene linzen, droge bruine linzen, linzen ongekookt, groene linzen ongekookt, bruine linzen ongekookt, linzen droog gewogen, groene linzen droog gewogen, bruine linzen droog gewogen | 75g | 251 | 18.4 | 0.8 | 37.5 | 8.2 | fe, mag, kal | Lentils (green/brown), dry (uncooked) | dry lentils, green lentils, brown lentils, puy lentils |
| Rode linzen, gekookt | rode linzen, linzen, rode linzen gekookt, red lentils, gekookte linzen, linzen rood, split linzen, rode linzen nat, rode linzen nat gewogen | 150g | 174 | 12 | 0.6 | 27 | 6 | fe, mag, kal | Red lentils, cooked | split red lentils, cooked red lentils |
| Rode linzen, droog gewogen | rode linzen, split linzen, rode linzen droog, droge rode linzen, rode linzen ongekookt, rode linzen droog gewogen | 75g | 259 | 18 | 1.5 | 39 | 8.2 | fe, mag, kal | Red lentils, dry (uncooked) | split red lentils, dry red lentils |
| Kikkererwten, droog gewogen | kikkererwten, kikkererwt, chickpeas, kikkererwten droog, droge kikkererwten, kikkererwten ongekookt, kikkererwten droog gewogen | 75g | 274 | 15.4 | 4.5 | 37.5 | 9 | fe, mag, kal | Chickpeas, dry (uncooked) | dried chickpeas, garbanzo beans |

## 7. FRUIT

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Banaan | banaan, banana, bananen | 120g | 105 | 1.3 | 0.4 | 27 | 3 | kal, mag | Banana | bananas |
| Appel | appel, jonagold, pink lady, granny smith, appels | 150g | 80 | 0.4 | 0.3 | 21 | 4 | - | Apple | apples |
| Peer | peer, peren, conference peer | 150g | 90 | 0.6 | 0.2 | 23 | 5 | kal | Pear | pears |
| Kiwi | kiwi, kiwis | 70g | 45 | 0.8 | 0.4 | 11 | 2 | kal | Kiwi | kiwi fruit |
| Sinaasappel | sinaasappel, orange, appelsien, appelsienen | 130g | 60 | 1.2 | 0.2 | 15 | 3 | kal | Orange | oranges |
| Aardbeien | aardbeien, aardbei, strawberries | 100g | 32 | 0.7 | 0.3 | 8 | 2 | kal | Strawberries | strawberry |
| Druiven | druiven, druif, grapes, witte druiven, blauwe druiven | 100g | 70 | 0.7 | 0.2 | 17 | 1 | kal | Grapes | white grapes, red grapes |
| Bosbessen | bosbessen, blueberries, blauwe bessen | 100g | 57 | 0.7 | 0.3 | 14 | 2.4 | - | Blueberries | blueberry |
| Frambozen | frambozen, framboos, raspberries | 100g | 52 | 1.2 | 0.7 | 12 | 6.5 | - | Raspberries | raspberry |
| Mango | mango, mangos | 150g | 90 | 1.2 | 0.6 | 22 | 2.5 | kal | Mango | - |
| Ananas | ananas, pineapple | 100g | 50 | 0.5 | 0.1 | 13 | 1.4 | kal | Pineapple | - |
| Watermeloen | watermeloen, meloen, watermelon | 200g | 60 | 1.2 | 0.3 | 15 | 0.8 | kal | Watermelon | melon |
| Rozijnen | rozijnen, raisins, krenten | 30g | 90 | 1 | 0.1 | 22 | 1 | kal, fe | Raisins | sultanas, currants |
| Gedroogde dadels | dadels, dadel, medjool, gedroogde dadel | 30g | 85 | 0.5 | 0.1 | 22 | 2 | kal | Dried dates | dates, medjool dates |
| Mandarijn | mandarijn, clementine, mandarijntje | 80g | 35 | 0.7 | 0.2 | 9 | 1.5 | kal | Mandarin | tangerine, satsuma, easy peeler |
| Citroen | citroen, lemon, citroensap | 60g | 18 | 0.7 | 0.2 | 5 | 1.6 | kal | Lemon | lemon juice |
| Granaatappel | granaatappel, pomegranate | 100g | 80 | 1.7 | 1.2 | 19 | 4 | kal | Pomegranate | - |
| Perzik | perzik, peach, nectarine | 150g | 60 | 1.3 | 0.4 | 14 | 2 | kal | Peach | peaches |
| Pruim | pruim, pruimen, prune | 50g | 23 | 0.3 | 0.1 | 6 | 1 | - | Plum | plums |
| Kersen | kersen, kers, cherries | 100g | 65 | 1 | 0.3 | 16 | 2 | kal | Cherries | cherry |
| Vijgen vers | vijgen, vijg, figs, verse vijg | 50g | 35 | 0.4 | 0.2 | 9 | 1.5 | - | Fresh figs | fig, fresh fig |
| Abrikoos (vers) | abrikoos, abrikozen, apricot, apricots, verse abrikoos | 100g | 48 | 1.4 | 0.4 | 9 | 2 | kal | Apricot (fresh) | fresh apricot |
| Abrikozen op siroop | abrikozen op siroop, abrikoos op siroop, abrikoos in blik, canned apricots, abrikozen blik | 120g | 98 | 0.8 | 0.1 | 22 | 1.4 | kal | Apricots in syrup | tinned apricots |
| Ananas op siroop | ananas op siroop, ananas in blik, ananas blik, canned pineapple, ananasschijven | 120g | 84 | 0.5 | 0.1 | 20 | 1 | - | Pineapple in syrup | tinned pineapple, pineapple slices, pineapple rings |
| Appelmoes | appelmoes, appelmoes ongezoet, applesauce, appelcompote, moes | 100g | 62 | 0.2 | 0.1 | 15 | 1.1 | - | Apple sauce | apple puree, apple compote |
| Bananenchips | bananenchips, banaan chips, banana chips, gedroogde banaan, banaanchips | 30g | 156 | 0.7 | 10 | 15 | 2.3 | kal | Banana chips | dried banana |
| Blauwe pruim | blauwe pruim, blauwe pruimen, reine claude, reineclaude, kwetsen, kwets | 100g | 46 | 0.7 | 0.3 | 10 | 1.4 | kal | Blue plum | purple plum, damson |
| Bloedsinaasappel | bloedsinaasappel, bloedsinaasappels, blood orange, rode sinaasappel, sanguinello | 100g | 47 | 0.9 | 0.1 | 9 | 2.4 | cal, kal | Blood orange | - |
| Bramen | bramen, braam, blackberry, blackberries, verse bramen | 100g | 43 | 1.4 | 0.5 | 5 | 5.3 | fe | Blackberries | - |
| Cantaloupemeloen | cantaloupe, cantaloupemeloen, cantaloupe meloen, oranje meloen, muskmelon | 150g | 51 | 1.3 | 0.3 | 11 | 1.4 | kal | Cantaloupe melon | melon |
| Cranberry (vers) | cranberry, cranberries, verse cranberry, veenbes, veenbessen | 100g | 46 | 0.4 | 0.1 | 9 | 3.6 | - | Cranberries (fresh) | fresh cranberries |
| Fruitsalade (vers) | fruitsalade, fruit salade, fruitsla, verse fruitsalade, gemengd fruit, fruitmix | 200g | 120 | 1.6 | 0.4 | 26 | 3.4 | kal | Fruit salad (fresh) | mixed fruit, fresh fruit salad |
| Galiameloen | galiameloen, galia, galia meloen, galiamelon, suikermeloen galia | 150g | 54 | 1.4 | 0.3 | 12 | 1.4 | kal | Galia melon | melon |
| Gedroogde abrikozen | gedroogde abrikozen, gedroogde abrikoos, abrikoos gedroogd, dried apricots, zuidvruchten abrikoos | 30g | 72 | 1 | 0.2 | 15 | 2.2 | fe, kal | Dried apricots | - |
| Gedroogde appelschijfjes | gedroogde appel, appel gedroogd, dried apple, appelschijfjes, appel chips | 30g | 72 | 0.3 | 0.1 | 16 | 2.2 | - | Dried apple slices | apple chips, dried apple rings |
| Gedroogde cranberry's | gedroogde cranberry, gedroogde cranberries, cranberry gedroogd, dried cranberries, craisins | 30g | 92 | 0.1 | 0.4 | 22 | 1.7 | - | Dried cranberries | - |
| Gedroogde mango | gedroogde mango, mango gedroogd, dried mango, mango chips, mango snack | 30g | 96 | 0.7 | 0.4 | 22 | 1.2 | - | Dried mango | - |
| Gedroogde pruimen | gedroogde pruimen, gedroogde pruim, pruim gedroogd, prunes, dried plums, gedroogde pruimedanten | 30g | 72 | 0.7 | 0.1 | 16 | 2.1 | kal, fe | Prunes | - |
| Gedroogde vijgen | gedroogde vijgen, gedroogde vijg, vijg gedroogd, dried figs, zuidvruchten vijg | 30g | 75 | 1 | 0.3 | 15 | 2.8 | cal, fe, kal | Dried figs | - |
| Gekonfijte gember | gedroogde gember, gember gekonfijt, gekonfijte gember, candied ginger, gember snoep, gemberlokjes | 20g | 68 | 0 | 0.1 | 17 | 0.6 | - | Candied ginger | crystallised ginger, stem ginger |
| Gemengde zuidvruchten | zuidvruchten, gemengde zuidvruchten, gedroogd fruit mix, dried fruit mix, gemengd gedroogd fruit | 30g | 92 | 0.8 | 0.3 | 21 | 2 | fe, kal | Mixed dried fruit | - |
| Gojibessen (gedroogd) | gojibessen, goji, goji bessen, gedroogde goji, wolfberry, goji berries | 20g | 69 | 2.8 | 0.8 | 11 | 2.6 | fe | Goji berries (dried) | dried goji berries |
| Grapefruit (pompelmoes) | grapefruit, pompelmoes, roze grapefruit, pomelo, pampelmoes, red grapefruit | 100g | 42 | 0.8 | 0.1 | 9 | 1.6 | kal | Grapefruit | pink grapefruit |
| Guave | guave, guava, guaves, goejaba | 100g | 68 | 2.6 | 1 | 8 | 5.4 | kal, fe | Guava | - |
| Honingmeloen | honingmeloen, honeydew, honing meloen, gele meloen, suikermeloen | 150g | 54 | 0.8 | 0.2 | 13 | 1.2 | kal | Honeydew melon | melon |
| Kaki (sharonfruit) | kaki, sharon, sharonfruit, persimmon, kakifruit, sharon fruit | 100g | 70 | 0.6 | 0.2 | 16 | 3.6 | kal | Persimmon (sharon fruit) | - |
| Kokoschips | kokoschips, kokos chips, coconut chips, kokossnack, geroosterde kokos | 20g | 130 | 1.3 | 12 | 3 | 2.7 | mag | Coconut chips | toasted coconut flakes |
| Kruisbessen | kruisbessen, kruisbes, stekelbes, stekelbessen, gooseberry, gooseberries | 100g | 44 | 0.9 | 0.6 | 9 | 4.3 | - | Gooseberries | - |
| Kumquat | kumquat, kumquats, dwergsinaasappel, kumkwat | 100g | 71 | 1.9 | 0.9 | 10 | 6.5 | cal, kal | Kumquat | - |
| Kweepeer | kweepeer, quince, kweeperen, kwee | 100g | 57 | 0.4 | 0.1 | 13 | 1.9 | - | Quince | - |
| Limoen | limoen, lime, limoenen, verse limoen, groene citroen | 100g | 30 | 0.7 | 0.2 | 3 | 2.8 | kal | Lime | limes |
| Lychee | lychee, litchi, lychees, litchis, lichi, lyches | 100g | 66 | 0.8 | 0.4 | 15 | 1.3 | - | Lychee | - |
| Mandarijnen op siroop | mandarijnen op siroop, mandarijn op siroop, mandarijn in blik, canned mandarin, mandarijntjes blik | 120g | 85 | 0.7 | 0.1 | 20 | 0.8 | cal | Mandarins in syrup | tinned mandarins, mandarin segments |
| Mirabel | mirabel, mirabellen, mirabelle, gele pruimpjes | 100g | 63 | 0.8 | 0.2 | 14 | 1.5 | kal | Mirabelle plum | yellow plum |
| Mispel | mispel, mispels, medlar, nispel | 100g | 47 | 0.4 | 0.2 | 11 | 1.8 | kal | Medlar | - |
| Papaja | papaja, papaya, pawpaw, verse papaja, papajas | 100g | 43 | 0.5 | 0.3 | 8 | 1.7 | kal | Papaya | - |
| Passievrucht | passievrucht, passion fruit, maracuja, passiefruit, passievruchten | 100g | 88 | 2.2 | 0.7 | 13 | 10.4 | kal, fe | Passion fruit | passionfruit |
| Perziken op siroop | perziken op siroop, perzik op siroop, perzik in blik, canned peaches, perziken blik | 120g | 90 | 0.7 | 0.1 | 21 | 1.2 | - | Peaches in syrup | tinned peaches |
| Physalis | physalis, goudbes, goudbessen, kaapse kruisbes, cape gooseberry, ananaskers | 100g | 53 | 1.9 | 0.7 | 8 | 3 | fe | Physalis (cape gooseberry) | - |
| Pitaya (drakenfruit) | pitaya, drakenfruit, dragon fruit, pitahaya, drakenvrucht | 100g | 50 | 1.1 | 0.4 | 9 | 3 | fe, mag | Dragon fruit (pitaya) | - |
| Rode bessen | rode bessen, rode bes, aalbessen, aalbes, redcurrant, red currants, ribes | 100g | 56 | 1.4 | 0.2 | 11 | 4.3 | fe, kal | Redcurrants | - |
| Sterfruit (carambola) | sterfruit, carambola, starfruit, stervrucht, sterfruiten | 100g | 31 | 1 | 0.3 | 4 | 2.8 | - | Star fruit (carambola) | - |
| Tamarillo (boomtomaat) | tamarillo, boomtomaat, tamarillos, tree tomato | 100g | 31 | 2 | 0.4 | 4 | 3.3 | kal, fe | Tamarillo (tree tomato) | - |
| Verse dadels (medjoul) | verse dadels, medjoul, medjool, medjoul dadels, verse dadel, fresh dates | 30g | 83 | 0.5 | 0.1 | 20 | 2 | kal, mag | Fresh dates (Medjool) | medjool dates |
| Verse kokos | verse kokos, kokosnoot, kokos, coconut, kokosvlees | 30g | 107 | 1 | 10.1 | 2 | 2.7 | mag, fe | Fresh coconut | coconut flesh, coconut meat |
| Vlierbessen | vlierbessen, vlierbes, elderberry, elderberries, vlierbesjes | 100g | 73 | 0.7 | 0.5 | 11 | 7 | fe, kal | Elderberries | - |
| Zwarte bessen | zwarte bessen, zwarte bes, cassis, blackcurrant, black currants, zwarte aalbes | 100g | 63 | 1.4 | 0.4 | 12 | 4.3 | fe, kal | Blackcurrants | - |
| Kiwi goud (Sungold) | sungold, sungold kiwi, kiwi sungold, gele kiwi, kiwi geel, gouden kiwi, kiwi goud, zespri sungold, zespri gold | 90g | 57 | 0.9 | 0.3 | 12.6 | 1.3 | - | Golden kiwi (SunGold) | yellow kiwi, gold kiwi |

## 8. NOTEN, ZADEN EN VETSTOFFEN

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Amandelen | amandelen, amandel, almonds | 30g | 175 | 6 | 15 | 6 | 3.5 | mag, cal | Almonds | almond |
| Walnoten | walnoten, walnoot, walnuts, okkernoten | 30g | 195 | 5 | 19 | 4 | 2 | omega-3, mag | Walnuts | walnut |
| Cashewnoten | cashew, cashewnoten, cashews, cashewnoot | 30g | 165 | 5 | 13 | 9 | 1 | mag | Cashew nuts | cashew nut |
| Pistache | pistache, pistachenoten, pistachio, pistaches | 30g | 170 | 6 | 13 | 8 | 3 | mag, kal | Pistachios | pistachio nuts |
| Hazelnoten | hazelnoten, hazelnoot, hazelnuts | 30g | 185 | 4 | 18 | 5 | 3 | mag | Hazelnuts | hazelnut |
| Pindakaas | pindakaas, peanut butter, pindapasta | 20g | 120 | 5 | 10 | 4 | 1.6 | mag | Peanut butter | smooth peanut butter |
| Chiazaad | chiazaad, chia, chia seeds | 15g | 75 | 2.5 | 4.5 | 6 | 5 | omega-3, cal, mag | Chia seeds | - |
| Lijnzaad | lijnzaad, flax, flaxseed, lijnzaadje | 15g | 80 | 3 | 6 | 4 | 4 | omega-3, mag | Linseed (flaxseed) | flax seeds, linseeds |
| Pompoenpitten | pompoenpitten, pompoenzaden, pumpkin seeds | 20g | 110 | 5 | 9 | 4 | 1.5 | mag, fe | Pumpkin seeds | - |
| Zonnebloempitten | zonnebloempitten, zonnebloemzaden, sunflower seeds | 20g | 115 | 4 | 10 | 4 | 2 | mag | Sunflower seeds | - |
| Olijfolie | olijfolie, olive oil | 10ml | 90 | 0 | 10 | 0 | 0 | - | Olive oil | extra virgin olive oil, oil |
| Boter | boter, butter, roomboter | 10g | 75 | 0.1 | 8.5 | 0 | 0 | vitd | Butter | - |
| Margarine | margarine, becel, planta | 10g | 70 | 0.1 | 8 | 0 | 0 | - | Margarine | spread |
| Mayonaise | mayonaise, mayo | 15g | 110 | 0.2 | 12 | 0.2 | 0 | - | Mayonnaise | - |
| Honing | honing, honey | 15g | 50 | 0 | 0 | 13 | 0 | - | Honey | - |
| Pecannoten | pecannoten, pecan, pecans | 30g | 200 | 3 | 21 | 4 | 3 | mag | Pecans | pecan nuts |
| Macadamia | macadamia, macadamianoten | 30g | 220 | 2.5 | 23 | 4 | 2.5 | mag | Macadamia nuts | - |
| Tahin | tahin, tahini, sesampasta, sesame paste | 15g | 90 | 3 | 8 | 3 | 1.4 | cal, mag | Tahini | - |
| Choco (nutella) | choco, chocopasta, nutella, choco pasta | 15g | 80 | 1 | 4.5 | 9 | 0.5 | - | Chocolate spread (choco, Nutella) | hazelnut spread, chocolate hazelnut spread |
| Kokosolie | kokosolie, coconut oil | 10ml | 90 | 0 | 10 | 0 | 0 | - | Coconut oil | - |
| Suiker wit | suiker, witte suiker, kristalsuiker | 5g | 20 | 0 | 0 | 5 | 0 | - | White sugar | sugar, granulated sugar, caster sugar |
| Bruine suiker | bruine suiker, kandijsuiker, kandij | 5g | 20 | 0 | 0 | 5 | 0 | - | Brown sugar | demerara sugar, candy sugar |
| Ahornsiroop | ahornsiroop, maple syrup, esdoornsiroop | 15g | 50 | 0 | 0 | 13 | 0 | - | Maple syrup | - |
| Agavesiroop | agavesiroop, agave, agave siroop, agave nectar, agavediksap | 15g | 45 | 0 | 0 | 11 | 0 | - | Agave syrup | - |
| Amandelmeel | amandelmeel, amandelpoeder, almond flour, gemalen amandelen, amandelbloem | 20g | 120 | 4.4 | 10.4 | 1.6 | 2 | mag, cal | Almond flour | ground almonds, almond meal |
| Amandelpasta | amandelpasta, amandelboter, almond butter, amandel spread, amandelsmeer | 15g | 92 | 3.2 | 8 | 1.5 | 1.5 | mag, cal | Almond butter | almond paste |
| Amandelschaafsel | amandelschaafsel, amandelschilfers, geschaafde amandelen, gehakte amandelen, amandelsnippers | 15g | 90 | 3.2 | 7.7 | 1 | 1.8 | mag, cal, fe | Flaked almonds | sliced almonds, almond flakes |
| Appelstroop | appelstroop, appel stroop, rinse appelstroop, appelsiroop, luikse stroop | 15g | 40 | 0.3 | 0 | 9.5 | 0.3 | fe | Appelstroop (apple syrup spread) | apple syrup, apple butter, apple spread, sirop de liege |
| Arachideolie | arachideolie, pinda olie, pindaolie, peanut oil, grondnootolie, frituurolie pinda | 15ml | 124 | 0 | 13.8 | 0 | 0 | - | Groundnut oil | - |
| Bakboter (vloeibaar) | bakboter, vloeibare bakboter, bak en braad, bakvet vloeibaar, croma, bak- en braadboter | 15ml | 110 | 0 | 12 | 0 | 0 | - | Liquid cooking fat (bak en braad) | liquid margarine, cooking margarine, liquid frying fat, frying butter |
| Cacaoboter | cacaoboter, cacao butter, cocoa butter, cacaovet, deodorized cacaoboter | 15g | 135 | 0 | 15 | 0 | 0 | - | Cocoa butter | - |
| Cacaonibs | cacaonibs, cacao nibs, cacaobonen nibs, rauwe cacao nibs, gebroken cacaobonen | 15g | 70 | 2 | 5.5 | 2.5 | 4.5 | mag, fe, zn | Cacao nibs | cocoa nibs |
| Cashewpasta | cashewpasta, cashewboter, cashew butter, cashewnotenpasta, cashew spread | 15g | 92 | 2.7 | 7.5 | 3.5 | 0.5 | mag, zn | Cashew butter | - |
| Dadelstroop | dadelstroop, dadelsiroop, date syrup, dadeldiksap, dadelhoning | 15g | 42 | 0.2 | 0 | 10 | 0.3 | - | Date syrup | - |
| Druivenpitolie | druivenpitolie, grapeseed oil, druivenpittenolie | 15ml | 124 | 0 | 13.8 | 0 | 0 | - | Grapeseed oil | grape seed oil |
| Erythritol | erythritol, erythritol zoetstof, suikervervanger, erytritol, zerocal, sukrin | 5g | 1 | 0 | 0 | 5 | 0 | - | Erythritol | sweetener, sugar substitute |
| Frituurvet | frituurvet, frietvet, frituurolie, bakvet, ossewit, blanc de boeuf, vet voor friet | 15g | 135 | 0 | 15 | 0 | 0 | - | Deep-frying fat | frying fat, frying oil, beef dripping |
| Gemengde noten | gemengde noten, notenmix, mixed nuts, gemixte noten, notenmelange, ongezouten noten | 30g | 185 | 5.5 | 16.5 | 4 | 2.2 | mag, fe | Mixed nuts | unsalted nuts, nut mix |
| Gepofte quinoa | gepofte quinoa, quinoa pops, puffed quinoa, quinoacrispies | 15g | 58 | 2 | 0.9 | 9.5 | 1 | fe, mag | Puffed quinoa | - |
| Gezouten pinda's | gezouten pinda, gezouten pindas, zoute pinda, zoute pindas, gezouten grondnoten, salted peanuts, borrelpinda, borrelnootjes | 30g | 180 | 7.5 | 15 | 4.5 | 2.4 | mag, fe, zn | Salted peanuts | - |
| Ghee | ghee, geklaarde boter, gehee, clarified butter, indische boter | 15g | 135 | 0 | 15 | 0 | 0 | - | Ghee | - |
| Halvarine | halvarine, halvanaise, light margarine, dieetmargarine, halfvolle margarine, becel light | 10g | 36 | 0 | 4 | 0 | 0 | vitd | Low-fat spread (halvarine) | half-fat margarine, reduced-fat spread, low-fat margarine |
| Hazelnootpasta | hazelnootpasta, hazelnootboter, hazelnut butter, hazelnootspread, pure hazelnootpasta | 15g | 95 | 2.3 | 9 | 1.5 | 1.4 | mag | Hazelnut butter | hazelnut paste |
| Hennepzaad | hennepzaad, hennepzaadjes, hennep, hemp seeds, hennepharten, gepelde hennep | 15g | 83 | 4.7 | 7.3 | 0.4 | 0.6 | omega-3, mag, fe, zn | Hemp seeds | hemp hearts |
| Kokosbloesemsuiker | kokosbloesemsuiker, kokossuiker, coconut sugar, kokosbloemsuiker, palmsuiker kokos | 10g | 38 | 0 | 0 | 9.5 | 0 | - | Coconut blossom sugar | palm sugar |
| Kokosmeel | kokosmeel, kokosbloem, coconut flour, kokospoeder bak | 20g | 80 | 4 | 3 | 4 | 7.5 | fe | Coconut flour | - |
| Kokosmelk (blik) | kokosmelk, coconut milk, kokoscreme, kokosroom, kokosmelk blik | 50ml | 98 | 1 | 10 | 1.5 | 0 | - | Coconut milk (tinned) | canned coconut milk, tinned coconut milk, coconut cream |
| Kokosrasp | kokosrasp, geraspte kokos, kokos rasp, desiccated coconut, kokosschilfers, gedroogde kokos | 15g | 100 | 1 | 9.8 | 1.5 | 2.4 | - | Desiccated coconut | shredded coconut, grated coconut |
| Koolzaadolie | koolzaadolie, raapzaadolie, canola olie, rapeseed oil, canola oil | 15ml | 124 | 0 | 13.8 | 0 | 0 | omega-3 | Rapeseed oil | vegetable oil |
| Lijnzaadolie | lijnzaadolie, vlasolie, flaxseed oil, linseed oil, lijnolie | 15ml | 124 | 0 | 13.8 | 0 | 0 | omega-3 | Linseed oil (flaxseed oil) | flax oil |
| Maanzaad | maanzaad, blauwmaanzaad, papaverzaad, poppy seeds, maanzaadjes | 15g | 80 | 2.7 | 6.5 | 0.4 | 1.4 | cal, mag, fe | Poppy seeds | - |
| Maïsolie | maisolie, maïsolie, corn oil, maiskiemolie, plantaardige olie mais | 15ml | 124 | 0 | 13.8 | 0 | 0 | - | Corn oil | maize oil |
| Melasse | melasse, molasse, blackstrap molasses, suikerrietstroop, zwarte stroop | 15g | 45 | 0 | 0 | 11 | 0 | fe, cal, mag, kal | Molasses | black treacle, treacle |
| Palmolie | palmolie, palm oil, palmvet, rode palmolie | 15ml | 124 | 0 | 13.8 | 0 | 0 | - | Palm oil | - |
| Paranoten | paranoot, paranoten, brazil nuts, braziliaanse noot, braziliaanse noten, amazonenoot | 30g | 200 | 4.3 | 20 | 1.2 | 2.3 | mag, zn | Brazil nuts | brazil nut |
| Pijnboompitten | pijnboompit, pijnboompitten, pine nuts, pinoli, pignon, dennepitten | 20g | 135 | 2.7 | 13.7 | 1.3 | 0.7 | mag, fe, zn | Pine nuts | pine kernels |
| Pinda's (ongezouten) | pinda, pindas, pinda's, grondnoten, aardnoten, peanuts, apennoten | 30g | 175 | 7.6 | 14.4 | 4 | 2.5 | mag, fe, zn | Peanuts (unsalted) | unsalted peanuts, groundnuts |
| Pindakaas met stukjes (crunchy) | crunchy pindakaas, pindakaas met stukjes, crunchy peanut butter, pindakaas crunchy, grove pindakaas | 15g | 92 | 3.8 | 7.5 | 2 | 1 | mag | Crunchy peanut butter | peanut butter with pieces |
| Plantaardige roomboter (vegan) | vegan boter, plantaardige boter, plant butter, veganboter, upfield boter, flora plant | 10g | 72 | 0 | 8 | 0 | 0 | - | Plant-based butter (vegan) | vegan butter, vegan block |
| Psylliumvezels | psyllium, psylliumvezels, vlozaad, psyllium husk, vlozaadvezels, indische vlozaad | 10g | 20 | 0.2 | 0.1 | 0.5 | 8 | - | Psyllium husk | psyllium fibre, psyllium fiber |
| Reuzel | reuzel, varkensvet, lard, smout, vet van varken | 15g | 134 | 0 | 14.9 | 0 | 0 | - | Lard | pork fat |
| Rijststroop | rijststroop, rijstsiroop, rice syrup, bruine rijststroop, rijstdiksap | 15g | 45 | 0.1 | 0 | 11 | 0 | - | Rice syrup | brown rice syrup |
| Sesamolie | sesamolie, sesame oil, geroosterde sesamolie, toasted sesame oil, oosterse olie | 15ml | 124 | 0 | 13.8 | 0 | 0 | - | Sesame oil | - |
| Sesamzaad | sesam, sesamzaad, sesamzaadjes, sesame seeds, sesame, sesamkorrels | 15g | 85 | 2.6 | 7.5 | 1.5 | 1.8 | cal, fe, mag, zn | Sesame seeds | - |
| Sojaolie | sojaolie, soybean oil, soja olie, plantaardige olie soja | 15ml | 124 | 0 | 13.8 | 0 | 0 | omega-3 | Soya oil | soy oil |
| Speculaaspasta | speculaaspasta, speculoospasta, speculoos spread, lotus speculoos, koekjespasta, speculaasspread | 15g | 88 | 0.7 | 4.5 | 11 | 0.2 | - | Speculoos spread | biscoff spread, cookie butter, lotus spread |
| Stevia (zoetstof) | stevia, steviapoeder, steviatabletten, zoetstof, zoetjes, canderel stevia | 1g | 3 | 0 | 0 | 0.9 | 0 | - | Stevia (sweetener) | sweetener, sweetener tablets |
| Stroop (suikerstroop) | stroop, suikerstroop, schenkstroop, golden syrup, suikersiroop, limburgse stroop | 15g | 47 | 0 | 0 | 11.5 | 0 | - | Sugar syrup (stroop) | treacle, dutch syrup |
| Studentenhaver | studentenhaver, trail mix, notenmix met rozijnen, studentenmix, noten en rozijnen, studentenfutter | 30g | 150 | 4 | 9 | 12 | 2 | mag, fe | Trail mix | nuts and raisins, fruit and nut mix |
| Tijgernoten | tijgernoten, tijgernootjes, chufa, tiger nuts, aardamandel | 30g | 135 | 1.5 | 7.5 | 12 | 10 | mag, fe | Tiger nuts | - |
| Truffelolie | truffelolie, truffel olie, truffle oil, witte truffelolie, zwarte truffelolie | 5ml | 41 | 0 | 4.6 | 0 | 0 | - | Truffle oil | - |
| Walnootolie | walnootolie, walnut oil, notenolie, okkernootolie | 15ml | 124 | 0 | 13.8 | 0 | 0 | omega-3 | Walnut oil | - |
| Xylitol | xylitol, berkensuiker, birch sugar, xylitol zoetstof, tandvriendelijke suiker | 5g | 12 | 0 | 0 | 5 | 0 | - | Xylitol | sweetener |
| Zonnebloemolie | zonnebloemolie, sunflower oil, bakolie zonnebloem, plantaardige olie zonnebloem, slaolie | 15ml | 124 | 0 | 13.8 | 0 | 0 | - | Sunflower oil | vegetable oil |

## 9. ALCOHOL

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Bier pils (33cl) | bier, pils, pintje, jupiler, stella, cara pils, maes | 330ml | 140 | 1 | 0 | 12 | 0 | - | Lager beer (33 cl) | beer, pilsner, lager, pint |
| Bier triple (33cl) | triple, tripel, westmalle, duvel, karmeliet, leffe triple | 330ml | 220 | 2 | 0 | 25 | 0 | - | Tripel beer (33 cl) | belgian tripel, triple beer, strong blond ale |
| Witte wijn (glas) | witte wijn, wijn wit, chardonnay, sauvignon | 150ml | 120 | 0.2 | 0 | 4 | 0 | - | White wine (glass) | wine |
| Rode wijn (glas) | rode wijn, wijn rood, merlot, cabernet, pinot noir | 150ml | 125 | 0.2 | 0 | 4 | 0 | - | Red wine (glass) | wine |
| Cava/Prosecco (glas) | cava, prosecco, champagne, bubbels | 120ml | 95 | 0.2 | 0 | 4 | 0 | - | Cava/Prosecco (glass) | sparkling wine, bubbly, fizz |
| Cocktail (gem) | cocktail, mojito, margarita, caipirinha | 200ml | 250 | 0 | 0 | 25 | 0 | - | Cocktail (average) | - |
| Aperol Spritz | aperol, spritz, aperol spritz | 200ml | 165 | 0.1 | 0 | 16 | 0 | - | Aperol Spritz | - |
| Baileys | baileys, irish cream | 50ml | 165 | 1.5 | 7 | 19 | 0 | - | Baileys | cream liqueur |
| Picon | picon, picon biere | 60ml | 130 | 0 | 0 | 18 | 0 | - | Picon (bitter orange aperitif) | - |
| Sterke drank (whisky, gin, vodka) | whisky, gin, vodka, rum, sterke drank, tequila, cognac, jenever | 40ml | 95 | 0 | 0 | 0 | 0 | - | Spirits (whisky, gin, vodka) | spirit, liquor, hard liquor, whiskey, brandy, shot |
| Omer (speciaalbier 33cl) | omer, speciaalbier, special bier | 330ml | 245 | 2 | 0 | 28 | 0 | - | Omer (speciality beer, 33 cl) | belgian strong ale, speciality beer, craft beer |
| Hoegaarden (witbier 33cl) | hoegaarden, witbier, wit bier, blanche | 330ml | 165 | 1.5 | 0 | 16 | 0 | - | Hoegaarden (wheat beer, 33 cl) | white beer, wheat beer |
| Leffe blond (33cl) | leffe blond, blond abdijbier, palm, blond bier | 330ml | 220 | 2 | 0 | 22 | 0 | - | Leffe Blond (33 cl) | abbey beer, blond beer, blonde ale |
| Rose wijn (glas) | rose, rose wijn, rosé wijn | 150ml | 120 | 0.2 | 0 | 4 | 0 | - | Rosé wine (glass) | wine |
| Whisky cola | whisky cola, jack cola, rum cola, bacardi cola | 200ml | 195 | 0 | 0 | 22 | 0 | - | Whisky and cola | whiskey and coke, jack and coke, rum and coke |
| Advocaat (borrel) | advocaat, advokaat, eierlikeur, advocaat likeur, eieradvocaat | 35ml | 95 | 1.5 | 2 | 11 | 0 | - | Advocaat (shot) | egg liqueur |
| Alcoholvrij bier (33cl) | alcoholvrij bier, 0.0 bier, bier 0.0, alcoholvrij, nul komma nul, non-alcoholic beer, bavaria 0.0, heineken 0.0 | 330ml | 75 | 1 | 0 | 16 | 0 | - | Alcohol-free beer (33 cl) | alcohol free beer, 0.0 beer, low-alcohol beer, na beer |
| Amaretto (borrel) | amaretto, amandellikeur, disaronno, amaretto likeur | 35ml | 120 | 0 | 0 | 17 | 0 | - | Amaretto (shot) | almond liqueur |
| Bessenjenever (borrel) | bessenjenever, bessen jenever, bessengenever, rode bessen jenever, boerenjongens | 35ml | 95 | 0 | 0 | 9 | 0 | - | Bessenjenever (berry jenever liqueur, shot) | redcurrant gin, berry gin |
| Bok bier (33cl) | bok, bokbier, bier bok, herfstbok, lentebok, bock, dubbelbok | 330ml | 215 | 2 | 0 | 24 | 0 | - | Bock beer (33 cl) | - |
| Bruin bier (33cl) | bruin bier, bier bruin, bruin, brune, oud bruin, donker bier, dark ale | 330ml | 175 | 2 | 0 | 22 | 0 | - | Brown ale (33 cl) | dark beer, brown beer |
| Campari (borrel) | campari, bittere likeur, aperitief campari, rode bitter, bitter | 35ml | 85 | 0 | 0 | 9 | 0 | - | Campari (shot) | bitter liqueur |
| Cider (33cl) | cider, appelcider, cidre, apple cider, strongbow, somersby, pere cider | 330ml | 160 | 0.3 | 0 | 21 | 0 | - | Cider (33 cl) | hard cider, pear cider |
| Cider rose / fruitcider (33cl) | rose cider, roze cider, fruit cider, framboos cider, frambozen cider, zoete cider | 330ml | 175 | 0.3 | 0 | 28 | 0 | - | Rosé cider / fruit cider (33 cl) | raspberry cider |
| Cuba libre | cuba libre, cuba-libre, rum cola, bacardi cola, rum coke | 250ml | 200 | 0 | 0 | 22 | 0 | - | Cuba libre | rum and coke |
| Dessertwijn (glas) | dessertwijn, zoete wijn, sauternes, muscat, moscato, late harvest, dessert wijn | 75ml | 135 | 0.2 | 0 | 12 | 0 | - | Dessert wine (glass) | sweet wine |
| Dubbel bier (33cl) | dubbel, dubbel bier, bier dubbel, abdijbier dubbel, westmalle dubbel, grimbergen dubbel, double | 330ml | 230 | 2.5 | 0 | 22 | 0 | - | Dubbel beer (33 cl) | belgian dubbel, abbey dubbel |
| Geuze / lambiek (37,5cl) | geuze, gueuze, lambiek, lambic, oude geuze, zuur bier, sour beer, boon geuze | 375ml | 175 | 1 | 0 | 8 | 0 | - | Gueuze / lambic (37.5 cl) | - |
| Gin-tonic | gin tonic, gin-tonic, gintonic, gin en tonic, g&t, gin tonic glas | 250ml | 175 | 0 | 0 | 15 | 0 | - | Gin and tonic | - |
| Gluhwein (glas) | gluhwein, gluhwijn, bisschopswijn, warme wijn, vin chaud, mulled wine, glühwein | 200ml | 190 | 0.2 | 0 | 24 | 0 | - | Mulled wine (glass) | - |
| Hard seltzer (33cl) | hard seltzer, seltzer, white claw, vodka seltzer, bruisende alcohol, spiked seltzer | 330ml | 100 | 0 | 0 | 2 | 0 | - | Hard seltzer (33 cl) | - |
| IPA bier (33cl) | ipa, india pale ale, ipa bier, bier ipa, hop ipa, session ipa, pale ale | 330ml | 210 | 2 | 0 | 17 | 0 | - | IPA beer (33 cl) | - |
| Karmeliet Tripel (33cl) | karmeliet, tripel karmeliet, karmeliet tripel, bosteels karmeliet | 330ml | 280 | 2.5 | 0 | 26 | 0 | - | Karmeliet Tripel (33 cl) | - |
| Kornuit / pils speciaal (33cl) | kornuit, grolsch kornuit, speciaal pils, pils speciaal, malt pils | 330ml | 150 | 1.5 | 0 | 12 | 0 | - | Kornuit / premium pils (33 cl) | premium lager |
| Kriek / fruitbier (25cl) | kriek, fruitbier, bier kriek, krieken bier, belle-vue kriek, liefmans, fruit beer, kersenbier | 250ml | 175 | 0.8 | 0 | 30 | 0 | - | Kriek / fruit beer (25 cl) | cherry beer |
| La Chouffe (33cl) | la chouffe, chouffe, blond sterk bier, kabouterbier | 330ml | 280 | 2.5 | 0 | 25 | 0 | - | La Chouffe (33 cl) | strong blond beer |
| Likeur (zoet, gem) | likeur, zoete likeur, liqueur, cointreau, grand marnier, triple sec, passoa | 35ml | 110 | 0 | 0 | 12 | 0 | - | Liqueur (sweet, average) | - |
| Limoncello (borrel) | limoncello, citroenlikeur, limoncino, citroen likeur | 35ml | 105 | 0 | 0 | 13 | 0 | - | Limoncello (shot) | lemon liqueur |
| Martini / vermouth (glas) | martini, vermouth, wermoet, martini bianco, martini rosso, noilly prat, vermout | 75ml | 105 | 0 | 0 | 11 | 0 | - | Martini / vermouth (glass) | - |
| Negroni | negroni, negroni cocktail, campari cocktail, gin campari | 90ml | 195 | 0 | 0 | 12 | 0 | - | Negroni | - |
| Pastis / ricard (borrel) | pastis, ricard, pernod, anijslikeur, anijsdrank, absint | 35ml | 75 | 0 | 0 | 1 | 0 | - | Pastis / Ricard (shot) | aniseed spirit, anise liqueur, absinthe |
| Pina colada | pina colada, pinacolada, colada, kokos cocktail, rum kokos | 250ml | 350 | 1 | 8 | 40 | 0 | - | Piña colada | - |
| Port (glas) | port, porto, portwijn, rode port, witte port, tawny port, ruby port | 75ml | 120 | 0.1 | 0 | 9 | 0 | - | Port (glass) | port wine |
| Quadrupel bier (33cl) | quadrupel, quad, quadrupel bier, bier quadrupel, la trappe quadrupel, rochefort 10, zwaar bier | 330ml | 300 | 2.8 | 0 | 28 | 0 | - | Quadrupel beer (33 cl) | strong dark ale |
| Radler (33cl) | radler, radler bier, bier radler, shandy, radler citroen, radler 2.0, fietsbier | 330ml | 140 | 1 | 0 | 26 | 0 | - | Radler (33 cl) | lemon beer |
| Saison bier (33cl) | saison, saison bier, bier saison, farmhouse ale, dupont saison | 330ml | 205 | 2 | 0 | 14 | 0 | - | Saison beer (33 cl) | - |
| Sangria (glas) | sangria, sangria glas, spaanse sangria, wijn met fruit, rode sangria | 200ml | 150 | 0.3 | 0 | 18 | 0 | - | Sangria (glass) | - |
| Sherry (glas) | sherry, jerez, fino, oloroso, sherry wijn, medium sherry | 75ml | 95 | 0.2 | 0 | 3 | 0 | - | Sherry (glass) | - |
| Sterke alcopop / breezer (27,5cl) | breezer, bacardi breezer, alcopop, smirnoff ice, wkd, mixdrank, vodka mix | 275ml | 190 | 0 | 0 | 29 | 0 | - | Alcopop / Breezer (27.5 cl) | - |
| Stout / porter (33cl) | stout, porter, guinness, donker stout, zwart bier, imperial stout, dry stout | 330ml | 150 | 2 | 0 | 18 | 0 | - | Stout / porter (33 cl) | dark beer |
| Weizen / witbier (33cl) | weizen, weissbier, witbier, tarwebier, wheat beer, erdinger, paulaner, hoegaarden | 330ml | 150 | 1.5 | 0 | 13 | 0 | - | Weizen / wheat beer (33 cl) | white beer |
| Westmalle Tripel (33cl) | westmalle tripel, westmalle, trappist tripel, sterk tripel, tripel | 330ml | 270 | 2.5 | 0 | 26 | 0 | - | Westmalle Tripel (33 cl) | - |
| Westvleteren / trappist (33cl) | westvleteren, trappist, trappistenbier, trappist bier, zwaar trappist | 330ml | 300 | 2.8 | 0 | 28 | 0 | - | Westvleteren / Trappist beer (33 cl) | trappist ale |
| Wijn (groot glas, 25cl) | groot glas wijn, grote wijn, 25cl wijn, wijn groot glas, kwart liter wijn | 250ml | 210 | 0.3 | 0 | 6 | 0 | - | Wine (large glass, 25 cl) | large glass of wine |

## 10. SNACKS EN ZOETIGHEDEN

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Chocolade melk (reep) | chocolade, melkchocolade, choco reep, cote dor melk, milkachocolade | 100g | 535 | 8 | 30 | 60 | 2 | mag, cal | Milk chocolate (bar) | chocolate, chocolate bar |
| Chocolade puur 70%+ | pure chocolade, dark chocolate, chocolade puur, cote dor noir | 30g | 175 | 2.5 | 12 | 12 | 3.5 | mag, fe | Dark chocolate 70%+ | plain chocolate |
| Pure chocolade (1 vakje) | vakje chocolade, stukje chocolade, chocolade vakje, klein stukje choco | 6g | 35 | 0.5 | 2.5 | 2.5 | 0.7 | mag | Dark chocolate (1 square) | square of chocolate, piece of chocolate |
| Mello cake (1) | mello, mello cake, cake mello | 30g | 130 | 2 | 6 | 18 | 0.5 | - | Mello cake (chocolate marshmallow teacake, 1) | teacake, chocolate marshmallow |
| Mikado koekje | mikado, mikado koekje, pocky | 8g | 40 | 0.6 | 2 | 5 | 0.2 | - | Mikado biscuit stick | chocolate biscuit stick |
| Liegeoise (1) | liegeoise, liegoise, koekje luikse | 30g | 145 | 1.5 | 7 | 19 | 0.5 | - | Liégeoise (Belgian biscuit, 1) | belgian biscuit |
| Speculoos (1) | speculoos, speculaas, spekuloos, lotus koekje | 8g | 40 | 0.4 | 1.7 | 5.5 | 0.1 | - | Speculoos biscuit (1) | biscoff, lotus biscuit, spiced biscuit |
| Praline (1) | praline, bonbon, leonidas, neuhaus | 12g | 65 | 0.7 | 4 | 6.5 | 0.4 | - | Praline (Belgian chocolate, 1) | belgian chocolate, filled chocolate, chocolate truffle |
| Praline (100g doos) | doos pralines, pralines doos, ballotin | 100g | 540 | 6 | 33 | 54 | 3 | mag | Pralines (100 g box) | box of chocolates, belgian chocolates |
| Oliebol | oliebol, smoutebol, smoutebollen, oliebollen | 80g | 250 | 3 | 13 | 30 | 1 | - | Oliebol (deep-fried dough ball) | dutch doughnut |
| Pak koekjes (gem) | koekjes, pak koekjes, biscuit, koeken | 100g | 480 | 6 | 22 | 65 | 2 | - | Pack of biscuits (average) | biscuits, cookies |
| Chips (zoute) | chips, zoute chips, aardappelchips | 100g | 540 | 6 | 32 | 55 | 4 | - | Crisps (salted) | potato chips, potato crisps, salted crisps |
| Lays naturel | lays, lays naturel, lays paprika, lays bolognese | 30g | 160 | 2 | 10 | 16 | 1 | - | Lay's crisps, ready salted | chips, crisps, walkers, plain crisps |
| Paaseitje (1 klein) | paaseitje, paasei, paaseieren, paas chocolaatje | 6g | 35 | 0.5 | 2.5 | 3 | 0.3 | - | Chocolate Easter egg (1 small) | easter egg |
| Eiwitreep gemiddeld | eiwitreep, protein bar, proteine reep, barebells, questbar | 60g | 220 | 20 | 7 | 22 | 4 | cal | Protein bar (average) | - |
| Rijstwafel naturel (1) | rijstwafel, rice cake, rijstwafels | 8g | 30 | 0.7 | 0.2 | 7 | 0.3 | - | Rice cake, plain (1) | rice cakes |
| Snickers (1) | snickers | 50g | 250 | 4 | 12 | 32 | 1 | - | Snickers (1) | - |
| Mars (1) | mars | 50g | 230 | 2 | 8 | 35 | 0.5 | - | Mars (1) | mars bar |
| Twix (1) | twix | 50g | 250 | 2.5 | 12 | 32 | 0.5 | - | Twix (1) | - |
| Bounty (1) | bounty | 50g | 240 | 2 | 13 | 28 | 1.5 | - | Bounty (1) | - |
| Kinder bueno (1) | kinder bueno, bueno, kinderbueno | 43g | 230 | 4 | 14 | 21 | 1 | - | Kinder Bueno (1) | - |
| M&Ms (zakje 45g) | mms, m and ms, smarties, mnms | 45g | 220 | 2 | 9 | 32 | 1 | - | M&M's (45 g bag) | - |
| KitKat (4-vinger) | kitkat, kit kat | 45g | 230 | 3 | 12 | 28 | 0.5 | - | KitKat (4-finger) | - |
| Marshmallows | marshmallows, marshmallow, spekjes, spekkies | 30g | 100 | 1 | 0 | 24 | 0 | - | Marshmallows | - |
| Donut | donut, doughnut | 60g | 250 | 3 | 13 | 30 | 0.5 | - | Doughnut | - |
| Brownie | brownie, brownies | 60g | 250 | 3 | 13 | 31 | 1 | - | Brownie | - |
| Luikse wafel | luikse wafel, wafel luik, wafel | 80g | 290 | 5 | 11 | 42 | 1 | - | Liège waffle | waffle, belgian waffle, sugar waffle |
| Popcorn gezouten | popcorn, zoute popcorn | 30g | 110 | 2 | 1 | 22 | 4 | - | Salted popcorn | - |
| After Eight (1) | after eight, aftereight, mint chocolade, muntchocolade, after eight blaadje | 8g | 35 | 0.3 | 1.1 | 6 | 0.2 | - | After Eight (1) | mint chocolate |
| Appelflap | appelflap, appelflappen, appelcarre, bladerdeeg appel, appel turnover | 100g | 290 | 3 | 15 | 36 | 2 | - | Apple turnover | - |
| Appeltaart (punt) | appeltaart, appeltaartpunt, appeltaart punt, apple pie, appelgebak | 125g | 310 | 3 | 13 | 44 | 2 | - | Apple pie (slice) | apple tart, apple cake |
| Bamischijf (snack) | bamischijf, nasischijf, bamihap, frituursnack, oosterse snack | 75g | 175 | 3.5 | 9 | 20 | 1.5 | - | Bamischijf (deep-fried noodle patty) | fried noodle snack |
| Bastogne koek (1) | bastogne, bastogne koek, bastognekoek, lotus bastogne, speculaaskoek, bastogni | 15g | 72 | 0.9 | 3 | 10.5 | 0.4 | - | Bastogne biscuit (1) | - |
| Belgische suikerwafel | suikerwafel, brusselse wafel, belgische wafel, wafeltje, luikse wafel, gaufre | 55g | 210 | 4 | 8 | 30 | 1 | - | Belgian sugar waffle | waffle, belgian waffle |
| Berlinerbol | berlinerbol, berliner, boule de berlin, gevulde donut, bolus, suikerbol | 75g | 250 | 4 | 11 | 33 | 1.2 | - | Berliner (filled doughnut) | jam doughnut, jelly donut |
| Bitterbal (1) | bitterbal, bitterballen, vleeskroketje, borrelhap, gehaktbal snack | 20g | 50 | 1.5 | 3 | 4 | 0.3 | - | Bitterbal (deep-fried ragout ball, 1) | dutch meatball snack |
| Bokkenpootje | bokkenpootje, bokkenpootjes, bokkepootje, amandel koekje chocolade | 20g | 105 | 1.5 | 6.5 | 10 | 0.6 | - | Bokkenpootje (almond meringue biscuit with chocolate) | almond biscuit |
| Borrelnootjes | borrelnootjes, borrelnoten, gecoate pinda, knabbelnootjes, pinda crackers, borrelnoot | 30g | 150 | 5 | 8 | 14 | 1.5 | - | Coated peanuts (borrelnootjes) | crunchy coated peanuts |
| Bugles (handvol) | bugles, bugle, hoorntjes chips, bugles original, mais hoorntjes | 30g | 160 | 1.5 | 9 | 18 | 0.6 | - | Bugles (handful) | corn snack |
| Carrot cake (punt) | carrot cake, worteltaart, carrotcake, wortelcake, worteltaartpunt | 100g | 350 | 4 | 18 | 43 | 1.5 | - | Carrot cake (slice) | - |
| Cheesecake (punt) | cheesecake, cheese cake, kwarktaart, cheesecakepunt, monchou taart | 110g | 340 | 5 | 22 | 29 | 0.8 | - | Cheesecake (slice) | - |
| Cheetos (handvol) | cheetos, cheeto, kaaschips, cheese puffs, kaas snack, maissnack | 30g | 165 | 2 | 10 | 16 | 0.5 | - | Cheetos (handful) | cheesy puffs |
| Chips paprika | paprika chips, lays paprika, chips paprika, paprika lays, aardappelchips paprika | 30g | 160 | 1.8 | 10 | 15 | 1.2 | - | Paprika crisps | chips, potato chips |
| Chocolade kruidnoten | chocolade kruidnoten, gevulde speculaas, chocospeculaas, kruidnoten chocolade, speculaas met chocolade | 30g | 150 | 1.5 | 7 | 21 | 0.7 | - | Chocolate-coated kruidnoten (spiced biscuits) | chocolate spiced biscuits |
| Chocoladekoek (cookie) | cookie, chocolate chip cookie, chocoladekoek, koek met chocoladestukjes, american cookie | 40g | 190 | 2.2 | 9 | 25 | 1 | - | Chocolate biscuit (cookie) | chocolate cookie |
| Chocolate chip cookie | chocolate chip cookie, chocoladekoek, chocolate chip koek, cookie met chocolade, koek met chocoladestukjes, american cookie, chocochip cookie | 40g | 190 | 2.2 | 9 | 25 | 1 | - | Chocolate chip cookie | choc chip cookie |
| Croky chips (handvol) | croky, croky chips, croky paprika, belgische chips, croky bolognese | 30g | 160 | 1.8 | 10 | 15 | 1.2 | - | Croky crisps (handful) | chips, crisps, belgian crisps |
| Cupcake | cupcake, cupcakes, cup cake, gebakje cupcake, muffincake | 60g | 230 | 2.5 | 11 | 31 | 0.6 | - | Cupcake | fairy cake |
| Doritos (handvol) | doritos, dorito, nacho chips, tortilla chips, doritos nacho cheese, mais chips | 30g | 150 | 2.2 | 8 | 17 | 1.3 | - | Doritos (handful) | - |
| Drop (zoete) | drop, zoete drop, dropjes, zoethout drop, liquorice, zachte drop, dropje | 40g | 130 | 1.5 | 0.3 | 30 | 0 | - | Liquorice (sweet) | licorice, dutch liquorice |
| Eclair | eclair, eclairs, soesje eclair, chocolade eclair, langwerpige soes | 60g | 195 | 3 | 12 | 18 | 0.5 | - | Éclair | chocolate eclair |
| Ferrero Rocher (1) | ferrero rocher, ferrero, rocher, ferrero bonbon, hazelnoot bonbon | 13g | 73 | 1.1 | 5.3 | 5.3 | 0.5 | - | Ferrero Rocher (1) | - |
| Frangipane (1) | frangipane, frangipanekoek, frangipane gebakje, amandelgebakje, frangipanne | 70g | 290 | 4 | 15 | 34 | 1.2 | - | Frangipane tart (1) | almond tart |
| Fudge (1 blokje) | fudge, fudge blokje, roomfudge, karamel fudge, fudgeblokje | 12g | 50 | 0.3 | 1.8 | 8.5 | 0 | - | Fudge (1 piece) | - |
| Gevulde koek | gevulde koek, gevuldekoek, amandelkoek, gevulde koeken, koek met amandelspijs, spijskoek | 75g | 340 | 5 | 17 | 42 | 1.5 | - | Gevulde koek (almond-filled biscuit) | almond paste biscuit, almond cookie |
| Haribo goudberen | haribo, haribo beertjes, goudberen, gummibeertjes, gummibeertje, haribo goldbears, jelly beertjes | 40g | 138 | 2.6 | 0 | 31 | 0 | - | Haribo Goldbears | gummy bears, jelly bears, jelly sweets |
| Japanse mix | japanse mix, japanse mixt, rijstcrackers mix, nori mix, aziatische mix, rice crackers | 30g | 130 | 3 | 3.5 | 21 | 1 | - | Japanese rice cracker mix | - |
| Jodenkoek | jodenkoek, jodenkoeken, boterkoek rond, grote zandkoek, verkade jodenkoek | 25g | 120 | 1.4 | 5.5 | 16 | 0.5 | - | Jodenkoek (large Dutch shortbread biscuit) | shortbread |
| Kaastengel (1) | kaastengel, kaastengels, kaasstengel, kaassouffle, kaas snack frituur | 25g | 75 | 2.5 | 5 | 5 | 0.3 | - | Kaastengel (fried cheese stick, 1) | cheese stick, fried cheese snack |
| Kaneelkoek (kruidnoten) | kaneelkoek, kaneelkoekje, kruidnoten, kruidnootjes, pepernoten, kaneel speculaaskoekje, kaneelkoeken, kruidnoot | 30g | 130 | 1.7 | 3 | 24 | 0.8 | - | Cinnamon biscuits (kruidnoten) | spiced biscuits, cinnamon cookies |
| Kano koek | kano, kano koek, kanootje, verkade kano, chocolade koek kano | 12.5g | 62 | 0.7 | 2.9 | 8 | 0.3 | - | Kano biscuit | - |
| Kinder chocolade (1 reepje) | kinder, kinder chocolade, kinderchocolade, kinder reepje, kinder bar | 12.5g | 68 | 1 | 4 | 7 | 0.2 | - | Kinder Chocolate (1 small bar) | - |
| Liga evergreen (1) | liga, liga evergreen, evergreen, liga koek, mueslireep koek, ligakoekje | 24g | 97 | 1.6 | 3 | 15 | 1.5 | - | Liga Evergreen (1) | cereal biscuit, fruit biscuit |
| Lindt chocolade (2 blokjes) | lindt, lindt chocolade, lindor, lindt excellence, lindt reep, fijne chocolade | 20g | 110 | 1.4 | 7.5 | 9 | 1.5 | - | Lindt chocolate (2 squares) | - |
| Lolly | lolly, lollie, lollies, lolly snoep, chupa chups, zuurtje lolly | 12g | 47 | 0 | 0 | 12 | 0 | - | Lollipop | - |
| M&M's (zakje) | m&m, m&ms, m and m, mm, m&m's, m&m pinda, m&m chocolade, gekleurde chocolade snoep | 45g | 225 | 2.5 | 9.5 | 32 | 1 | - | M&M's (bag) | - |
| Maltesers (zakje) | maltesers, malteser, chocoladeballetjes, knapperige chocolade, maltesers zakje | 37g | 187 | 2.8 | 9 | 24 | 0.8 | - | Maltesers (bag) | - |
| Marsepein | marsepein, marzipan, amandelspijs marsepein, marsepeinen, marsepein figuur | 30g | 135 | 2.5 | 6 | 18 | 1 | - | Marzipan | - |
| Mentos (1 rolletje) | mentos, mentos snoep, kauwsnoep, mentos rol, fruit mentos | 38g | 150 | 0 | 2.8 | 31 | 0 | - | Mentos (1 roll) | - |
| Milka chocolade (2 blokjes) | milka, milka chocolade, melkchocolade milka, milka reep, alpenmelk chocolade | 20g | 107 | 1.5 | 6 | 11.6 | 0.3 | - | Milka chocolate (2 squares) | - |
| Mini saucijzenbroodje | saucijzenbroodje, saucijzenbroodjes, worstenbroodje, worstenbrood, bladerdeeg worst | 60g | 195 | 5 | 12 | 16 | 0.8 | - | Mini sausage roll | - |
| Muffin (chocolade) | muffin, muffins, chocolate muffin, chocomuffin, chocolademuffin | 90g | 380 | 4.5 | 20 | 45 | 1.8 | - | Muffin (chocolate) | - |
| Nacho's met salsa | nachos, nacho, tortilla nachos, nachos salsa, mexicaanse chips | 50g | 230 | 3.5 | 11 | 29 | 2 | - | Nachos with salsa | - |
| Naturel chips (handvol) | naturel chips, chips naturel, zoute chips, aardappelchips, gezouten chips, plain chips, lays naturel, chips zout | 30g | 160 | 1.8 | 10 | 15 | 1.2 | - | Ready salted crisps (handful) | plain crisps, salted chips, potato chips |
| Nougat | nougat, noga, witte nougat, amandelnougat, nougatreep | 30g | 135 | 2 | 5 | 20 | 0.5 | - | Nougat | - |
| Oreo (1 koekje) | oreo, oreo koekje, oreokoekje, oreos, oreootje, sandwich koekje | 11g | 53 | 0.6 | 2.3 | 7.4 | 0.4 | - | Oreo (1 biscuit) | oreo cookie |
| Pepernoten | pepernoten, pepernoot, kruidnoten, kruidnootjes, sinterklaas snoep | 30g | 125 | 1.8 | 2.5 | 24 | 0.8 | - | Pepernoten (small spiced biscuits) | spiced biscuits |
| Pinda's gezouten | pindas, pinda, gezouten pinda, gezouten pindas, salted peanuts, grondnoten, apenootjes | 30g | 180 | 7.5 | 15 | 3.5 | 2.4 | mag | Peanuts, salted | - |
| Pringles (handvol) | pringles, pringle, chips pringles, stapelchips, koker chips | 30g | 160 | 1.2 | 10 | 15 | 1 | - | Pringles (handful) | - |
| Ritter Sport (3 blokjes) | ritter, ritter sport, rittersport, ritter chocolade, vierkant chocolade | 25g | 135 | 1.9 | 8 | 13 | 0.8 | - | Ritter Sport (3 squares) | - |
| Roomsoes | soes, soesje, roomsoes, room soes, profiterole, roomsoezen | 40g | 150 | 2.5 | 11 | 10 | 0.3 | - | Cream puff | choux bun, profiteroles |
| Roze koek | roze koek, roze koeken, rozekoek, koek met roze glazuur | 45g | 160 | 1.8 | 4.5 | 28 | 0.8 | - | Roze koek (pink-iced cake) | pink glazed cake |
| Skittles (zakje) | skittles, skittle, fruitsnoep, kauwsnoep skittles, regenboog snoep | 45g | 180 | 0 | 2 | 40 | 0 | - | Skittles (bag) | - |
| Snickers Protein reep | snickers protein, protein snickers, eiwitreep snickers, proteine reep, snickers hi protein | 47g | 200 | 18 | 7 | 16 | 3 | - | Snickers Protein bar | - |
| Soepstengels | soepstengels, soepstengel, grissini, broodstengels, grissini stengels | 15g | 62 | 1.8 | 1.5 | 10 | 0.5 | - | Breadsticks | bread sticks |
| Stroopwafel | stroopwafel, stroopwafels, stroopwafelke, siroopwafel, caramel waffle | 32g | 140 | 1.6 | 6 | 20 | 0.6 | - | Stroopwafel (syrup waffle) | syrup waffle |
| Sultana (1 koekje) | sultana, sultana koekje, vruchtenbiscuit, sultanas, fruitbiscuit | 15g | 56 | 0.8 | 1.4 | 10 | 0.6 | - | Sultana biscuit (1) | fruit biscuit |
| Tic Tac (10 stuks) | tic tac, tictac, tic tacs, pepermunt tic tac, mini snoepjes | 5g | 20 | 0 | 0 | 5 | 0 | - | Tic Tac (10 pieces) | - |
| Tijgernootjes | tijgernootjes, tijgernoten, duyvis tijgernootjes, gecoate nootjes, tijger nootjes | 30g | 155 | 5 | 9 | 13 | 1.2 | - | Tijgernootjes (crunchy coated peanuts) | coated peanuts |
| Toblerone (3 punten) | toblerone, toblerone chocolade, driehoek chocolade, toblerone reep | 30g | 160 | 1.7 | 9 | 18 | 0.7 | - | Toblerone (3 triangles) | - |
| Toffee (1) | toffee, toffees, karamel toffee, toffee snoep, zachte karamel | 8g | 37 | 0.2 | 1.5 | 5.8 | 0 | - | Toffee (1) | caramel |
| Tompouce | tompouce, tompoes, tompoezen, tompouces, tompouce gebakje | 90g | 270 | 3 | 13 | 35 | 0.6 | - | Tompouce (custard slice) | custard slice, vanilla slice, mille-feuille |
| TUC cracker (1) | tuc, tuc cracker, tuc crackers, zoute cracker, tuckske, tuc koekje | 6g | 29 | 0.5 | 1.4 | 3.6 | 0.1 | - | TUC cracker (1) | salted cracker |
| Twix Protein wafel | twix protein, protein twix, eiwitwafel twix, proteine twix | 55g | 215 | 18 | 7 | 19 | 2.5 | - | Twix Protein bar | - |
| Winegums | winegums, wine gums, winegum, fruitgums, wijngummetjes, gummies wine | 40g | 135 | 2.5 | 0 | 31 | 0 | - | Wine gums | - |
| Wokkels (handvol) | wokkels, wokkel, smiths wokkels, wokkels paprika, spiraal chips, gedraaide chips, aardappelsnack wokkels | 30g | 160 | 1.5 | 9.5 | 16.5 | 0.9 | - | Wokkels (twisted crisps, handful) | - |
| Zure gummibeertjes | zure matjes, zure beertjes, sour gummies, zure snoepjes, zuur snoep, sour patch | 40g | 135 | 1.5 | 0 | 32 | 0 | - | Sour gummy bears | sour sweets, sour candy |
| Pure chocolade zonder toegevoegde suiker (1 vakje) | chocolade zonder suiker, pure chocolade zonder suiker, zwarte chocolade zonder suiker, suikervrije chocolade, chocolade suikervrij, sugar free chocolate | 10g | 50 | 0.9 | 4 | 2 | 1 | - | Dark chocolate with no added sugar (1 square) | sugar-free chocolate, no added sugar chocolate |

## 11. SAUZEN EN BIJGERECHTEN

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Champignonroomsaus | champignonsaus, champignonroom, paddenstoelensaus | 50ml | 110 | 1 | 10 | 4 | 0.3 | - | Mushroom cream sauce | mushroom sauce |
| Pepersaus | pepersaus, pepper sauce, groene pepersaus | 50ml | 80 | 1 | 7 | 3 | 0.2 | - | Pepper sauce | peppercorn sauce |
| Bearnaise | bearnaise, bearnaisesaus, sauce bearnaise | 50ml | 220 | 2 | 23 | 1.5 | 0 | - | Béarnaise | bearnaise sauce |
| Passata (tomaten) | passata, tomatensaus, tomatenpuree, gepelde tomaten | 100g | 30 | 1.5 | 0.2 | 6 | 1.5 | kal | Passata (tomato) | tomato puree, sieved tomatoes, tomato sauce |
| Bolognese saus | bolognese, bolo saus, pastasaus vlees | 100g | 130 | 9 | 8 | 5 | 1 | fe | Bolognese sauce | meat sauce, ragu |
| Zoetzure saus | zoetzuur, zoetzure saus, sweet sour | 50ml | 90 | 0.3 | 0 | 22 | 0.2 | - | Sweet and sour sauce | - |
| Mayo | mayo, mayonnaise | 15g | 110 | 0.2 | 12 | 0.2 | 0 | - | Mayo | - |
| Tartaarsaus | tartaarsaus, tartaar, tartare | 15g | 90 | 0.2 | 9 | 1.5 | 0 | - | Tartare sauce | tartar sauce |
| Ketchup | ketchup, tomatenketchup | 15g | 18 | 0.2 | 0 | 4 | 0.1 | - | Ketchup | tomato ketchup |
| Curryketchup | curryketchup, curry ketchup | 15g | 25 | 0.2 | 0.1 | 5.5 | 0.1 | - | Curry ketchup | - |
| Andalouse saus | andalouse, andalouse saus, andalou | 15g | 100 | 0.2 | 10 | 2 | 0 | - | Andalouse sauce (Belgian chip sauce) | - |
| Cocktailsaus | cocktailsaus, cocktail saus, rose saus | 15g | 80 | 0.2 | 8 | 2 | 0 | - | Cocktail sauce | marie rose sauce, seafood sauce |
| Looksaus | looksaus, knoflooksaus, garlic sauce, aioli | 15g | 100 | 0.3 | 10.5 | 1 | 0 | - | Garlic sauce | garlic mayo |
| Hollandaise | hollandaise, hollandse saus | 50ml | 200 | 1.5 | 21 | 1 | 0 | - | Hollandaise | - |
| Pesto | pesto, pesto genovese, rode pesto, groene pesto | 30g | 150 | 2 | 15 | 1 | 0.5 | - | Pesto | red pesto |
| Archiducsaus | archiduc, archiducsaus, archiduc saus, archiduc sauce, archiducsauce, archiduc roomsaus | 50g | 75 | 1 | 6.5 | 3 | 0.2 | - | Archiduc sauce (mushroom cream sauce) | - |
| Arrabiata saus | arrabiata, arrabiata saus, arrabbiata, arrabiatasaus, pittige tomatensaus, arrabiata sauce | 100g | 60 | 1.6 | 2.8 | 7 | 1.6 | - | Arrabbiata sauce | spicy tomato sauce |
| BBQ saus | bbq saus, barbecuesaus, barbecue saus, bbqsaus, barbeque saus, smokey bbq, bbq sauce, gochujang bbq | 15g | 24 | 0.2 | 0.1 | 5.5 | 0.1 | - | BBQ sauce | barbecue sauce |
| Bechamelsaus (witte saus) | bechamel, bechamelsaus, witte saus, bechamel saus, white sauce, béchamel, bechamelsauce | 50g | 65 | 1.6 | 4.5 | 4.5 | 0.1 | cal | Béchamel sauce (white sauce) | - |
| Bickysaus | bickysaus, bicky saus, bicky sauce, bickysauce, bicky, bickyburger saus | 15g | 65 | 0.2 | 6 | 2.5 | 0.1 | - | Bicky sauce (Belgian burger sauce) | burger sauce |
| Bolognesesaus | bolognese, bolognesesaus, bolognese saus, spaghettisaus, pastasaus vlees, ragu, bolognaise, bolognaisesaus, gehaktsaus | 100g | 95 | 5 | 5 | 7 | 1.3 | fe | Bolognese sauce (ragù) | meat sauce, spaghetti sauce |
| Carbonarasaus | carbonara, carbonarasaus, carbonara saus, pasta carbonara saus, spaghetti carbonara saus, room spek saus, carbonarasauce | 100g | 170 | 4 | 14.5 | 5 | 0.3 | - | Carbonara sauce | - |
| Cheddar-jalapeno dipsaus | cheddar dip, jalapeno cheese dip, nacho cheese saus, cheddar jalapeno saus, nacho kaassaus | 30g | 75 | 1.5 | 6 | 3.5 | 0.2 | cal | Cheddar jalapeño dip | nacho cheese sauce, cheese dip |
| Chimichurri | chimichurri, chimichurri saus, chimichurrisaus, chimichuri, chimi churri, kruidenolie saus | 15g | 55 | 0.3 | 5.5 | 0.8 | 0.3 | - | Chimichurri | - |
| Currysaus | currysaus, curry saus, curry sauce, currysauce, kerriesaus, curry-saus, curryketchup | 50g | 65 | 1 | 4.5 | 5 | 0.6 | - | Curry sauce | - |
| Demi-glace | demi-glace, demi glace, demiglace, demi-glace saus, bruine fond saus, kalfsfondsaus | 50g | 45 | 2.5 | 1.8 | 4 | 0.1 | - | Demi-glace | - |
| Dragonsaus | dragonsaus, dragon saus, tarragon sauce, dragonsauce, estragonsaus, dragonroomsaus | 50g | 80 | 0.8 | 7.5 | 2.5 | 0.2 | - | Tarragon sauce | - |
| Frietsaus | frietsaus, fritessaus, frietsausje, frietmayonaise, patatsaus, frituursaus, fritessauce, frietsaus 25% | 20g | 90 | 0.1 | 9 | 2.4 | 0 | - | Chip sauce (frietsaus) | fry sauce, dutch mayo, low-fat mayo |
| Gebakken aardappelen | gebakken aardappelen, gebakken aardappel, bratkartoffeln, roseval gebakken, aardappelen gebakken, roast potatoes | 150g | 215 | 3.5 | 9 | 30 | 2.5 | kal | Fried potatoes | sauteed potatoes, pan-fried potatoes |
| Gorgonzolasaus | gorgonzolasaus, gorgonzola saus, blauwe kaassaus, gorgonzolasauce, blauwe kaas saus | 50g | 110 | 2.8 | 10 | 2.5 | 0.1 | cal | Gorgonzola sauce | blue cheese sauce |
| Guacamole | guacamole, guacamole dip, avocado dip, guacamol, wakamole, guac, guacemole | 30g | 50 | 0.6 | 4.5 | 1.5 | 1 | - | Guacamole | - |
| Hete chilisaus (sambal-stijl) | hete saus, chilisaus, hot sauce, pittige saus, hete chilisaus, piri piri saus, scherpe saus, sambal saus | 10g | 8 | 0.2 | 0.1 | 1.5 | 0.2 | - | Hot chilli sauce (sambal-style) | chili sauce, sambal |
| Hoisinsaus | hoisin, hoisinsaus, hoisin saus, hoisin sauce, hoisinsauce, chinese barbecuesaus | 15g | 35 | 0.4 | 0.5 | 7 | 0.2 | - | Hoisin sauce | - |
| Hollandaisesaus | hollandaise, hollandaisesaus, hollandaise saus, sauce hollandaise, hollandaisesauce, botersaus, eierbotersaus | 30g | 75 | 0.7 | 7.8 | 0.8 | 0 | - | Hollandaise sauce | - |
| Honing-mosterdsaus | honing mosterd, honing-mosterdsaus, honey mustard, honingmosterd, honey mustard saus, mosterd honing dressing | 15g | 55 | 0.3 | 4.5 | 3.5 | 0.1 | - | Honey mustard sauce | honey mustard dressing |
| Joppiesaus | joppiesaus, joppie saus, joppie sauce, joppiesauce, joppie, joppy saus | 15g | 80 | 0.2 | 8 | 2 | 0.1 | - | Joppiesaus (Dutch curry and onion mayo sauce) | - |
| Kaassaus | kaassaus, kaas saus, cheese sauce, kaassauce, cheddarsaus, kaassausmix | 50g | 85 | 2.8 | 6.5 | 3.8 | 0.1 | cal | Cheese sauce | - |
| Ketjap manis | ketjap manis, ketjap, ketjapsaus, zoete sojasaus, kecap manis, ketjap saus | 15g | 35 | 0.8 | 0 | 8 | 0.1 | - | Kecap manis (sweet soy sauce) | sweet soy sauce |
| Mango chutney | mango chutney, mangochutney, chutney, mango chutney saus, indische chutney, mango chutney zoet | 15g | 35 | 0.1 | 0 | 8.5 | 0.2 | - | Mango chutney | - |
| Mosterdsaus | mosterdsaus, mosterd saus, mustard sauce, mosterdsauce, mosterdroomsaus, mosterdroom | 50g | 70 | 1.2 | 5.5 | 3.8 | 0.4 | - | Mustard sauce | - |
| Oestersaus | oestersaus, oyster sauce, oester saus, oestersauce, oester saus chinees | 15g | 15 | 0.4 | 0 | 3 | 0.1 | - | Oyster sauce | - |
| Pastasaus (tomaat-basilicum) | tomaat basilicum saus, pastasaus tomaat basilicum, tomaten basilicum saus, pastasaus basilicum, basilicum tomatensaus, tomato basil sauce, pastasaus tomaat-basilicum | 100g | 50 | 1.5 | 1.5 | 7.5 | 1.5 | - | Pasta sauce (tomato and basil) | tomato and basil sauce |
| Pestosaus (groen) | pesto, groene pesto, pesto verde, pesto genovese, basilicumpesto, pestosaus, pesto groen, pesto basilicum | 20g | 90 | 1.4 | 8.6 | 1.6 | 0.4 | - | Green pesto | basil pesto |
| Pittige tomatensalsa (taco) | taco saus, taco salsa, mexicaanse saus, pittige tacosaus, taco sauce, enchilada saus | 30g | 18 | 0.5 | 0.2 | 3.5 | 0.6 | - | Spicy tomato salsa (taco) | - |
| Provencaalse saus | provencaalse saus, provencaal, sauce provencale, provençaalse saus, provencaalsaus, provencaalse tomatensaus | 50g | 45 | 0.9 | 3.2 | 3.2 | 0.6 | - | Provençal sauce | - |
| Puttanesca saus | puttanesca, puttanesca saus, puttanescasaus, puttanesca sauce | 100g | 75 | 2 | 4.5 | 6.5 | 1.8 | - | Puttanesca sauce | - |
| Raita | raita, raita saus, yoghurt raita, komkommer raita, raitasaus, indische yoghurtdip | 30g | 25 | 1.1 | 1.3 | 2 | 0.2 | cal | Raita | - |
| Ranch dressing | ranch, ranch dressing, ranch saus, ranchsaus, ranch sauce, amerikaanse dressing, buttermilk dressing, ranch dip | 20g | 85 | 0.3 | 8.6 | 1.4 | 0.1 | - | Ranch dressing | - |
| Rauwkost (gemengde rauwe groente) | rauwkost, rauwe groente, rauwkostsalade, rauwkost mix, crudites, crudités | 100g | 32 | 1.5 | 0.4 | 5 | 2.5 | kal | Raw vegetable salad (mixed raw vegetables) | raw vegetables, mixed raw veg |
| Romige peperroomsaus | peperroomsaus, peper room saus, groene pepersaus, peperroomsauce, room pepersaus, pepersaus | 50g | 85 | 1 | 8 | 2.5 | 0.2 | - | Creamy peppercorn sauce | pepper cream sauce |
| Salsa (tomatensalsa) | salsa, tomatensalsa, salsa saus, salsa dip, mexicaanse salsa, salsasaus, pico de gallo | 30g | 12 | 0.4 | 0.1 | 2.3 | 0.5 | - | Salsa (tomato salsa) | - |
| Samuraisaus | samuraisaus, samurai saus, samurai sauce, samouraisaus, samouraï saus, samuraisauce, pittige mayonaise | 15g | 70 | 0.2 | 7 | 1.8 | 0.1 | - | Samurai sauce (spicy Belgian mayo sauce) | - |
| Satesaus (pindasaus) | satesaus, pindasaus, satesauce, peanut sauce, sate saus, saté saus, pindasausje, satesaus klaar | 30g | 75 | 2.4 | 5.5 | 3.8 | 0.9 | - | Satay sauce (peanut sauce) | - |
| Sojasaus | sojasaus, soja saus, soy sauce, sojasauce, ketjap asin, soja, zoute sojasaus | 15g | 10 | 1.5 | 0 | 1 | 0.1 | - | Soy sauce | soya sauce |
| Sriracha | sriracha, sriracha saus, srirachasaus, hot chili sauce, sriracha sauce, pittige chilisaus, rooster sauce | 10g | 10 | 0.2 | 0.1 | 2 | 0.1 | - | Sriracha | - |
| Sriracha mayo | sriracha mayo, srirachamayo, sriracha mayonaise, spicy mayo, pittige mayo, sriracha saus mayo | 15g | 95 | 0.2 | 10 | 1 | 0.1 | - | Sriracha mayo | - |
| Stroganoffsaus | stroganoffsaus, stroganoff saus, beef stroganoff saus, stroganoffsauce, stroganofsaus | 50g | 60 | 0.9 | 4.8 | 3.2 | 0.3 | - | Stroganoff sauce | - |
| Sweet chili saus | sweet chili, sweet chili saus, sweet chilisaus, zoete chilisaus, sweet chili sauce, zoete chili saus, chilisaus zoet | 15g | 35 | 0.1 | 0 | 8.5 | 0.1 | - | Sweet chilli sauce | - |
| Sweet & sour saus | sweet and sour, sweet sour saus, sweet and sour sauce, sweet & sour, zoetzure chinese saus, zoetzuur saus | 30g | 45 | 0.2 | 0.1 | 10.5 | 0.2 | - | Sweet & sour sauce (Chinese-style) | - |
| Teriyakisaus | teriyaki, teriyakisaus, teriyaki saus, teriyaki sauce, teriyakisauce, teriyaki marinade | 15g | 18 | 0.7 | 0 | 3.8 | 0.1 | - | Teriyaki sauce | - |
| Tomatensaus napoli | tomatensaus napoli, napoli saus, napolitana, tomatensaus, sugo, pastasaus tomaat, napolisaus, tomato sauce | 100g | 55 | 1.5 | 2.5 | 6.5 | 1.5 | - | Tomato sauce (napoli) | napolitana sauce, marinara sauce |
| Truffelsaus | truffelsaus, truffel saus, truffle sauce, truffelroomsaus, truffelsauce, truffelmayonaise | 30g | 75 | 1.2 | 7 | 2 | 0.4 | - | Truffle sauce | - |
| Tzatziki | tzatziki, tzatziki saus, tzatzikisaus, tzaziki, tsatsiki, komkommer knoflook dip, griekse yoghurtdip | 30g | 40 | 1.2 | 3.2 | 1.5 | 0.2 | cal | Tzatziki | - |
| Vinaigrette | vinaigrette, vinaigrette dressing, slasaus, salade dressing, vinaigrettesaus, frans dressing, azijn olie dressing, vinaigrette saus | 15g | 50 | 0.1 | 5 | 1.2 | 0 | - | Vinaigrette | salad dressing, french dressing |
| Vissaus | vissaus, fish sauce, vis saus, nuoc mam, vissauce, nampla | 10g | 4 | 0.8 | 0 | 0.2 | 0 | - | Fish sauce | - |
| Vleesjus (gravy) | vleesjus, jus, gravy, bruine jus, braadjus, jussaus, vlees jus, jus de viande | 50g | 35 | 1 | 2 | 3.2 | 0.1 | - | Gravy (meat jus) | - |
| Worcestershiresaus | worcestershire, worcestershiresaus, worcester saus, worcestershire sauce, worcestersaus, worchestersaus | 10g | 8 | 0.1 | 0 | 2 | 0 | - | Worcestershire sauce | - |
| Yoghurt-knoflookdressing | yoghurt dressing, yoghurt knoflook saus, yoghurtsaus, yoghurt dip, knoflook yoghurt saus | 30g | 35 | 1.4 | 2.5 | 1.8 | 0.1 | cal | Yoghurt and garlic dressing | garlic yogurt sauce, yogurt dressing |

## 12. DRANKEN (NIET-ALCOHOLISCH)

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Koffie zwart | zwarte koffie, koffie, espresso, americano | 250ml | 2 | 0.3 | 0 | 0 | 0 | - | Black coffee | coffee |
| Koffie met melk | koffie verkeerd, cafe au lait, latte, koffie melk | 250ml | 50 | 3 | 2 | 5 | 0 | cal | Coffee with milk | white coffee, milky coffee |
| Cappuccino | cappuccino, capuccino, cappu | 250ml | 80 | 4 | 4 | 6 | 0 | cal | Cappuccino | - |
| Thee zwart/groen | thee, groene thee, zwarte thee, earl grey, engelse thee | 250ml | 2 | 0 | 0 | 0 | 0 | - | Tea, black/green | tea, green tea, black tea |
| Sinaasappelsap | sinaasappelsap, jus orange, oj, appelsiensap | 200ml | 90 | 1.5 | 0.4 | 20 | 0.4 | kal | Orange juice | - |
| Fruitsap (gem) | fruitsap, vruchtensap, sap | 200ml | 95 | 1 | 0.3 | 22 | 0.4 | kal | Fruit juice (average) | juice |
| Smoothie (gem) | smoothie, fruit smoothie | 250ml | 180 | 3 | 1 | 38 | 3 | kal | Smoothie (average) | - |
| Cola normaal | cola, coca cola, coke, pepsi | 330ml | 140 | 0 | 0 | 35 | 0 | - | Cola, regular | regular coke, fizzy drink, soda |
| Cola zero / Monster Zero | cola zero, coke zero, cola light, monster zero, pepsi max | 330ml | 5 | 0 | 0 | 1 | 0 | - | Cola Zero / Monster Zero | diet coke, diet cola, zero sugar cola |
| Water | water, plat water | 1L | 0 | 0 | 0 | 0 | 0 | - | Water | still water, tap water |
| Spuitwater | spuitwater, bruiswater, sparkling water, spa rood | 1L | 0 | 0 | 0 | 0 | 0 | - | Sparkling water | fizzy water, soda water, carbonated water |
| Ice tea (33cl) | ice tea, lipton ice tea, iced tea, ijsthee | 330ml | 100 | 0 | 0 | 25 | 0 | - | Iced tea (33 cl) | - |
| Ice tea zero (33cl) | ice tea zero, ice tea light | 330ml | 5 | 0 | 0 | 1 | 0 | - | Iced tea zero (33 cl) | sugar-free iced tea |
| Red Bull (25cl) | red bull, energy drink, monster, rockstar | 250ml | 115 | 0 | 0 | 28 | 0 | - | Red Bull (25 cl) | - |
| Sprite / 7up (33cl) | sprite, 7up, seven up, fanta lemon | 330ml | 140 | 0 | 0 | 33 | 0 | - | Sprite / 7UP (33 cl) | lemonade, lemon-lime soda |
| Fanta orange (33cl) | fanta, fanta orange, oasis | 330ml | 145 | 0 | 0 | 35 | 0 | - | Fanta Orange (33 cl) | orangeade, orange soda |
| AA drink / Aquarius (50cl) | aa drink, aquarius, sportdrank, gatorade, isostar, powerade | 500ml | 100 | 0 | 0 | 24 | 0 | - | AA Drink / Aquarius (50 cl) | sports drink |
| Plantaardige melk (haver/amandel) | havermelk, amandelmelk, oat milk, plantmelk, sojamelk, rijstmelk, plantaardige melk | 200ml | 90 | 1 | 3 | 14 | 0.5 | cal | Plant-based milk (oat/almond) | almond milk, soya milk, soy milk, rice milk, plant milk, oat drink |
| Warme chocomelk | warme chocomelk, hot chocolate, cacao melk, warme chocolade | 250ml | 230 | 8 | 10 | 28 | 1 | cal, b12 | Hot chocolate (large, 250 ml) | cocoa, hot cocoa |
| 7Up / Sprite | 7up, seven up, sprite, lemon lime, lemon-lime frisdrank, citroen limoen frisdrank, 7 up, sprite frisdrank | 330ml | 109 | 0 | 0 | 27 | 0 | - | 7UP / Sprite (lemon-lime soft drink) | lemonade, lemon-lime soda |
| Aardbeienmilkshake | aardbeienmilkshake, aardbei milkshake, strawberry milkshake, aardbeien shake, aardbeimilkshake | 300ml | 308 | 8 | 8 | 48 | 0 | cal | Strawberry milkshake | - |
| ACE-sap | ace sap, ace-sap, ace drink, ace fruitdrank, multivruchtensap ace, vruchtendrank ace | 250ml | 118 | 0.8 | 0.3 | 28 | 0.5 | - | ACE juice (orange, carrot, lemon) | multivitamin juice |
| Actimel | actimel, actimel flesje, probiotica drinkyoghurt, danone actimel, gefermenteerde melkdrank | 100ml | 70 | 2.7 | 1.5 | 11 | 0 | cal | Actimel | probiotic yoghurt drink, probiotic yogurt drink |
| Ananassap | ananassap, ananas sap, pineapple juice, ananassapje | 250ml | 125 | 0.8 | 0.3 | 30 | 0.5 | - | Pineapple juice | - |
| Appelsap | appelsap, appel sap, apple juice, appelsapje, troebel appelsap, helder appelsap | 250ml | 115 | 0.3 | 0.3 | 28 | 0.5 | - | Apple juice | - |
| Bananenmilkshake | bananenmilkshake, banaan milkshake, banana milkshake, bananen shake, bananamilkshake | 300ml | 308 | 9 | 8 | 47 | 0.5 | cal, kal | Banana milkshake | - |
| Bietensap | bietensap, biet sap, beet juice, rode bietensap, beetroot juice | 200ml | 64 | 1.6 | 0.2 | 14 | 1.5 | kal | Beetroot juice | - |
| Bitter lemon | bitter lemon, bitterlemon, schweppes bitter lemon, citroen bitter | 250ml | 88 | 0 | 0 | 22 | 0 | - | Bitter lemon | - |
| Bubble tea | bubble tea, bubbletea, boba, boba tea, parels thee, tapioca thee, bubbel thee | 350ml | 255 | 2 | 3 | 55 | 0 | - | Bubble tea | - |
| Cassis | cassis, cassis frisdrank, zwarte bessen frisdrank, blackcurrant, cassis limonade | 250ml | 105 | 0 | 0 | 26 | 0 | - | Cassis (blackcurrant soft drink) | blackcurrant soda |
| Chai latte | chai latte, chai, kruidenthee latte, chai thee, spiced chai, masala chai | 250ml | 190 | 6 | 6 | 28 | 0 | cal | Chai latte | - |
| Chocolademelk (Cecemel) | cecemel, chocomel, chocolademelk, choco melk, chocolate milk, chocomelk koud | 200ml | 142 | 6.6 | 4 | 20 | 0.6 | cal, b12 | Chocolate milk (Cécémel) | cold chocolate milk |
| Citroenlimonade (zelfgemaakt) | citroenlimonade, limonade citroen, lemonade, verse limonade, citroen limonade, homemade lemonade | 250ml | 96 | 0 | 0 | 24 | 0 | - | Lemonade (home-made) | fresh lemonade |
| Citroensap puur (scheutje) | citroensap, citroen sap, lemon juice, citroensap puur, citroensapje | 15ml | 4 | 0.1 | 0 | 1 | 0 | - | Lemon juice, pure (splash) | - |
| Cranberrysap | cranberrysap, cranberry sap, cranberry juice, veenbessensap, cranberrysapje, ocean spray | 250ml | 120 | 0.3 | 0.3 | 30 | 0 | - | Cranberry juice | - |
| Crystal Clear | crystal clear, crystal clear water, gearomatiseerd water, smaakwater, water met smaakje suikervrij | 500ml | 2 | 0 | 0 | 0 | 0 | - | Crystal Clear (flavoured water) | flavoured water, sugar-free flavoured water, flavored water |
| Diksap aangelengd | diksap, diksap aangelengd, vruchtensiroop, aangelengd diksap, karvan cevitam | 250ml | 50 | 0.2 | 0 | 12 | 0 | - | Diksap fruit cordial, diluted | squash, fruit squash, cordial |
| Dr Pepper | dr pepper, dr. pepper, doctor pepper, drpepper | 330ml | 140 | 0 | 0 | 35 | 0 | - | Dr Pepper | - |
| Druivensap | druivensap, druiven sap, grape juice, witte druivensap, rode druivensap | 250ml | 155 | 0.5 | 0.3 | 38 | 0 | - | Grape juice | - |
| Energiedrank zero | energiedrank zero, energy drink zero, red bull sugarfree, monster zero, energiedrank suikervrij | 250ml | 5 | 0 | 0 | 1 | 0 | - | Energy drink zero | sugar-free energy drink |
| Flat white | flat white, flatwhite, koffie flat white, witte koffie | 200ml | 118 | 6 | 6.5 | 9 | 0 | cal | Flat white | - |
| Frappuccino | frappuccino, frappe, frappucino, starbucks frappuccino, koffie frappe, ijskoffie frappe | 250ml | 200 | 4 | 7 | 30 | 0 | cal | Frappuccino | - |
| Gemberdrank shot | gembershot, ginger shot, gemberdrank, gember shot, kurkuma gember shot, ginger drink | 60ml | 25 | 0.2 | 0 | 5 | 0 | - | Ginger shot | - |
| Gemberthee | gemberthee, gember thee, ginger tea, verse gemberthee, gember citroen thee | 250ml | 4 | 0 | 0 | 1 | 0 | - | Ginger tea | - |
| Ginger ale | ginger ale, gember ale, gingerale, canada dry, fever tree ginger ale | 250ml | 90 | 0 | 0 | 23 | 0 | - | Ginger ale | - |
| Granaatappelsap | granaatappelsap, pomegranate juice, granaatappel sap, granaatappelsapje | 250ml | 135 | 0.4 | 0.5 | 32 | 0 | - | Pomegranate juice | - |
| Grapefruitsap | grapefruitsap, grapefruit sap, grapefruit juice, pompelmoessap, pompelmoes sap | 250ml | 100 | 1 | 0.3 | 23 | 0 | - | Grapefruit juice | - |
| Groentesap (V8) | groentesap, groentensap, v8, vegetable juice, gemengd groentesap | 200ml | 36 | 1.5 | 0 | 7 | 1.5 | kal | Vegetable juice (V8) | - |
| Ice tea green | ice tea green, icetea green, green ice tea, ijsthee groen, lipton ice tea green, groene ijsthee, ice tea groene thee | 330ml | 66 | 0 | 0 | 16 | 0 | - | Iced tea green | green iced tea |
| IJskoffie (beker) | ijskoffie, iced coffee, ice coffee, koude koffie, iced latte, ijs koffie | 250ml | 120 | 4.5 | 3.5 | 18 | 0 | cal | Iced coffee (cup) | - |
| Kokoswater | kokoswater, coconut water, kokosnootwater, coco water, vita coco | 330ml | 70 | 1.7 | 0.3 | 15 | 0 | kal, mag | Coconut water | - |
| Kombucha | kombucha, gefermenteerde thee, combucha, kombucha thee | 250ml | 30 | 0 | 0 | 7 | 0 | - | Kombucha | - |
| Latte macchiato | latte macchiato, latte, koffie verkeerd, melkkoffie, caffe latte | 250ml | 138 | 6.5 | 6 | 14 | 0 | cal | Latte macchiato | - |
| Limonadesiroop aangelengd | limonadesiroop, siroop aangelengd, limonade, roosvicee aangelengd, teisseire, aangelengde siroop | 250ml | 44 | 0 | 0 | 11 | 0 | - | Squash, diluted (limonadesiroop) | cordial, fruit squash, diluted syrup |
| Limonadesiroop puur (onverdund) | limonadesiroop puur, siroop puur, onverdunde siroop, roosvicee puur, teisseire siroop | 20ml | 48 | 0 | 0 | 12 | 0 | - | Squash, undiluted (syrup) | cordial concentrate, undiluted squash |
| Matcha latte | matcha latte, matcha, groene thee latte, matcha thee latte, iced matcha, green tea latte | 250ml | 148 | 6.5 | 5.5 | 18 | 0 | cal | Matcha latte | - |
| Multivitaminesap | multivitaminesap, multivruchtensap, multivitamine sap, multifruit, vruchtensap multi | 250ml | 118 | 0.8 | 0.3 | 28 | 0.5 | - | Multivitamin juice | multifruit juice |
| Perensap | perensap, peren sap, pear juice, perensapje | 250ml | 120 | 0.3 | 0.3 | 29 | 0.5 | - | Pear juice | - |
| Proteine shake RTD (flesje) | proteine shake, eiwitshake, protein shake, proteineshake, kant en klare eiwitshake, ehrmann high protein, arla protein drink, chocomel protein, proteine chocomelk, proteinedrank chocolade, protein drink | 330ml | 160 | 25 | 3 | 7 | 1 | cal | Protein shake RTD (bottle) | ready-to-drink protein shake, protein milk |
| Ranja | ranja, ranja aangelengd, kinderlimonade, oranje limonade, ranja siroop | 250ml | 48 | 0 | 0 | 12 | 0 | - | Ranja (diluted orange squash) | orange squash |
| Rivella | rivella, rivella frisdrank, melkserum drank, rivela | 250ml | 36 | 0 | 0 | 9 | 0 | - | Rivella | - |
| Rooibosthee | rooibosthee, rooibos, rooibos thee, roodbos thee, red tea, rooibosthee zonder suiker | 250ml | 2 | 0 | 0 | 0 | 0 | - | Rooibos tea | redbush tea |
| Roosvicee | roosvicee, rozenbottelsiroop, roosvicee aangelengd, ijzerdrank, roosvicee ferro | 200ml | 72 | 0 | 0 | 18 | 0 | fe | Roosvicee (rosehip drink) | rosehip syrup drink |
| Sinas (sinaasappellimonade) | sinas, sinaasappellimonade, orange soda, sinas frisdrank, sinasje, orangina | 330ml | 145 | 0 | 0 | 36 | 0 | - | Orangeade (sinas) | fizzy orange |
| Spa blauw (plat water) | spa blauw, spa plat, plat water, mineraalwater, stil water, bronwater, water zonder bubbels, still water | 250ml | 0 | 0 | 0 | 0 | 0 | - | Spa Blauw (still water) | mineral water, still mineral water, spring water |
| Spa Fruit | spa fruit, spa fruit appel, spa fruit perzik, light frisdrank spa, spa-fruit | 330ml | 80 | 0 | 0 | 20 | 0 | - | Spa Fruit (sparkling fruit drink) | - |
| Sportdrank isotoon | sportdrank, isotone drank, isotoon, sports drink, powerade, gatorade, dorstlesser | 500ml | 120 | 0 | 0 | 30 | 0 | kal | Isotonic sports drink | isotonic drink |
| Tomatensap | tomatensap, tomaten sap, tomato juice, tomatensapje | 200ml | 32 | 1.5 | 0 | 6 | 1 | kal | Tomato juice | - |
| Tonic | tonic, tonic water, fever tree tonic, schweppes tonic, indian tonic | 250ml | 88 | 0 | 0 | 22 | 0 | - | Tonic water | - |
| Verse muntthee | muntthee, verse munt thee, mint tea, marokkaanse thee, munt thee | 250ml | 2 | 0 | 0 | 0 | 0 | - | Fresh mint tea | moroccan mint tea |
| Vitaminewater | vitaminewater, vitamin water, vitamine water, glaceau, vitaminewater flesje | 500ml | 92 | 0 | 0 | 23 | 0 | - | Vitamin water | - |
| Vlierbloesemsiroop aangelengd | vlierbloesem siroop, vlierbloesemsiroop, elderflower drink, vlierbloesem limonade, vlierbloesem drank | 250ml | 42 | 0 | 0 | 10 | 0 | - | Elderflower cordial, diluted | elderflower squash |
| Warme chocolademelk | warme chocolademelk, warme chocomelk, warme chocolade, hot chocolate, warme choco, chocolademelk warm, cacao melk, hete chocolademelk | 200ml | 150 | 6 | 5 | 21 | 1 | cal, b12 | Hot chocolate (200 ml) | cocoa, hot cocoa |
| Wortelsap | wortelsap, wortel sap, carrot juice, worteltjessap, wortelsapje | 200ml | 55 | 1 | 0.3 | 12 | 1.5 | kal | Carrot juice | - |
| Yakult | yakult, yakult flesje, probiotica drank, gefermenteerde melkdrank, yacult | 65ml | 50 | 1.3 | 0 | 11 | 0 | - | Yakult | probiotic drink |

## 13. RESTAURANT/HORECA (SCHATTINGEN)

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Pasta carbonara (resto) | carbonara, pasta carbonara, spaghetti carbonara | 350g | 750 | 28 | 35 | 75 | 3 | - | Pasta carbonara (restaurant) | - |
| Pasta bolognese (resto) | spaghetti bolognese, pasta bolo, bolo, spag bolo | 350g | 650 | 28 | 22 | 80 | 5 | - | Pasta bolognese (restaurant) | spag bol |
| Pasta met seafood | pasta zeevruchten, pasta seafood, spaghetti vongole, pasta vis | 350g | 580 | 25 | 18 | 75 | 3 | - | Seafood pasta | pasta with seafood |
| Pizza margherita (resto) | pizza margherita, pizza tomaat mozzarella, pizza klassiek | 350g | 800 | 32 | 25 | 105 | 6 | - | Pizza margherita (restaurant) | - |
| Pizza salami (resto) | pizza salami, pizza peperoni, pizza pepperoni | 380g | 950 | 38 | 38 | 105 | 6 | - | Pizza salami (restaurant) | - |
| Hamburger menu (burger + frietjes) | burger menu, hamburger menu, burger met frietjes | 500g | 1100 | 40 | 55 | 100 | 6 | - | Burger meal (burger + fries) | burger and chips, burger and fries |
| Steak frietjes (resto, 200g vlees) | steak frietjes, steak met frieten, biefstuk frietjes | 500g | 950 | 50 | 50 | 60 | 4 | - | Steak and fries (restaurant, 200 g meat) | steak frites, steak and chips |
| Salade bowl gemiddeld | salade bowl, bowl salade, poke bowl, salad bowl | 400g | 400 | 25 | 18 | 30 | 8 | - | Salad bowl (average) | - |
| Chinees (resto, gem) | chinees, chinese maaltijd, wok, nasi, mihoen chinees | 500g | 900 | 35 | 35 | 105 | 4 | - | Chinese meal (restaurant, average) | chinese takeaway, chinese food |
| Quick wrap menu | quick wrap, wrap menu, wrap quick | 500g | 750 | 25 | 30 | 80 | 4 | - | Quick wrap meal | - |
| Panini kip | panini, panini kip, broodje kip warm | 200g | 480 | 25 | 18 | 45 | 3 | - | Chicken panini | - |
| Pittabroodje | pita broodje, pita gerecht, pita kebab, pita doner | 250g | 580 | 28 | 22 | 55 | 4 | - | Pitta sandwich (kebab) | doner pitta, pitta kebab |
| Tiramisu (resto, 1 portie) | tiramisu, tiramisu resto, italiaans dessert | 150g | 460 | 7 | 30 | 38 | 0.5 | - | Tiramisu (restaurant, 1 portion) | - |
| Dame blanche | dame blanche, vanille ijs warme choco, ijs met chocolade | 200g | 480 | 5 | 28 | 50 | 1 | - | Dame blanche (vanilla ice cream with hot chocolate sauce) | ice cream sundae |
| Pain perdu dessert (resto) | pain perdu dessert, verloren brood dessert, wentelteefje dessert | 200g | 520 | 9 | 22 | 65 | 2 | - | French toast dessert (restaurant) | - |
| Vol-au-vent (gerecht) | vol au vent, vol-au-vent, koninginnenhapje, vide | 350g | 580 | 35 | 30 | 38 | 2 | fe | Vol-au-vent (chicken in cream sauce, dish) | chicken vol-au-vent |
| Vol-au-vent met frieten | vol au vent met frieten, koninginnenhapje met friet, vide friet | 650g | 1100 | 40 | 55 | 90 | 5 | fe, kal | Vol-au-vent with fries (large portion) | - |
| Nasi goreng (resto) | nasi, nasi goreng, gebakken rijst, indonesische rijst | 400g | 700 | 25 | 28 | 80 | 4 | - | Nasi goreng (restaurant) | fried rice, indonesian fried rice |
| Bami goreng (resto) | bami, bami goreng, gebakken noedels, indonesische noedels | 400g | 650 | 24 | 25 | 75 | 4 | - | Bami goreng (restaurant) | fried noodles, indonesian fried noodles |
| Loempia (grote) | loempia, vietnamese loempia, spring roll, lente roll | 150g | 350 | 9 | 18 | 38 | 3 | - | Spring roll (large) | - |
| Stoofvlees met frieten (resto) | stoofvlees met frieten, stoverij frieten, carbonnades frites | 550g | 1050 | 35 | 50 | 100 | 6 | fe, kal | Stoofvlees with fries (Flemish beef stew, restaurant) | flemish stew with fries, beef stew with chips |
| Mosselen met frieten (1kg) | mosselen met frieten, moules frites, mosselen friet | 1500g | 1500 | 70 | 70 | 150 | 8 | fe, b12, omega-3 | Mussels with fries (1 kg) | mussels and chips |
| Croque met soep en sla | croque resto, croque maaltijd, croque met soep | 350g | 580 | 25 | 28 | 50 | 4 | cal | Croque monsieur with soup and salad | - |
| Mitraillette | mitraillette, mitraille, brood met frieten en vlees | 350g | 1100 | 30 | 60 | 95 | 6 | - | Mitraillette (baguette with fries and meat) | - |
| Sushi maaltijd (12 stuks) | sushi maaltijd, sushi set, sushi platter | 250g | 400 | 12 | 5 | 75 | 2 | - | Sushi meal (12 pieces) | - |
| Babi pangang (met rijst) | babi pangang, babipangang, varkensvlees zoetzuur, chinees babi, babi met rijst, babi pangang speciaal | 400g | 660 | 28 | 30 | 68 | 3 | fe, zn, b12 | Babi pangang (with rice) | sweet and sour pork |
| Babi pangang schotel | babi pangang schotel, babipangang schotel, babi pangang speciaal, babi schotel, babi pangang bord, babi pangang met rijst en saus, babi pangang compleet | 500g | 760 | 30 | 34 | 82 | 4 | fe, zn, b12 | Babi pangang platter | - |
| Bibimbap | bibimbap, koreaanse rijst, bibimbap kom, koreaanse bowl, rijst met groenten en ei korea, bibimbap rund | 450g | 560 | 24 | 18 | 76 | 7 | fe, zn | Bibimbap | korean rice bowl |
| Biryani (kip) | biryani, biriyani, kip biryani, indiase rijst, biryani rijst, gekruide rijst kip, chicken biryani | 400g | 620 | 28 | 22 | 78 | 4 | fe, zn | Biryani (chicken) | - |
| Bruschetta (2 stuks) | bruschetta, brusketta, bruschetta tomaat, italiaans voorgerecht brood, geroosterd brood tomaat, bruschetta tomaat basilicum | 140g | 280 | 7 | 12 | 36 | 3 | - | Bruschetta (2 pieces) | - |
| Burrito | burrito, mexicaanse burrito, kip burrito, burrito wrap, gevulde tortilla, bean burrito, burrito bonen | 350g | 640 | 26 | 24 | 80 | 9 | fe, cal | Burrito | - |
| Butter chicken (met rijst) | butter chicken, boterkip, murgh makhani, indiase kip curry, butterchicken met rijst, butter chicken kip | 450g | 720 | 36 | 36 | 62 | 4 | cal, fe, b12 | Butter chicken (with rice) | - |
| Caesar salad | caesar salad, caesarsalade, caesar salade, kip caesar, salade caesar, ceasar salad, caesar salad kip | 300g | 480 | 28 | 32 | 18 | 4 | cal, fe | Caesar salad | chicken caesar salad |
| Calzone | calzone, gevouwen pizza, calzone gevuld, pizza calzone, dichtgevouwen pizza, calzone ham | 300g | 740 | 32 | 30 | 86 | 5 | cal, fe | Calzone | folded pizza |
| Caprese (tomaat mozzarella) | caprese, caprese salade, tomaat mozzarella, insalata caprese, mozzarella tomaat basilicum, caprese voorgerecht | 200g | 280 | 15 | 20 | 8 | 2 | cal | Caprese (tomato and mozzarella) | tomato mozzarella salad |
| Carpaccio (rund) | carpaccio, rundercarpaccio, runder carpaccio, carpaccio rund, vlees carpaccio, carpaccio voorgerecht, carpaccio met parmezaan | 120g | 280 | 22 | 20 | 4 | 1 | fe, zn, b12 | Carpaccio (beef) | - |
| Chicken tikka masala (met rijst) | tikka masala, chicken tikka masala, kip tikka, tikka kip, indiase curry kip met rijst, tikka masala kip | 450g | 680 | 38 | 30 | 62 | 4 | fe, b12 | Chicken tikka masala (with rice) | - |
| Chili con carne (met rijst) | chili con carne, chili, chilli con carne, mexicaanse chili, chili met rijst, bonen met gehakt, chili con carne rijst | 400g | 540 | 30 | 20 | 58 | 11 | fe, zn, mag | Chilli con carne (with rice) | chili with rice |
| Club sandwich | club sandwich, clubsandwich, club broodje, driedubbele sandwich, club sandwich kip, clubsandwich kip | 300g | 640 | 30 | 34 | 52 | 4 | fe, b12 | Club sandwich | - |
| Cordon bleu met frietjes | cordon bleu, cordonbleu, kip cordon bleu, gevulde schnitzel, cordon bleu met friet, cordon bleu friet | 420g | 860 | 44 | 46 | 64 | 4 | cal, fe, zn, b12 | Cordon bleu with fries | - |
| Couscous met groenten | couscous, couscous groenten, marokkaanse couscous, couscousschotel, couscous salade, couscous met groenten, kousekous | 350g | 420 | 12 | 12 | 66 | 8 | fe, mag | Couscous with vegetables | vegetable couscous |
| Dim sum (gestoomd, 4 stuks) | dim sum, dimsum, gestoomde hapjes, chinese hapjes, dumplings gestoomd, har gow, dim sum 4 stuks | 160g | 300 | 14 | 12 | 34 | 2 | fe | Dim sum (steamed, 4 pieces) | steamed dumplings |
| Durum (shoarma) | durum, doner durum, durum shoarma, durumrol, durum kebab, wrap shoarma, durum doner | 350g | 680 | 35 | 30 | 68 | 5 | fe, zn, b12 | Dürüm (shawarma wrap) | doner wrap, kebab wrap |
| Falafel wrap | falafel wrap, falafelwrap, falafel, falafel rol, veggie wrap falafel, falafelbroodje, falafel wrap vega | 300g | 560 | 18 | 24 | 68 | 9 | fe, mag | Falafel wrap | - |
| Fish and chips | fish and chips, fish&chips, vis met friet, gebakken vis met friet, kibbeling met friet, fish n chips, fish and chips kabeljauw | 400g | 880 | 34 | 48 | 78 | 6 | vitd | Fish and chips | - |
| Foe yong hai (met rijst) | foe yong hai, foeyonghai, fu yong hai, chinese omelet met saus, foe yong hai met rijst, foeyong, foo yong, omelet zoetzuur met rijst | 450g | 720 | 26 | 34 | 76 | 3 | fe, b12 | Foo yong hai (with rice) | egg foo young with rice |
| Friet met mayonaise (portie) | friet met mayonaise, frieten met mayo, patat met mayo, friet mayo, frietjes met mayonaise, patat mayo, friet met saus, vlaamse frieten mayo | 250g | 620 | 6 | 40 | 58 | 5 | - | Fries with mayonnaise (portion) | chips with mayo, fries with mayo |
| Garnaalkroketten (2 stuks) | garnaalkroketten, garnalenkroketten, kroket garnaal, belgische garnaalkroket, 2 garnaalkroketten, garnaalkroket | 160g | 420 | 14 | 26 | 32 | 2 | zn, b12 | Shrimp croquettes (2 pieces) | prawn croquettes |
| Groene curry (Thais, met rijst) | groene curry, thaise groene curry, green curry, groene kerrie, curry groen met rijst, groene curry kip | 450g | 600 | 26 | 28 | 58 | 5 | fe | Green curry (Thai, with rice) | thai green curry |
| Gyoza (6 stuks) | gyoza, gyozas, japanse dumplings, gebakken dumplings, potstickers, gyoza kip, gyoza varken | 180g | 360 | 15 | 16 | 40 | 3 | fe, zn | Gyoza (6 pieces) | japanese dumplings |
| Gyrosschotel (met frietjes) | gyros, gyrosschotel, gyros schotel, griekse gyros, gyros met frieten, gyrosbord, gyros schotel friet | 450g | 840 | 40 | 50 | 58 | 5 | fe, zn, b12 | Gyros platter (with fries) | - |
| Kaaskroketten (2 stuks) | kaaskroketten, kaaskroket, kroket kaas, belgische kaaskroket, 2 kaaskroketten, kaaskroketjes | 160g | 440 | 15 | 28 | 34 | 2 | cal | Cheese croquettes (2 pieces) | - |
| Kapsalon | kapsalon, kapsalon schotel, kapsalon klein, shoarma kapsalon, kapsalon met kaas, kapsalon groot | 500g | 1100 | 48 | 68 | 70 | 6 | fe, zn, cal, b12 | Kapsalon (fries with shawarma and cheese) | - |
| Kebab (broodje doner) | kebab, doner kebab, kebab broodje, broodje kebab, doner, donerbroodje, broodje doner | 320g | 620 | 32 | 28 | 62 | 5 | fe, zn, b12 | Kebab (doner sandwich) | - |
| Moussaka | moussaka, moesaka, griekse moussaka, aubergine ovenschotel, moussaka gehakt, moussaka schotel | 400g | 620 | 28 | 40 | 36 | 6 | cal, fe, zn, b12 | Moussaka | - |
| Nachos met kaas en guacamole | nachos, nacho's, nachos met kaas, loaded nachos, tortilla chips met kaas, nachoschotel, nachos guacamole | 300g | 720 | 18 | 44 | 64 | 8 | cal, fe | Nachos with cheese and guacamole | - |
| Pad thai | pad thai, padthai, thaise noedels, pad thai kip, thaise wok noedels, pad thai garnaal | 400g | 620 | 26 | 24 | 74 | 4 | fe, zn | Pad thai | thai noodles |
| Paella | paella, spaanse paella, paella mixta, paella zeevruchten, rijst met zeevruchten, paella kip, paella vis | 400g | 560 | 30 | 18 | 68 | 4 | fe, zn, b12 | Paella | - |
| Pasta arrabiata | pasta arrabiata, arrabiata, penne arrabiata, pittige tomatenpasta, pasta arabiata, arrabiata pasta | 400g | 520 | 15 | 16 | 80 | 7 | fe | Pasta arrabbiata | - |
| Pasta pesto (kip) | pasta pesto, pesto pasta, kip pesto pasta, pasta met pesto, groene pasta kip, pasta pesto kip | 400g | 680 | 30 | 32 | 68 | 5 | cal, fe | Pesto pasta (chicken) | chicken pesto pasta |
| Pho (Vietnamese noedelsoep) | pho, pho bo, vietnamese soep, pho soep, noedelsoep vietnamees, pho ga, pho rund | 500g | 380 | 26 | 7 | 52 | 3 | fe, b12 | Pho (Vietnamese noodle soup) | - |
| Pizza hawaii (resto) | pizza hawaii, pizza hawai, ananas pizza, pizza ham ananas, hawaiiaanse pizza, pizza hawaii ham | 350g | 820 | 36 | 30 | 98 | 6 | cal, fe | Pizza Hawaii (restaurant) | hawaiian pizza, ham and pineapple pizza |
| Pizza quattro formaggi (resto) | pizza quattro formaggi, vier kazen pizza, kaaspizza, pizza 4 kazen, quattro formaggi, pizza quattro formaggi resto | 350g | 900 | 40 | 44 | 86 | 5 | cal, fe | Pizza quattro formaggi (restaurant) | four cheese pizza |
| Pizza salami/pepperoni (resto) | pizza salami, pizza pepperoni, salamipizza, pepperoni pizza, pizza salami pepperoni, pizza diavola, pizza spicy salami, pizza worst | 360g | 900 | 38 | 40 | 98 | 6 | cal, fe, zn | Pizza salami/pepperoni (restaurant) | - |
| Quesadilla (kaas en kip) | quesadilla, kaas quesadilla, kip quesadilla, mexicaanse quesadilla, gevulde tortilla kaas, quesadilla kip | 250g | 580 | 28 | 30 | 48 | 4 | cal, fe | Quesadilla (cheese and chicken) | chicken quesadilla |
| Ramen (kom) | ramen, ramen soep, noodlesoep, ramen kom, japanse noodlesoep, tonkotsu ramen, ramen noedels | 500g | 480 | 24 | 16 | 58 | 4 | fe, b12 | Ramen (bowl) | japanese noodle soup |
| Rendang (met rijst) | rendang, rundvlees rendang, indonesische rendang, rendang met rijst, beef rendang, rendang rund | 400g | 660 | 34 | 36 | 52 | 4 | fe, zn, b12 | Rendang (with rice) | - |
| Rode curry (Thais, met rijst) | rode curry, thaise rode curry, red curry, rode kerrie, curry rood met rijst, rode curry kip | 450g | 620 | 28 | 30 | 58 | 5 | fe | Red curry (Thai, with rice) | thai red curry |
| Sate kip (4 stokjes) | sate kip, kipsate, sate stokjes, sate ajam, 4 satestokjes, kip saté, sate kip zonder rijst, sateprikkers kip | 200g | 360 | 40 | 20 | 4 | 1 | fe, zn, b12 | Chicken satay (4 skewers) | satay skewers |
| Sateschotel (met pindasaus en rijst) | sate, sateschotel, sate schotel, kipsate, sate met pindasaus | 450g | 780 | 42 | 42 | 58 | 5 | fe, zn, b12 | Satay platter (with peanut sauce and rice) | chicken satay with rice |
| Scampi diabolique (met brood) | scampi diabolique, scampi diablo, pittige scampi, scampi in tomatensaus, scampi voorgerecht, scampi diabolique brood | 250g | 380 | 26 | 18 | 24 | 3 | zn, b12 | Scampi diabolique (spicy prawns, with bread) | spicy prawns in tomato sauce |
| Shoarmaschotel (met saus en frietjes) | shoarma, shoarmaschotel, shawarma, shoarma schotel, sjoarma, shoarmaschotel met frieten, shoarmabord | 450g | 820 | 42 | 48 | 52 | 5 | fe, zn, b12 | Shawarma platter (with sauce and fries) | - |
| Souvlaki (spies, 2 stuks) | souvlaki, souvlakia, griekse spies, varkensspies grieks, souvlaki spies, 2 souvlaki, souvlaki spiesjes | 200g | 420 | 34 | 28 | 6 | 1 | fe, zn, b12 | Souvlaki (skewer, 2 pieces) | greek skewers |
| Spaghetti met balletjes | spaghetti met balletjes, spaghetti meatballs, spaghetti gehaktballetjes, pasta balletjes, spaghetti balletjes, spaghetti met gehaktballetjes | 450g | 680 | 32 | 26 | 78 | 6 | fe, zn, b12 | Spaghetti with meatballs | - |
| Stoofvlees met friet (Vlaams) | stoofvlees met friet, stoverij met friet, vlaams stoofvlees, stoofvlees friet, carbonnade met frieten, stoofvlees frieten, vlaamse stoverij, rundstoofvlees met friet | 450g | 820 | 34 | 42 | 74 | 6 | fe, zn, b12 | Stoofvlees with fries (Flemish beef stew) | flemish stew with fries, beef stew with chips |
| Taco (rund, 2 stuks) | taco, tacos, taco's, mexicaanse taco, rundvlees taco, soft taco, 2 tacos | 220g | 420 | 20 | 20 | 42 | 5 | fe, zn | Taco (beef, 2 pieces) | beef tacos |
| Tajine (kip met groenten) | tajine, tagine, marokkaanse tajine, kip tajine, tajine kip met couscous, tajine kip | 450g | 560 | 34 | 22 | 58 | 7 | fe, mag | Tagine (chicken with vegetables) | chicken tagine |
| Tom kha kai (Thaise kokossoep) | tom kha kai, tom kha, thaise kokossoep, kokossoep kip thais, tomkha, tom kha gai, tom kha kip | 350g | 380 | 18 | 28 | 16 | 2 | - | Tom kha gai (Thai coconut soup) | thai coconut soup |
| Tom yum (Thaise soep) | tom yum, tomyum, thaise pittige soep, tom yum goong, thaise garnalensoep, tom yam, tom yum garnaal | 350g | 180 | 16 | 7 | 14 | 2 | b12, zn | Tom yum (Thai soup) | thai hot and sour soup |
| Vitello tonnato | vitello tonnato, vitello, kalfsvlees met tonijnsaus, vitellotonnato, italiaans voorgerecht kalf, vitello tonato | 150g | 320 | 26 | 22 | 4 | 0 | fe, b12 | Vitello tonnato | veal with tuna sauce |
| Vol-au-vent met friet | vol-au-vent met friet, volauvent, vol au vent, koninginnenhapje met friet, vol-au-vent friet, videe, videe met friet, vol au vent met frieten | 450g | 820 | 30 | 48 | 66 | 5 | fe, b12 | Vol-au-vent with fries | - |
| Wienerschnitzel met frietjes | schnitzel, wienerschnitzel, schnitzel met friet, wiener schnitzel, kalfsschnitzel, gepaneerde schnitzel, schnitzel friet | 400g | 820 | 40 | 44 | 62 | 4 | fe, zn, b12 | Wiener schnitzel with fries | schnitzel and chips |

## 14. SUPPLEMENTEN

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Whey protein (1 schep) | whey, whey protein, eiwitpoeder, proteine poeder, shake poeder | 30g | 120 | 24 | 1.5 | 3 | 0 | cal | Whey protein (1 scoop) | protein powder |
| Creatine monohydraat | creatine, creatine mono, creatine monohydrate | 5g | 0 | 0 | 0 | 0 | 0 | - | Creatine monohydrate | - |
| Vit D3 supplement | vitamine d, vit d, vitamine d3, d3 | 1g | 0 | 0 | 0 | 0 | 0 | vitd | Vitamin D3 supplement | vitamin d |
| Omega-3 capsule | omega 3, visolie, fish oil, omega3 capsule | 1g | 9 | 0 | 1 | 0 | 0 | omega-3 | Omega-3 capsule | - |
| Magnesium supplement | magnesium, mag supplement, magnesium tablet | 1g | 0 | 0 | 0 | 0 | 0 | mag | Magnesium supplement | - |
| Ashwagandha capsule | ashwagandha, ashwa, adaptogen | 0.5g | 2 | 0.1 | 0 | 0.4 | 0 | - | Ashwagandha capsule | - |
| Zink supplement | zink, zinc, zink tablet | 1g | 0 | 0 | 0 | 0 | 0 | zn | Zinc supplement | - |
| Multivitamine | multi, multivit, multivitamine, centrum | 1g | 5 | 0 | 0 | 1 | 0 | vitd, fe, b12, zn | Multivitamin | multivitamins |
| BCAA | bcaa, branched amino, aminozuren, amino acids | 5g | 20 | 5 | 0 | 0 | 0 | - | BCAA | - |
| Collageen poeder | collageen, collagen, collageen poeder | 10g | 35 | 9 | 0 | 0 | 0 | - | Collagen powder | - |
| Clear whey (1 schep, 25g) | clear whey, clear whey isolate, clear protein, whey limonade, eiwit limonade, clear whey upfront | 25g | 88 | 20.5 | 0.1 | 0.8 | 0 | - | Clear whey (1 scoop, 25 g) | - |

## 15. KRUIDEN, SPECERIJEN EN CONDIMENTEN

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Appelazijn | appelazijn, appelciderazijn, apple cider vinegar, acv, ciderazijn | 15g | 3 | 0 | 0 | 0.1 | 0 | - | Apple cider vinegar | cider vinegar |
| Aromat | aromat, smaakmaker, kruidenzout, knorr aromat, maggi aroma | 3g | 6 | 0.4 | 0.1 | 0.8 | 0 | - | Aromat (seasoning) | all-purpose seasoning |
| Augurken (zuur) | augurk, augurken, zure augurken, cornichons, pickles, gherkins | 30g | 4 | 0.2 | 0.1 | 0.6 | 0.4 | - | Gherkins (pickled) | pickled cucumbers, pickle |
| Bakpoeder | bakpoeder, baking powder, rijsmiddel, bakzuurpoeder | 5g | 5 | 0 | 0 | 1.4 | 0 | cal | Baking powder | - |
| Balsamicoazijn | balsamico, balsamicoazijn, balsamico azijn, aceto balsamico, balsamic vinegar | 15g | 13 | 0.1 | 0 | 2.6 | 0 | - | Balsamic vinegar | - |
| Basilicum (gedroogd) | basilicum, gedroogde basilicum, basil, bazielkruid, basilikum | 2g | 5 | 0.3 | 0.1 | 1 | 0.7 | - | Basil (dried) | dried basil |
| Bieslook (vers) | bieslook, verse bieslook, chives, fijngeknipte bieslook | 5g | 2 | 0.2 | 0 | 0.2 | 0.1 | - | Chives (fresh) | fresh chives |
| Cayennepeper | cayennepeper, cayenne, gemalen chili, chilipoeder, chili powder, spaanse peper poeder | 3g | 9 | 0.4 | 0.5 | 1.5 | 0.9 | - | Cayenne pepper | - |
| Chilipoeder (mix) | chilipoeder, chili powder, chilimix, mexicaanse kruiden, chilikruiden, gemalen chili, chili poeder | 5g | 14 | 0.6 | 0.7 | 1.7 | 1.4 | - | Chilli powder (mix) | - |
| Citroenrasp | citroenrasp, citroenschil, citroen zeste, lemon zest, citroenrasp vers, geraspte citroenschil, zeste citroen | 10g | 6 | 0.2 | 0.1 | 1 | 1.1 | - | Lemon zest | lemon peel |
| Currypasta (rood/groen) | currypasta, curry pasta, rode currypasta, groene currypasta, thai curry paste, kruidenpasta thais | 20g | 30 | 0.8 | 1.5 | 3.5 | 0.8 | - | Curry paste (red/green) | - |
| Dijonmosterd | dijon, dijon mosterd, franse mosterd, scherpe mosterd, dijon mustard | 15g | 17 | 1 | 1 | 1 | 0.3 | - | Dijon mustard | - |
| Dille (gedroogd) | dille, gedroogde dille, dill, dilletoppen | 2g | 5 | 0.4 | 0.1 | 1.1 | 0.4 | - | Dill (dried) | dried dill |
| Five spice (vijfkruidenpoeder) | five spice, vijfkruidenpoeder, vijf kruiden poeder, chinese five spice, vijfkruiden, 5 spice, wu xiang fen, chinees kruidenmengsel | 5g | 18 | 0.6 | 0.8 | 2.2 | 1.2 | - | Five-spice powder | - |
| Garam masala | garam masala, indiase kruidenmix, masala, garam masala poeder | 5g | 18 | 0.6 | 0.8 | 2.2 | 1 | fe | Garam masala | - |
| Gele mosterd | mosterd, gele mosterd, zachte mosterd, tafelmosterd, yellow mustard, bister | 15g | 15 | 0.9 | 0.9 | 1.1 | 0.3 | - | Yellow mustard | mustard, mild mustard |
| Gemberpasta | gemberpasta, gember pasta, knoflook gember pasta, ginger paste, verse gember geraspt | 15g | 15 | 0.3 | 0.1 | 3.2 | 0.4 | - | Ginger paste | - |
| Gemberpoeder | gemberpoeder, gember poeder, gemalen gember, ginger powder, gedroogde gember | 5g | 17 | 0.4 | 0.2 | 3.6 | 0.7 | - | Ground ginger | - |
| Gist (gedroogd) | gist, gedroogde gist, bakkersgist, droge gist, yeast, instant gist | 7g | 23 | 3.2 | 0.5 | 2.3 | 1.5 | b12, fe | Yeast (dried) | dry yeast, instant yeast |
| Grove mosterd | grove mosterd, graanmosterd, oude mosterd, wholegrain mustard, zaadmosterd | 15g | 18 | 1 | 1.1 | 1.2 | 0.5 | - | Wholegrain mustard | grainy mustard |
| Harissa | harissa, harissapasta, noord-afrikaanse chilipasta, tunesische pepersaus | 15g | 25 | 0.6 | 1.8 | 1.5 | 0.8 | - | Harissa | - |
| Honingmosterd | honingmosterd, honing mosterd, honey mustard, zoete mosterd | 15g | 26 | 0.7 | 1 | 3.5 | 0.2 | - | Honey mustard | - |
| Italiaanse kruiden (mix) | italiaanse kruiden, kruidenmix, provencaalse kruiden, herbes de provence, mediterrane kruiden | 2g | 5 | 0.2 | 0.1 | 1 | 0.6 | - | Italian herbs (mix) | mixed herbs, italian seasoning |
| Kaneel (gemalen) | kaneel, gemalen kaneel, cinnamon, kaneelpoeder, canela | 5g | 13 | 0.2 | 0.1 | 4 | 2.7 | cal | Cinnamon (ground) | ground cinnamon |
| Kaneelsuiker | kaneelsuiker, kaneel suiker, cinnamon sugar, suiker met kaneel | 10g | 39 | 0 | 0 | 9.6 | 0.3 | - | Cinnamon sugar | - |
| Kappertjes | kappertjes, kapper, capers, kappers | 10g | 2 | 0.2 | 0.1 | 0.1 | 0.3 | - | Capers | - |
| Kerriepoeder | kerrie, kerriepoeder, curry, currypoeder, curry powder, kerrie poeder | 5g | 16 | 0.7 | 0.7 | 2 | 1.2 | fe | Curry powder | - |
| Kerstomaatjes pesto | kerstomaatjes pesto, rode pesto, pesto rosso, tomatenpesto, pesto kerstomaat, gedroogde tomaat pesto, pesto rood | 20g | 65 | 1 | 6 | 1.5 | 0.6 | - | Cherry tomato pesto | red pesto, tomato pesto |
| Kippenbouillon (blokje) | bouillon, bouillonblokje, kippenbouillon, kippenbouillonblokje, stock cube, maggi blokje | 4g | 10 | 0.5 | 0.5 | 1 | 0 | - | Chicken stock (cube) | chicken stock cube, bouillon cube |
| Knoflookpoeder | knoflookpoeder, knoflook poeder, lookpoeder, garlic powder, gemalen knoflook | 5g | 16 | 0.8 | 0 | 3.3 | 0.5 | - | Garlic powder | - |
| Knoflookpuree (knijptube) | knoflookpuree, knoflookpasta, garlic paste, lookpuree, knoflook tube | 10g | 15 | 0.6 | 0.1 | 3 | 0.2 | - | Garlic purée (tube) | - |
| Komijn (gemalen) | komijn, gemalen komijn, cumin, djinten, komijnpoeder | 5g | 19 | 0.9 | 1.1 | 2.1 | 0.5 | fe | Cumin (ground) | ground cumin |
| Korianderblad (vers) | koriander, verse koriander, cilantro, coriander, korianderblad, ketoembar blad | 5g | 1 | 0.1 | 0 | 0.2 | 0.1 | - | Coriander leaves (fresh) | fresh coriander |
| Kruidenbouillon (poeder) | kruidenbouillon, groentebouillon poeder, bouillonpoeder, kruidenbouillon poeder, vegetable stock powder, groentebouillon, bouillon poeder, maggi bouillonpoeder | 5g | 11 | 0.5 | 0.4 | 1.4 | 0 | - | Herb stock (powder) | bouillon powder, stock powder |
| Kurkuma | kurkuma, koenjit, turmeric, geelwortel, kurkumapoeder, kurkuma poeder | 5g | 15 | 0.4 | 0.2 | 3.2 | 1.1 | fe | Turmeric | ground turmeric |
| Laurier (blad) | laurier, laurierblad, laurierblaadje, bay leaf, bay leaves | 2g | 6 | 0.2 | 0.2 | 1.3 | 0.5 | - | Bay leaf | - |
| Limoensap | limoensap, lime juice, limoensapconcentraat, jus de lime | 15g | 4 | 0.1 | 0 | 1.3 | 0.1 | - | Lime juice | - |
| Mangochutney | chutney, mangochutney, mango chutney, fruitchutney, zoetzure saus indiaas | 20g | 40 | 0.1 | 0.1 | 9.5 | 0.4 | - | Mango chutney (spoonful) | - |
| Mierikswortel (geraspt) | mierikswortel, horseradish, mierikswortelsaus, raifort, peperwortel | 15g | 10 | 0.3 | 0.4 | 1.5 | 0.5 | - | Horseradish (grated) | horseradish sauce |
| Munt (vers) | munt, verse munt, mint, pepermunt blad, muntblaadjes | 5g | 3 | 0.2 | 0 | 0.4 | 0.4 | - | Mint (fresh) | fresh mint |
| Nootmuskaat (gemalen) | nootmuskaat, gemalen nootmuskaat, nutmeg, muskaatnoot | 2g | 11 | 0.1 | 0.7 | 1 | 0.4 | - | Nutmeg (ground) | ground nutmeg |
| Oregano (gedroogd) | oregano, gedroogde oregano, oregano blad, origano, wilde marjolein | 2g | 6 | 0.2 | 0.1 | 1.4 | 0.8 | - | Oregano (dried) | dried oregano |
| Paprikapoeder | paprikapoeder, paprika poeder, paprika gemalen, paprika powder, zoete paprika | 5g | 14 | 0.7 | 0.6 | 2 | 1.7 | - | Paprika | sweet paprika |
| Paprikapoeder gerookt | gerookte paprikapoeder, paprikapoeder gerookt, smoked paprika, pimenton, gerookte paprika, paprika gerookt, pimenton de la vera | 5g | 14 | 0.7 | 0.6 | 2 | 1.7 | - | Smoked paprika | - |
| Peterselie (vers) | peterselie, verse peterselie, parsley, platte peterselie, krulpeterselie | 5g | 2 | 0.1 | 0 | 0.3 | 0.2 | - | Parsley (fresh) | fresh parsley |
| Piccalilly | piccalilly, piccalilli, gele groentesaus, mosterdpickle | 20g | 24 | 0.3 | 0.1 | 5.2 | 0.3 | - | Piccalilli | - |
| Ras el hanout | ras el hanout, marokkaanse kruidenmix, ras-el-hanout, noord-afrikaanse kruiden | 5g | 17 | 0.6 | 0.7 | 2.3 | 1 | - | Ras el hanout | moroccan spice mix |
| Rode pepervlokken | pepervlokken, rode pepervlokken, chilivlokken, chili flakes, gedroogde peper | 2g | 6 | 0.3 | 0.3 | 1 | 0.6 | - | Chilli flakes | red pepper flakes, crushed chillies |
| Rode wijnazijn | rode wijnazijn, wijnazijn, red wine vinegar, rodewijnazijn | 15g | 3 | 0 | 0 | 0.1 | 0 | - | Red wine vinegar | wine vinegar |
| Rozemarijn (gedroogd) | rozemarijn, gedroogde rozemarijn, rosemary, rozemarijnnaalden | 2g | 7 | 0.1 | 0.3 | 1.3 | 0.8 | - | Rosemary (dried) | dried rosemary |
| Runderbouillon (blokje) | runderbouillon, runderbouillonblokje, rundbouillon, beef stock cube, bouillonblokje rund, runderbouillon blokje, maggi rundvlees blokje | 4g | 10 | 0.5 | 0.5 | 1 | 0 | - | Beef stock (cube, 4 g) | bouillon cube |
| Sambal oelek | sambal, sambal oelek, chilipasta, pepersaus indonesisch, rode sambal, sambal badjak | 10g | 7 | 0.3 | 0.2 | 1 | 0.4 | - | Sambal oelek | chilli paste |
| Tabasco | tabasco, tabascosaus, hot sauce, pepersaus, rode pepersaus | 5g | 1 | 0 | 0 | 0.1 | 0 | - | Tabasco | - |
| Tijm (gedroogd) | tijm, gedroogde tijm, thyme, tijmblaadjes | 2g | 6 | 0.2 | 0.1 | 1.2 | 0.7 | fe | Thyme (dried) | dried thyme |
| Uienpoeder | uienpoeder, uien poeder, onion powder, gemalen ui, ajuinpoeder | 5g | 17 | 0.5 | 0 | 4 | 0.7 | - | Onion powder | - |
| Vanille-extract | vanille-extract, vanille extract, vanilla extract, vanille aroma, vanille essence | 5g | 14 | 0 | 0 | 0.6 | 0 | - | Vanilla extract | vanilla essence |
| Vanillesuiker | vanillesuiker, vanille suiker, vanilla sugar, vanillesuiker zakje, gevanilleerde suiker, vanilline suiker | 8g | 31 | 0 | 0 | 7.8 | 0 | - | Vanilla sugar | - |
| Verse basilicum | verse basilicum, basilicum vers, verse basil, basilicumblad, bazielkruid vers, basilicumblaadjes, fresh basil | 5g | 1 | 0.2 | 0 | 0.1 | 0.1 | - | Fresh basil | basil leaves |
| Verse gemberwortel | gember, verse gember, gemberwortel, ginger, gemberroot | 15g | 12 | 0.3 | 0.1 | 2.7 | 0.3 | - | Fresh ginger root | - |
| Verse rode peper (chili) | rode peper, chili, chilipeper, spaanse peper, hot pepper, verse peper, pepertje | 15g | 6 | 0.3 | 0.1 | 1.1 | 0.2 | - | Fresh red chilli | red chili pepper, chilli pepper |
| Wasabi | wasabi, wasabipasta, japanse mierikswortel, groene mosterd | 10g | 11 | 0.5 | 0.2 | 2 | 0.8 | - | Wasabi | - |
| Witte azijn | witte azijn, natuurazijn, white vinegar, azijn, kruidenazijn | 15g | 3 | 0 | 0 | 0 | 0 | - | White vinegar | vinegar |
| Worcestersaus | worcestersaus, worcester, worcestershire, worcestershire sauce | 10g | 8 | 0 | 0 | 1.9 | 0 | - | Worcester sauce | - |
| Zilveruitjes | zilveruitjes, zilverui, pareluitjes, zoetzure uitjes, pickled onions | 30g | 12 | 0.3 | 0 | 2.5 | 0.3 | - | Silverskin onions (pickled) | cocktail onions |
| Zout | zout, keukenzout, tafelzout, zeezout, salt, fijn zout | 5g | 0 | 0 | 0 | 0 | 0 | - | Salt | table salt, sea salt |
| Zwarte peper (gemalen) | peper, zwarte peper, gemalen peper, black pepper, peperkorrels | 5g | 13 | 0.5 | 0.2 | 3.2 | 1.3 | - | Black pepper (ground) | pepper, ground pepper |

## 16. PLANTAARDIG EN VLEESVERVANGERS

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Amandelyoghurt | amandelyoghurt, amandel yoghurt, almond yoghurt, plantaardige amandelyoghurt, vegan amandelyoghurt | 150g | 80 | 2 | 5 | 6 | 1 | cal, vitd, b12 | Almond yoghurt | almond yogurt, dairy-free yogurt |
| Erwteneiwit burger | erwteneiwit burger, pea protein burger, vega erwtenburger, plantaardige erwtenburger, erwtenburger | 100g | 230 | 18 | 15 | 5 | 3 | fe, b12, zn | Pea protein burger | - |
| Falafelmix (droog) | falafelmix, falafel mix, falafel poeder, droge falafel, falafel deeg | 40g | 150 | 7 | 3 | 22 | 6 | fe, mag | Falafel mix (dry) | - |
| Gerookte tofu | gerookte tofu, smoked tofu, tofu gerookt, gerookte tahoe, gerookte tofoe | 100g | 145 | 16 | 8 | 2 | 2 | cal, fe, mag | Smoked tofu | - |
| Jackfruit (uit blik) | jackfruit, jack fruit, nangka, pulled jackfruit, jackfruit blik, vega pulled | 100g | 68 | 1 | 0 | 15 | 4 | kal | Jackfruit (tinned) | canned jackfruit |
| Kokosdrink ongezoet | kokosdrink, kokos drink, coconut drink, kokosmelk drink, plantaardige kokosmelk, alpro kokos | 250ml | 50 | 0 | 4 | 3 | 0 | cal, vitd, b12 | Coconut drink, unsweetened | coconut milk drink |
| Kokosyoghurt | kokosyoghurt, kokos yoghurt, coconut yoghurt, plantaardige kokosyoghurt, vegan kokosyoghurt | 150g | 150 | 1 | 13 | 7 | 1 | cal, vitd, b12 | Coconut yoghurt | coconut yogurt |
| Lupineburger | lupineburger, lupine burger, lupinen burger, vega lupineburger | 100g | 195 | 15 | 11 | 8 | 5 | fe, mag | Lupin burger | - |
| Quorn filet | quorn filet, quorn fillet, quorn schnitzel, mycoproteine filet | 100g | 120 | 14 | 4 | 6 | 5 | zn | Quorn fillet | - |
| Quorn naturel (stukjes) | quorn, quorn stukjes, mycoprotein, quorn naturel, quorn blokjes, mycoproteine | 100g | 105 | 15 | 2 | 5 | 6 | zn | Quorn pieces, plain | - |
| Rijstdrink ongezoet | rijstdrink, rijst drink, rice drink, rijstmelk, plantaardige rijstmelk, vegan rijstmelk | 250ml | 120 | 0 | 3 | 23 | 0 | cal, vitd | Rice drink, unsweetened | rice milk |
| Seitan | seitan, tarwegluten, wheat gluten, tarwevlees, seitan naturel, seitan blok | 100g | 155 | 25 | 2 | 10 | 1 | fe | Seitan | - |
| Sojabrokken (droog) | sojabrokken, soja brokken, textured soja, tvp, gedroogde soja, sojavlees, soja chunks | 30g | 100 | 15 | 1 | 9 | 5 | fe, mag | Soya chunks (dry) | textured vegetable protein, soy chunks, soya mince |
| Sojadrink chocolade | chocolade sojadrink, soja choco, chocoladesojamelk, vegan chocomelk soja, alpro choco | 250ml | 160 | 8 | 5 | 21 | 1 | cal, vitd, b12 | Chocolate soya drink | chocolate soy milk, chocolate soya milk |
| Sojadrink gezoet | sojadrink gezoet, soja drink gezoet, sojamelk gezoet, soya melk gezoet, alpro soja original, sojadrink original, gezoete sojamelk, sojamelk | 250ml | 108 | 8 | 4.5 | 6.5 | 1 | cal, vitd, b12 | Soya drink, sweetened | soy milk, soya milk, sweetened soy milk |
| Sojadrink ongezoet | sojadrink, soja drink, sojamelk, soya melk, plantaardige sojamelk, alpro soja, sojamelk ongezoet | 250ml | 82 | 8 | 4 | 3 | 1 | cal, vitd, b12 | Soya drink, unsweetened | soy milk, soya milk, unsweetened soy milk |
| Sojayoghurt natuur | sojayoghurt, soja yoghurt, plantaardige yoghurt, vegan yoghurt, sojadessert, alpro yoghurt | 150g | 72 | 6 | 3 | 4 | 1 | cal, vitd, b12 | Soya yoghurt, plain | soy yogurt, plant-based yogurt, dairy-free yoghurt |
| Tempeh | tempeh, tempe, gefermenteerde soja, sojatempeh, tempeh blok | 100g | 195 | 19 | 11 | 7 | 5 | mag, fe, cal | Tempeh | - |
| Tofu blokjes gemarineerd | gemarineerde tofu, tofu gemarineerd, marinated tofu, tofu blokjes, gekruide tofu | 100g | 140 | 14 | 8 | 4 | 2 | cal, fe, mag | Marinated tofu cubes | - |
| Tofu natuur | tofu, natuurtofu, sojakaas, tahoe, witte tofu, tofu naturel, tofoe | 100g | 120 | 13 | 7 | 1 | 1 | cal, mag, fe | Tofu, plain | bean curd |
| Vegan boter (margarine) | vegan boter, plantaardige boter, vega boter, vegan margarine, plantaardige margarine | 10g | 72 | 0 | 8 | 0 | 0 | vitd | Vegan butter (margarine) | plant-based butter |
| Vegan eiwitpoeder (plantaardig) | plantaardig eiwitpoeder, vegan proteine, plant protein, erwteneiwit poeder, vegan eiwitshake, plantaardige proteine | 30g | 115 | 22 | 2 | 3 | 2 | fe, b12, zn | Vegan protein powder (plant-based) | pea protein powder, vegan protein shake |
| Vegan geraspte kaas | vegan geraspte kaas, plantaardige geraspte kaas, vega rasp, vegan grated, violife geraspt, vegan kaasvervanger geraspt | 30g | 85 | 0 | 7 | 5 | 0 | - | Vegan grated cheese | plant-based grated cheese |
| Vegan ijs (plantaardig) | vegan ijs, plantaardig ijs, vega ijs, dairy free ijs, kokosijs, sojaijs | 60g | 120 | 1 | 6 | 15 | 1 | - | Vegan ice cream (plant-based) | dairy-free ice cream |
| Vegan kaas (plak) | vegan kaas, plantaardige kaas, vega kaas, kaasvervanger, vegan cheese, violife, plantaardige plak | 20g | 55 | 0 | 5 | 3 | 0 | - | Vegan cheese (slice) | plant-based cheese |
| Vegan mayonaise | vegan mayo, plantaardige mayonaise, vega mayo, eivrije mayonaise, vegan mayonaise | 15g | 105 | 0 | 12 | 0 | 0 | - | Vegan mayonnaise | egg-free mayonnaise |
| Vegan room (kookroom) | vegan room, plantaardige room, soja kookroom, haverroom, vega room, plantaardige kookroom, alpro room | 30ml | 52 | 1 | 5 | 1 | 0 | - | Vegan cream (cooking cream) | plant-based cream, oat cream, soya cream |
| Vegan roomkaas naturel | vegan roomkaas, plantaardige roomkaas, vega roomkaas, vegan cream cheese, plantaardige roomkaas naturel | 20g | 50 | 0 | 5 | 1 | 0 | - | Vegan cream cheese, plain | plant-based cream cheese |
| Vegan slagroom (spuitbus) | vegan slagroom, plantaardige slagroom, vega slagroom, vegan whipped cream, soja slagroom | 15g | 38 | 0 | 3 | 2 | 0 | - | Vegan whipped cream (spray can) | plant-based whipped cream |
| Vegan smeerkaas | vegan smeerkaas, plantaardige smeerkaas, vega smeerkaas, vegan cream cheese, plantaardige smeerkaas naturel | 20g | 55 | 0 | 5 | 2 | 0 | - | Vegan cheese spread | plant-based cheese spread |
| Vegetarisch gehakt | vega gehakt, vegetarisch gehakt, plantaardig gehakt, veggie gehakt, vegan gehakt, gehaktvervanger, beyond mince | 100g | 175 | 17 | 9 | 5 | 4 | fe, b12, zn | Vegetarian mince | veggie mince, plant-based mince, meat-free mince |
| Vegetarisch hotdogworstje | vega hotdog, veggie hotdog, plantaardige hotdog, vegan worstje, vega knakworst, vleesvrije hotdog | 50g | 110 | 8 | 8 | 2 | 1 | b12, fe | Vegetarian hot dog sausage | veggie hot dog |
| Vegetarisch spek | vega spek, veggie bacon, plantaardig spek, vegan bacon, facon, vega bacon | 30g | 80 | 6 | 5 | 2 | 1 | b12 | Vegetarian bacon | plant-based bacon |
| Vegetarische balletjes | vega balletjes, veggie balletjes, plantaardige balletjes, vegan balletjes, vleesvrije balletjes, no meatballs | 100g | 200 | 16 | 12 | 7 | 4 | fe, b12 | Vegetarian mini meatballs | veggie balls, meat-free meatballs |
| Vegetarische balletjes in tomatensaus | vega balletjes tomatensaus, veggie balletjes saus, plantaardige balletjes tomaat, vegan balletjes saus | 200g | 190 | 14 | 9 | 14 | 4 | fe, b12 | Vegetarian mini meatballs in tomato sauce | veggie balls in tomato sauce |
| Vegetarische bitterballen | vega bitterballen, veggie bitterballen, plantaardige bitterballen, vegan bitterballen, vleesvrije bitterballen | 100g | 230 | 9 | 13 | 20 | 3 | fe | Vegetarian bitterballen | - |
| Vegetarische burger | vega burger, veggie burger, plantaardige burger, vegan burger, groenteburger, beyond burger, plantburger | 100g | 220 | 17 | 14 | 6 | 3 | fe, b12, zn | Vegetarian burger | plant-based burger, meat-free burger |
| Vegetarische cordon bleu | vega cordon bleu, veggie cordon bleu, plantaardige cordon bleu, vegan cordon bleu, vleesvrije cordon bleu | 100g | 250 | 13 | 15 | 15 | 2 | fe, b12 | Vegetarian cordon bleu | - |
| Vegetarische filet (naturel) | vega filet, veggie filet, plantaardige filet, vegan filet, vleesvervanger filet | 100g | 175 | 16 | 10 | 5 | 3 | fe, b12 | Vegetarian fillet (plain) | meat-free fillet |
| Vegetarische filet kruiden | vega filet kruiden, veggie filet kruiden, plantaardige filet kruiden, gekruide vega filet, vegan filet kruiden, vega kruidenfilet, vleesvervanger filet kruiden | 100g | 185 | 16 | 11 | 6 | 3 | fe, b12 | Vegetarian fillet with herbs | - |
| Vegetarische gehaktbal | vega gehaktbal, veggie gehaktbal, plantaardige gehaktbal, vegan gehaktbal, vleesvrije gehaktbal, no meatball | 100g | 210 | 15 | 13 | 8 | 4 | fe, b12 | Vegetarian meatball | veggie meatball |
| Vegetarische groenteschijf | groenteschijf, vega groenteschijf, veggie groenteschijf, plantaardige groenteschijf, groentenburger schijf | 100g | 210 | 6 | 12 | 18 | 4 | fe | Vegetarian vegetable patty | vegetable burger, veg patty |
| Vegetarische kaasplak (geel) | vega kaasplak, plantaardige kaasplak, vegan kaasplak, vega cheddar plak, plantaardige cheddar | 20g | 58 | 0 | 5 | 3 | 0 | - | Plant-based cheese slice (yellow) | vegan cheese slice |
| Vegetarische kipfilet (vleeswaren, schijf) | vega kipfilet beleg, veggie kipfilet, plantaardige kipfilet beleg, vegan kip beleg, vleesvrije kipfilet, vega kipfilet schijf | 15g | 24 | 3 | 1 | 1 | 0 | b12 | Vegetarian chicken breast (deli-style, slice) | meat-free chicken slices |
| Vegetarische kipstukjes | vega kipstukjes, veggie kip, plantaardige kipstukjes, vegan kip, kipvervanger, no chicken, vega kipblokjes | 100g | 190 | 17 | 9 | 9 | 3 | fe, b12 | Vegetarian chicken pieces | meat-free chicken, plant-based chicken |
| Vegetarische nuggets | vega nuggets, veggie nuggets, plantaardige nuggets, vegan nuggets, vleesvrije nuggets, no chicken nuggets, vega kipnuggets | 100g | 230 | 13 | 13 | 15 | 3 | fe, b12 | Vegetarian nuggets | - |
| Vegetarische salami (vleeswaren, schijf) | vega salami, veggie salami, plantaardige salami, vegan salami, vleesvrije salami, vega salami schijf | 15g | 38 | 2 | 3 | 1 | 0 | b12 | Vegetarian salami (deli-style, slice) | - |
| Vegetarische schnitzel | vega schnitzel, veggie schnitzel, plantaardige schnitzel, vegan schnitzel, groenteschnitzel | 100g | 240 | 13 | 14 | 15 | 3 | fe, b12 | Vegetarian schnitzel | - |
| Vegetarische shoarma/gyros | vega shoarma, veggie shoarma, plantaardige shoarma, vegan gyros, vega gyros, vleesvrije shoarma | 100g | 175 | 16 | 9 | 6 | 4 | fe, b12 | Vegetarian shawarma/gyros | - |
| Vegetarische worst | vega worst, veggie worst, plantaardige worst, vegan worst, vleesvrije worst, vegetarische braadworst | 100g | 215 | 16 | 15 | 4 | 3 | fe, b12 | Vegetarian sausage | veggie sausage, meat-free sausage |

## 17. SOEPEN EN BOUILLON

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Aardappel-preisoep | aardappelpreisoep, prei aardappel soep, preisoep, leek potato soup, aardappel preisoep, soep prei | 250ml | 110 | 3 | 5 | 13 | 2 | kal | Leek and potato soup | potato leek soup |
| Aspergesoep | aspergesoep, asperge soep, asperges soep, asparagus soup, soep asperge, witte aspergesoep | 250ml | 110 | 3 | 6 | 11 | 1.5 | - | Asparagus soup | - |
| Aziatische noedelsoep (cup) | noedelsoep cup, instant noedelsoep, cup noodles, kip noedelsoep cup, aziatische instant soep, nissin cup noodles, noodle cup, instant noedels kip, bekersoep noedels | 300ml | 300 | 7 | 13 | 38 | 2 | - | Asian noodle soup (cup) | instant noodle soup, pot noodle |
| Bietensoep (borsjt) | bietensoep, borsjt, borscht, rode bietensoep, beet soup, soep biet, russische bietensoep | 250ml | 85 | 2.5 | 3 | 12 | 2.5 | kal, fe | Beetroot soup (borscht) | - |
| Bisque (kreeftensoep) | bisque, kreeftensoep, lobster bisque, garnalensoep, schaaldierensoep, kreeft soep, romige visroomsoep | 250ml | 180 | 7 | 12 | 11 | 0.5 | - | Bisque (lobster soup) | - |
| Bloemkoolsoep | bloemkoolsoep, bloemkool soep, cauliflower soup, soep bloemkool, romige bloemkoolsoep | 250ml | 95 | 3.5 | 5 | 9 | 2 | kal | Cauliflower soup | - |
| Bonensoep | bonensoep, bonen soep, bean soup, witte bonensoep, soep bonen, bruine bonensoep | 300ml | 190 | 11 | 5 | 26 | 9 | fe, kal, mag | Bean soup | - |
| Bouillon groente | groentebouillon, bouillon groente, groenten bouillon, vegetable stock, groentefond, bouillon van groenten | 250ml | 12 | 0.5 | 0.3 | 2 | 0 | - | Vegetable stock | vegetable broth |
| Bouillon kip | kippenbouillon, bouillon kip, kip bouillon, chicken stock, kippenfond, kip broth, bouillon van kip | 250ml | 15 | 1.5 | 0.5 | 1 | 0 | - | Chicken stock | chicken broth |
| Bouillon rund (blokje) | runderbouillonblokje, rundbouillon blokje, rundvlees bouillonblokje, beef stock cube, maggi rundbouillon, knorr runderbouillon blokje, vleesbouillonblokje, bouillonblokje rund | 10g | 21 | 1 | 1 | 2.5 | 0 | - | Beef stock (cube, 10 g) | bouillon cube |
| Bouillonblokje | bouillonblokje, bouillon blokje, maggi blokje, stock cube, bouillontablet, kruidenbouillon blokje, knorr bouillonblokje | 10g | 20 | 1 | 1 | 2 | 0 | - | Stock cube | bouillon cube |
| Broccolisoep | broccolisoep, broccoli soep, broccoli soup, soep broccoli, romige broccolisoep | 250ml | 95 | 4 | 5 | 9 | 2.5 | kal, cal | Broccoli soup | - |
| Bruine bonensoep | bruine bonensoep, bruine bonen soep, unox bruine bonensoep, soep bruine bonen, bruinebonensoep, brown bean soup, hollandse bruine bonensoep | 300ml | 210 | 12 | 6 | 27 | 9 | fe, kal, mag | Brown bean soup | - |
| Champignonsoep | champignonsoep, champignon soep, paddenstoelensoep, mushroom soup, soep champignon, romige champignonsoep | 250ml | 105 | 3 | 6 | 10 | 1.5 | - | Mushroom soup | cream of mushroom soup |
| Courgettesoep | courgettesoep, courgette soep, zucchini soup, soep courgette, romige courgettesoep | 250ml | 80 | 2.5 | 5 | 7 | 1.5 | kal | Courgette soup | - |
| Erwtensoep (blik) | erwtensoep blik, snert blik, erwtensoep uit blik, unox erwtensoep, blik erwtensoep, unox snert blik, ingeblikte erwtensoep, pea soup can, snert uit blik | 300ml | 225 | 14 | 9 | 22 | 7 | kal, fe | Pea soup (tinned) | split pea soup, canned pea soup |
| Gazpacho | gazpacho, koude tomatensoep, gaspacho, spaanse soep, koude soep, gazpacho andaluz | 250ml | 80 | 2 | 4 | 9 | 2 | kal | Gazpacho | cold tomato soup |
| Gemberbouillon | gemberbouillon, gember bouillon, ginger broth, gembersoep, heldere gemberbouillon, gember thee soep | 250ml | 20 | 1 | 0.5 | 3 | 0.5 | - | Ginger broth | - |
| Goulashsoep (blik) | goulashsoep blik, goulashsoep uit blik, blik goulashsoep, unox goulashsoep, hongaarse goulashsoep blik, goulash soup can, ingeblikte goulashsoep, gulyassoep blik | 300ml | 200 | 13 | 9 | 16 | 2 | fe, kal, b12 | Goulash soup (tinned) | canned goulash soup |
| Groentesoep | groentesoep, groente soep, groentensoep, vegetable soup, soep groenten, verse groentesoep | 250ml | 55 | 2 | 1.5 | 8 | 2 | kal | Vegetable soup | - |
| Kalfsfond | kalfsfond, kalfs fond, veal stock, kalfsbouillon geconcentreerd, fond de veau, kalfsjus fond, kalfsvlees fond, demi-glace kalf | 100ml | 30 | 4 | 0.5 | 2.5 | 0 | - | Veal stock (fond) | - |
| Kerriesoep | kerriesoep, kerrie soep, curry soup, currysoep, soep kerrie, indiase soep | 250ml | 130 | 3 | 8 | 12 | 1.5 | - | Curry soup | - |
| Kikkererwtensoep | kikkererwtensoep, kikkererwten soep, chickpea soup, soep kikkererwten, oosterse kikkererwtensoep, harira | 300ml | 185 | 9 | 5 | 26 | 7 | fe, kal, mag | Chickpea soup | - |
| Kippensoep (zak) | kippensoep zak, kippensoep mix, honig kippensoep, knorr kippensoep, kippensoep uit zakje, droge kippensoep, instant kippensoep, kippensoep poeder, chicken soup mix | 250ml | 55 | 2 | 2.5 | 6 | 0.5 | - | Chicken soup (packet) | instant chicken soup, packet soup |
| Knolselderijsoep | knolselderijsoep, knolselder soep, celeriac soup, soep knolselder, romige knolselderijsoep | 250ml | 105 | 3 | 6 | 10 | 2.5 | kal | Celeriac soup | - |
| Linzensoep | linzensoep, linzen soep, lentil soup, soep linzen, rode linzensoep, linzensoepje | 300ml | 180 | 11 | 4 | 25 | 8 | fe, kal, mag | Lentil soup | - |
| Maissoep | maissoep, mais soep, corn soup, soep mais, zoete maissoep, maiscremesoep | 250ml | 130 | 3 | 5 | 18 | 2 | - | Sweetcorn soup | - |
| Minestrone | minestrone, minestronesoep, italiaanse groentesoep, minestrone soup, italiaanse soep | 250ml | 90 | 4 | 2 | 14 | 3 | kal | Minestrone | - |
| Misosoep | misosoep, miso soep, miso soup, japanse soep, miso, soep miso | 250ml | 40 | 3 | 1.5 | 3.5 | 1 | - | Miso soup | - |
| Mosterdsoep | mosterdsoep, mosterd soep, mustard soup, soep mosterd, groninger mosterdsoep | 250ml | 160 | 4 | 12 | 9 | 1 | - | Mustard soup | - |
| Paprikasoep | paprikasoep, paprika soep, pepper soup, soep paprika, rode paprikasoep, romige paprikasoep | 250ml | 100 | 2.5 | 6 | 10 | 2 | kal | Red pepper soup | bell pepper soup |
| Pho bouillon | pho, pho bouillon, vietnamese soep, pho broth, vietnamese bouillon, pho ga, rundernoedelsoep bouillon | 300ml | 90 | 7 | 2 | 11 | 0.5 | - | Pho broth | - |
| Pompoensoep | pompoensoep, pompoen soep, pumpkin soup, soep pompoen, pompoencremesoep, pompoenroomsoep | 250ml | 105 | 2 | 6 | 11 | 2.5 | kal | Pumpkin soup | squash soup |
| Ramenbouillon | ramenbouillon, ramen bouillon, ramen broth, japanse bouillon, ramensoep basis, tonkotsu bouillon | 250ml | 50 | 3 | 2.5 | 4 | 0 | - | Ramen broth | - |
| Ribollita (toscaanse soep) | ribollita, toscaanse soep, toscaanse groentesoep, bonen kool soep, italiaanse boerensoep | 300ml | 175 | 7 | 6 | 22 | 6 | fe, kal | Ribollita (Tuscan soup) | tuscan bean soup |
| Runderfond | runderfond, runder fond, rund fond, beef stock, rundvleesfond, fond de boeuf, rundsfond, vleesfond geconcentreerd | 100ml | 28 | 4 | 0.5 | 2 | 0 | - | Beef stock (fond) | beef broth |
| Selderijsoep | selderijsoep, selder soep, knolselderijsoep, celery soup, soep selder, romige selderijsoep | 250ml | 90 | 2.5 | 5 | 8 | 2 | kal | Celery soup | - |
| Spinaziesoep | spinaziesoep, spinazie soep, spinach soup, soep spinazie, romige spinaziesoep | 250ml | 95 | 4 | 6 | 7 | 2 | fe, kal, cal | Spinach soup | - |
| Tom kha (kokossoep) | tom kha, kokossoep, tom kha kai, thaise kokossoep, coconut soup, kokos kip soep, tomkha | 250ml | 175 | 5 | 13 | 9 | 1 | - | Tom kha (coconut soup) | - |
| Tomatencremesoep | tomatencremesoep, tomaten creme soep, romige tomatensoep, creme van tomaten, tomatensoep met room, tomatenroomsoep | 250ml | 120 | 2.5 | 8 | 10 | 1.5 | - | Cream of tomato soup | creamy tomato soup |
| Tomatensoep (blik) | tomatensoep blik, tomatensoep uit blik, blik tomatensoep, heinz tomatensoep, unox tomatensoep blik, ingeblikte tomatensoep, tomatensoep conserve, tomato soup can | 300ml | 105 | 2.5 | 4 | 14 | 1.5 | - | Tomato soup (tinned) | canned tomato soup |
| Tortillasoep | tortillasoep, tortilla soep, mexicaanse soep, tortilla soup, pittige tomatensoep, mexicaanse tomatensoep | 300ml | 160 | 7 | 6 | 19 | 3 | kal | Tortilla soup | - |
| Uiensoep | uiensoep, uien soep, franse uiensoep, onion soup, soupe a l oignon, uensoep | 250ml | 85 | 3 | 3.5 | 11 | 1.5 | - | Onion soup | french onion soup |
| Visfond | visfond, vis fond, fish stock, visbouillon geconcentreerd, fumet, fond de poisson, visbouillon fond, fishfond | 100ml | 18 | 2.5 | 0.3 | 1.5 | 0 | - | Fish stock (fond) | - |
| Vissoep | vissoep, vis soep, fish soup, soep vis, bouillabaisse, visroomsoep, romige vissoep | 250ml | 140 | 9 | 7 | 10 | 1 | omega-3 | Fish soup | fish chowder |
| Wortel-gembersoep | wortelgembersoep, wortel gember soep, carrot ginger soup, gember wortel soep, soep wortel gember | 250ml | 95 | 2 | 5 | 11 | 2.5 | kal | Carrot and ginger soup | - |
| Wortelsoep | wortelsoep, wortel soep, worteltjessoep, carrot soup, soep wortel, wortelcremesoep | 250ml | 90 | 1.5 | 5 | 10 | 2.5 | kal | Carrot soup | - |

## 18. ZOET BELEG, JAM EN ONTBIJTGRANEN

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Aardbeienjam (minder suiker) | aardbeienjam minder suiker, aardbeien confituur light, light aardbeienjam, aardbeienjam 30% minder suiker, confituur aardbei minder suiker, aardbeijam halva, strawberry jam light | 15g | 22 | 0.1 | 0 | 5.2 | 0.3 | - | Strawberry jam (reduced sugar) | low-sugar strawberry jam, strawberry jelly |
| Abrikozenjam | abrikozenjam, abrikoos confituur, confituur abrikoos, jam abrikoos, apricot jam, abrikozenconfituur | 15g | 38 | 0.1 | 0 | 9.4 | 0.2 | - | Apricot jam | apricot jelly |
| All-Bran vezelvlokken | all-bran, allbran, zemelen vlokken, vezelvlokken, bran flakes, tarwezemelen ontbijt | 40g | 134 | 5.5 | 1.4 | 18 | 11 | fe, mag | All-Bran fibre flakes | fiber flakes |
| Bosvruchtenjam | bosvruchtenjam, bosvruchten confituur, confituur bosvruchten, jam bosvruchten, vier vruchten jam, forest fruit jam, 4 vruchten confituur | 15g | 37 | 0.1 | 0 | 9.1 | 0.3 | - | Forest fruit jam | mixed berry jam |
| Brinta | brinta, tarwegries pap, tarwepap, gemalen tarwe, brinta pap | 30g | 105 | 3.6 | 0.6 | 20.4 | 2.9 | fe, mag | Brinta (wholewheat porridge) | wheat porridge |
| Cheerios | cheerios, nestle cheerios, honing cheerios, multigrain cheerios, haver ringetjes | 30g | 113 | 2.5 | 1.1 | 22.4 | 2.1 | fe, mag | Cheerios | - |
| Chocoladevlokken melk | chocoladevlokken, chocoladevlokken melk, vlokken, melkvlokken, de ruijter vlokken, chocolate flakes | 15g | 78 | 1 | 4.2 | 8.7 | 0.9 | - | Milk chocolate flakes (vlokken) | chocolate flakes for bread |
| Chocoladevlokken puur | chocoladevlokken puur, pure vlokken, puur chocoladevlokken, dark chocolate flakes, pure chocolade vlokken | 15g | 77 | 1.1 | 4.4 | 8 | 1.2 | - | Dark chocolate flakes (vlokken) | - |
| Chocopasta hazelnoot (Nutella) | nutella, chocopasta nutella, hazelnoot chocopasta, hazelnootpasta nutella, chocoladepasta hazelnoot, chocolade hazelnoot smeer, hazelnut spread, nuttela | 15g | 80 | 0.9 | 4.6 | 8.6 | 0.1 | - | Chocolate hazelnut spread (Nutella) | chocolate spread |
| Chocopasta melk | chocopasta, chocoladepasta, chocolade smeerpasta, choco huismerk, chocolade spread, chocospread | 15g | 83 | 0.9 | 4.6 | 9 | 0.5 | - | Milk chocolate spread (choco) | chocolate spread |
| Coco Pops | coco pops, cocopops, choco pops, kellogg coco pops, chocolade rijst pops, coco loops | 30g | 115 | 1.3 | 0.7 | 25.2 | 1.1 | fe, vitd, b12 | Coco Pops | chocolate rice cereal |
| Cruesli | cruesli, quaker cruesli, krokante muesli, cruesli noten, cruesli aardbei, krokante granen | 45g | 204 | 4 | 7.6 | 28.4 | 3.5 | mag, fe | Cruesli (crunchy muesli) | crunchy cereal |
| Cruesli chocolade | cruesli chocolade, chocolade cruesli, quaker cruesli chocolade, choco cruesli, chocolate crunchy muesli | 45g | 205 | 4 | 7.8 | 28.5 | 3.6 | mag, fe | Cruesli chocolate (crunchy muesli) | - |
| Frambozenjam | frambozenjam, framboos confituur, confituur framboos, jam framboos, raspberry jam, frambozenconfituur | 15g | 37 | 0.1 | 0 | 9 | 0.4 | - | Raspberry jam | raspberry jelly |
| Frosties (cornflakes) | frosties, kellogg frosties, gesuikerde cornflakes, frosted flakes, suiker cornflakes, tijger cornflakes | 30g | 113 | 1.4 | 0.2 | 26.1 | 0.6 | fe, vitd, b12 | Frosties (frosted cornflakes) | sugar-coated cornflakes |
| Fruitmuesli | fruitmuesli, fruit muesli, muesli met fruit, vruchtenmuesli, muesli vruchten | 45g | 167 | 4.3 | 2.5 | 29.7 | 4 | mag, fe | Fruit muesli | muesli with fruit |
| Gestampte muisjes | gestampte muisjes, gestampte muizen, anijs gestampt, muisjes gestampt, gestampte muisjes roze | 15g | 58 | 0.4 | 0.6 | 12.6 | 0.3 | - | Gestampte muisjes (crushed aniseed sprinkles) | aniseed sugar powder |
| Granola met noten en honing | granola noten honing, honey nut granola, knapperige granola, gebakken muesli noten, granola honing | 45g | 205 | 4.5 | 8 | 27.5 | 4 | mag, fe | Granola with nuts and honey | - |
| Hagelslag melk | hagelslag melk, melkhagelslag, chocolade hagelslag, hagelslag, de ruijter hagelslag, milk chocolate sprinkles | 15g | 73 | 0.9 | 3.2 | 10 | 0.7 | - | Milk chocolate sprinkles (hagelslag) | chocolate sprinkles |
| Hagelslag puur | hagelslag puur, pure hagelslag, puur chocolade hagelslag, dark chocolate sprinkles, hagelslag extra puur | 15g | 72 | 0.9 | 3.4 | 9.3 | 1.1 | - | Dark chocolate sprinkles (hagelslag) | chocolate sprinkles |
| Havermoutpap (klaar, met water) | havermoutpap, oatmeal, porridge, havermout pap, warme havermout, oats pap | 250g | 143 | 5.3 | 2.8 | 22.5 | 2.5 | mag, fe | Porridge (ready, made with water) | cooked oats, oats with water |
| Hazelnootpasta puur (Duo Penotti) | hazelnootpasta, duo penotti, penotti, hazelnoot chocopasta, hazelnut spread, notenpasta zoet, nutella | 15g | 84 | 1 | 4.7 | 9 | 0.6 | - | Hazelnut chocolate spread (Duo Penotti) | chocolate spread |
| Instant havermout zakje (vanille/fruit) | instant havermout, quaker oat so simple, havermout zakje, instant oats, oat so simple, instant porridge | 40g | 156 | 3.6 | 2.8 | 28 | 3.2 | mag, fe | Instant oats sachet (vanilla/fruit) | instant oatmeal, porridge sachet |
| Jam (minder suiker) | jam minder suiker, light jam, jam 30% minder suiker, confituur light, minder suiker confituur, halvajam, jam halva | 15g | 22 | 0.1 | 0 | 5.2 | 0.3 | - | Jam (reduced sugar) | low-sugar jam, jelly |
| Kersenjam | kersenjam, kers confituur, confituur kers, jam kers, cherry jam, kriekenconfituur | 15g | 38 | 0.1 | 0 | 9.3 | 0.2 | - | Cherry jam | - |
| Kokosbrood (plak) | kokosbrood, kokos broodbeleg, kokosplak, coconut spread plak, kokos beleg | 15g | 64 | 0.5 | 3.6 | 6.8 | 0.8 | - | Kokosbrood (sweet coconut bread topping, slice) | coconut slice |
| Krokante muesli (granola) | krokante muesli, crunchy muesli, knapperige muesli, knuspermusli, krokante granola, gebakken muesli | 45g | 196 | 4.1 | 6.8 | 28.6 | 4 | mag, fe | Crunchy muesli (granola) | - |
| Lemon curd | lemon curd, citroenpasta, citroen curd, citroensmeersel, lemoncurd | 15g | 44 | 0.2 | 1.2 | 8 | 0 | - | Lemon curd | - |
| Luikse siroop | luikse siroop, siroop van luik, sirop de liege, perensiroop, peren appel stroop, luikse stroop | 15g | 40 | 0.4 | 0 | 9.2 | 0.5 | fe | Sirop de Liège (pear and apple spread) | liege syrup, pear syrup, apple and pear spread |
| Muesli naturel | muesli, muesli naturel, natuurmuesli, basis muesli, ongezoete muesli, muesli zonder suiker, plain muesli, muesli noten rozijnen | 45g | 165 | 4.5 | 3.2 | 27 | 4 | mag, fe | Muesli, plain | unsweetened muesli, no added sugar muesli |
| Muisjes (roze/wit) | muisjes, roze muisjes, witte muisjes, muisjes roze, anijs muisjes, de ruijter muisjes | 15g | 59 | 0.3 | 0.7 | 12.8 | 0.3 | - | Muisjes (aniseed sprinkles, pink/white) | aniseed sprinkles |
| Notenpasta hazelnoot (100%) | notenpasta hazelnoot, hazelnootpasta 100, hazelnootpasta naturel, pure hazelnootpasta, hazelnut butter, hazelnootboter, ongezoete hazelnootpasta | 15g | 94 | 2.2 | 9.2 | 1 | 1.2 | mag | Hazelnut butter (100%) | pure hazelnut butter |
| Notenpasta naturel (amandel/cashew) | amandelpasta, amandelboter, cashewpasta, notenpasta naturel, almond butter, nut butter ongezoet | 15g | 94 | 3.2 | 8 | 1.5 | 1.5 | mag, cal | Nut butter, plain (almond/cashew) | cashew butter |
| Pindakaas met stukjes noot (crunchy) | pindakaas stukjes, crunchy pindakaas, pindakaas crunchy, peanut butter crunchy, pindakaas met noot, calve pindakaas | 15g | 92 | 3.7 | 7.5 | 2 | 0.9 | mag | Peanut butter with nut pieces (crunchy) | - |
| Proteine granola | proteine granola, protein granola, eiwit granola, high protein granola, proteine muesli, collageen granola, eiwitgranola | 45g | 189 | 9 | 7.2 | 19.8 | 4.5 | mag, fe | Protein granola | - |
| Pruimenstroop | pruimenstroop, kwetsenconfituur, pruimen confituur, plum spread, pruimenpasta, pruimenmoes stroop | 15g | 39 | 0.1 | 0 | 9.4 | 0.4 | - | Plum spread (pruimenstroop) | plum butter, plum jam |
| Quaker oats | quaker oats, quaker havermout, quaker havervlokken, quaker oatmeal, quaker porridge oats, havermout quaker, oats quaker | 40g | 152 | 5.4 | 3 | 23.2 | 4 | mag, fe | Quaker Oats | - |
| Rice Krispies | rice krispies, rijst krispies, gepofte rijst, puffed rice, rijstpops | 30g | 114 | 1.8 | 0.3 | 25.5 | 0.4 | fe, vitd, b12 | Rice Krispies | - |
| Rijstwafel met melkchocolade | rijstwafel met choco, rijstwafel chocolade, chocolade rijstwafel, rice cake chocolate, rijstwafel melkchocolade | 13g | 58 | 0.9 | 2.5 | 7.8 | 0.4 | - | Rice cake with milk chocolate | chocolate rice cake |
| Rijstwafel met pure chocolade | rijstwafel pure choco, pure chocolade rijstwafel, rijstwafel puur, dark chocolate rice cake | 13g | 57 | 0.9 | 2.6 | 7.4 | 0.6 | - | Rice cake with dark chocolate | - |
| Sandwichspread (groente) | sandwichspread, sandwich spread, groente smeersel, calve sandwichspread, groentespread broodbeleg | 15g | 22 | 0.2 | 1.4 | 2.1 | 0.3 | - | Sandwich spread (vegetable) | - |
| Sandwichspread kerrie | sandwichspread kerrie, kerrie sandwichspread, sandwich spread kerrie, calve sandwichspread kerrie, kerrie smeersel, curry sandwichspread, kerrie broodbeleg | 15g | 24 | 0.2 | 1.5 | 2.3 | 0.2 | - | Sandwich spread, curry | - |
| Sinaasappelmarmelade | sinaasappelmarmelade, marmelade, sinaasappel marmelade, orange marmalade, marmelade sinaas, appelsienmarmelade | 15g | 40 | 0.1 | 0 | 9.8 | 0.2 | - | Orange marmalade | marmalade |
| Special K | special k, kellogg special k, light cereals, rijstvlokken ontbijt, special k vlokken | 30g | 113 | 4.4 | 0.5 | 22.5 | 1.4 | fe, vitd, b12 | Special K | - |
| Speculoospasta | speculoospasta, speculoospasta smeerbaar, lotus biscoff, biscoff spread, speculoos smeerpasta, speculaaspasta, koekjespasta | 15g | 89 | 0.5 | 5 | 9.6 | 0.1 | - | Speculoos spread (Lotus Biscoff) | cookie butter |
| Speculoospasta met stukjes (crunchy) | speculoospasta crunchy, lotus biscoff crunchy, speculoos met stukjes, crunchy biscoff, speculaaspasta crunchy | 15g | 88 | 0.5 | 4.9 | 9.5 | 0.2 | - | Speculoos spread, crunchy | crunchy cookie butter |
| Vloeibare honing | vloeibare honing, honing op brood, honing, acaciahoning, liquid honey, bloemenhoning | 15g | 46 | 0.1 | 0 | 11.4 | 0 | - | Runny honey | clear honey |
| Vruchtenhagel | vruchtenhagel, vruchtenhagelslag, fruithagel, fruit sprinkles, gekleurde hagelslag, vruchtjes hagelslag | 15g | 58 | 0 | 0.1 | 14.4 | 0 | - | Fruit sprinkles (vruchtenhagel) | - |
| Weetabix | weetabix, volkoren tarwe biscuit, tarwe ontbijtgraan biscuit, whole wheat biscuit, weet bix | 38g | 136 | 4.4 | 0.8 | 26.1 | 4 | fe, mag | Weetabix | wheat biscuits |
| Yoghurt-muesli ontbijt | muesli met yoghurt, yoghurt muesli, bircher muesli, zwitserse muesli, muesli yoghurt ontbijt | 250g | 230 | 9 | 5 | 36 | 3.5 | cal, mag | Yoghurt and muesli breakfast | muesli with yogurt, yogurt and muesli |
| Proteine havermout (droog) | proteine havermout, eiwit havermout, eiwit oats, eiwitoats, high protein oats, proteine oats, protein oats, upfront eiwit oats | 50g | 198 | 14 | 3.5 | 25 | 3.5 | mag, fe | Protein oats (dry) | - |
| Chocopasta puur | chocopasta puur, pure choco, choco puur, pure chocopasta, kwatta, kwatta puur, kwatta choco puur | 15g | 82 | 0.8 | 5.1 | 8.2 | 0.8 | - | Dark chocolate spread (choco) | chocolate spread |

## 19. DIEPVRIES EN KANT-EN-KLAARMAALTIJDEN

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Aardappelkroketten oven (5 stuks) | aardappelkroketten, aardappelkroket, kroketten aardappel, potato croquettes, oven kroketten, diepvries aardappelkroketten | 125g | 260 | 4 | 13 | 31 | 3 | - | Potato croquettes, oven (5 pieces) | - |
| Aardappelpartjes oven (gebakken) | aardappelpartjes, potato wedges, wedges, aardappel partjes, oven partjes, gekruide aardappelpartjes | 150g | 240 | 4 | 8 | 37 | 4 | kal | Potato wedges, oven (baked) | - |
| Bicky burger (1 stuk, 110g) | bicky burger, bicky, bickyburger, bicky hamburger, frituur burger, bickymeester | 110g | 310 | 12 | 17 | 28 | 2 | fe, b12 | Bicky burger (1 piece, 110 g) | chip shop burger |
| Bladerdeeghapjes / mini quiches (1 stuk, 25g) | mini quiche, bladerdeeghapjes, borrelhapjes, mini quiches, hartige hapjes, quiche hapje, bladerdeeg hapje | 25g | 80 | 2 | 5 | 7 | 0.5 | - | Puff pastry bites / mini quiches (1 piece, 25 g) | party snacks |
| Diepvries bloemkool (gekookt) | diepvries bloemkool, bevroren bloemkool, bloemkoolroosjes, bloemkool diepvries, bloemkool roosjes | 150g | 37 | 3 | 0.5 | 5 | 3 | kal | Frozen cauliflower (cooked) | cauliflower florets |
| Diepvries broccoliroosjes (gekookt) | diepvries broccoli, bevroren broccoli, broccoliroosjes, broccoli diepvries, broccoli roosjes, broccolimix | 150g | 45 | 4 | 0.5 | 6 | 4 | cal, fe, kal | Frozen broccoli florets (cooked) | frozen broccoli |
| Diepvries doperwten met wortel (gekookt) | erwten en wortelen, doperwten met wortel, erwtjes wortel, diepvries erwten wortel, bevroren erwten wortelen, groentemix erwt wortel | 100g | 70 | 4 | 0.5 | 12 | 4 | fe, kal | Frozen peas and carrots (cooked) | peas and carrots |
| Diepvries erwten (gekookt) | diepvries erwten, bevroren erwten, doperwten diepvries, erwtjes, fijne erwten, groene erwten | 100g | 80 | 5 | 0.5 | 13 | 5 | fe | Frozen peas (cooked) | garden peas |
| Diepvries frambozen (ontdooid) | diepvries frambozen, bevroren frambozen, frambozen diepvries, frozen raspberries, frambozenmix | 100g | 50 | 1 | 0.5 | 10 | 5 | - | Frozen raspberries (thawed) | - |
| Diepvries haricots verts (gekookt) | haricots verts, prinsessenboontjes, sperziebonen diepvries, bevroren boontjes, fijne boontjes, groene boontjes | 100g | 28 | 2 | 0.2 | 4 | 3 | - | Frozen fine green beans (cooked) | frozen green beans |
| Diepvries pannenkoeken (1 stuk, 70g) | diepvries pannenkoeken, pannenkoek diepvries, bevroren pannenkoeken, kant en klaar pannenkoek, pannenkoeken naturel, oven pannenkoek, pannekoek diepvries | 70g | 145 | 4 | 4 | 23 | 1 | - | Frozen pancakes (1 piece, 70 g) | ready-made pancake |
| Diepvries roerbakgroenten / wokmix | roerbakmix, roerbak mix, diepvries roerbakgroenten, wokgroenten diepvries, bevroren roerbakmix, groente roerbak | 150g | 55 | 3 | 0.5 | 9 | 3 | - | Frozen stir-fry vegetables / wok mix | frozen stir fry mix |
| Diepvries soepgroenten (mix) | soepgroenten, soep groenten, julienne groenten, diepvries soepgroenten, groentemix soep, soepgroente mix | 100g | 32 | 2 | 0.3 | 5 | 2 | - | Frozen soup vegetables (mix) | soup vegetables |
| Diepvries spinazie (naturel, gekookt) | diepvries spinazie, bevroren spinazie, spinazie diepvries, bladspinazie, gehakte spinazie, spinazieblokjes | 150g | 30 | 4 | 0.5 | 2 | 3 | fe, cal, mag, kal | Frozen spinach (plain, cooked) | chopped spinach, leaf spinach |
| Diepvries spinazie a la creme | spinazie a la creme, spinazie creme, room spinazie, diepvries spinazie, gecreemde spinazie, bladspinazie a la creme | 200g | 135 | 6 | 9 | 7 | 4 | fe, cal, mag | Frozen creamed spinach | creamed spinach |
| Diepvries zomerfruit (mix, ontdooid) | zomerfruit, diepvries zomerfruit, bevroren fruit, fruitmix diepvries, rode vruchten mix, bessenmix diepvries | 100g | 45 | 1 | 0.3 | 9 | 3 | - | Frozen summer fruit (mix, thawed) | frozen berries, mixed berries, frozen fruit |
| Diepvriesfriet (oven, gebakken) | diepvriesfriet, oven friet, ovenfriet, diepvries frieten, oven frites, bevroren friet, frietjes oven, airfryer friet, airfryer frietjes, airfryer frieten, frietjes airfryer | 150g | 255 | 4 | 9 | 38 | 4 | kal | Frozen fries (oven-baked) | oven chips, oven fries, air fryer fries, air fryer chips |
| Diepvriespizza margherita (1/2 pizza) | diepvriespizza margherita, diepvries pizza margherita, bevroren pizza margherita, oven pizza margherita, pizza margherita diepvries, dr oetker margherita, ristorante margherita, kaaspizza diepvries | 150g | 345 | 14 | 12 | 44 | 3 | cal | Frozen pizza margherita (1/2 pizza) | - |
| Diepvriespizza salami (1/2 pizza) | diepvriespizza salami, diepvries pizza salami, bevroren pizza salami, oven pizza salami, pizza salami diepvries, dr oetker salami, ristorante salame, pizza pepperoni diepvries | 160g | 410 | 16 | 18 | 45 | 3 | cal, fe | Frozen pizza salami (1/2 pizza) | frozen pepperoni pizza |
| Frikandel speciaal (met saus en ui, 1 stuk) | frikandel speciaal, frikandel spesiaal, frikandelletje speciaal, frituur frikandel speciaal, frikandel met saus | 130g | 290 | 8 | 21 | 17 | 1 | - | Frikandel speciaal (with sauce and onion, 1 piece) | - |
| Garnaalkroket (1 stuk, 70g) | garnaalkroket, garnalenkroket, garnaalkroketten, grijze garnaalkroket, frituur garnaalkroket | 70g | 165 | 6 | 10 | 13 | 1 | - | Shrimp croquette (1 piece, 70 g) | prawn croquette |
| Garnalenkroketjes borrel (1 stuk, 25g) | garnalenkroketjes, mini garnaalkroket, borrel garnaalkroket, garnaal hapje, mini garnalenkroket, garnaalbitterbal | 25g | 60 | 2 | 4 | 5 | 0 | - | Mini shrimp croquette (1 piece, 25 g) | mini prawn croquette |
| Gehaktbal kant-en-klaar (1 stuk, 80g) | gehaktbal, gehaktballen, kant en klaar gehaktbal, kant-en-klaar gehaktbal, vleesbal, balletje | 80g | 195 | 11 | 14 | 5 | 0 | fe, b12, zn | Meatball, ready-made (1 piece, 80 g) | - |
| Gehaktschnitzel diepvries (1 stuk, 100g) | gehaktschnitzel, gehakt schnitzel, diepvries schnitzel, gepaneerde gehaktschnitzel, schnitzel gehakt, oven schnitzel | 100g | 265 | 12 | 18 | 13 | 1 | fe, b12 | Frozen minced-meat schnitzel (1 piece, 100 g) | breaded mince schnitzel |
| Groentekroket (1 stuk, 70g) | groentekroket, groentekroketten, groentekroketje, vegetarische kroket, veggie kroket | 70g | 150 | 3 | 8 | 16 | 2 | - | Vegetable croquette (1 piece, 70 g) | veggie croquette |
| Hamburger kant-en-klaar (1 stuk, 90g) | hamburger kant en klaar, kant-en-klaar hamburger, diepvries hamburger, bevroren hamburger, burger patty, runderburger diepvries | 90g | 230 | 15 | 18 | 2 | 0 | fe, b12, zn | Hamburger, ready-made (1 piece, 90 g) | frozen burger, frozen beef burger |
| Kaaskroket (1 stuk, 70g) | kaaskroket, kaaskroketten, kaaskroketje, cheese croquette, frituur kaaskroket | 70g | 175 | 5 | 11 | 14 | 1 | cal | Cheese croquette (1 piece, 70 g) | - |
| Kaassouffle (1 stuk, 50g) | kaassouffle, kaassouffles, kaassoufle, cheese souffle, frituur kaassouffle | 50g | 140 | 3 | 9 | 11 | 1 | cal | Kaassoufflé (deep-fried cheese pastry, 1 piece, 50 g) | fried cheese snack |
| Kant-en-klaar bami goreng (1 portie) | kant en klaar bami, bami maaltijd, diepvries bami, bami goreng kant-en-klaar, magnetron bami, wokmaaltijd bami | 400g | 470 | 17 | 15 | 64 | 5 | - | Bami goreng, ready meal (1 portion) | fried noodles ready meal |
| Kant-en-klaar boerenkoolstamppot (1 portie) | boerenkoolstamppot, stamppot boerenkool, kant en klaar stamppot, boerenkool met worst, maaltijd boerenkool, stampot | 400g | 420 | 18 | 22 | 36 | 7 | fe, cal | Kale stamppot (mash), ready meal (1 portion) | kale mash with sausage |
| Kant-en-klaar chili con carne (1 portie) | chili con carne, chili maaltijd, kant en klaar chili, diepvries chili con carne, magnetron chili, chili con carne rijst | 400g | 470 | 26 | 16 | 52 | 9 | fe, b12 | Chilli con carne, ready meal (1 portion) | chili ready meal |
| Kant-en-klaar curry kip met rijst (1 portie) | curry kip rijst, kant en klaar curry, kip kerrie maaltijd, diepvries kip curry, magnetron curry kip, kipkerrie rijst | 400g | 520 | 26 | 16 | 68 | 4 | fe | Chicken curry with rice, ready meal (1 portion) | - |
| Kant-en-klaar hutspot (1 portie) | hutspot, kant en klaar hutspot, wortel ui stamppot, stamppot hutspot, maaltijd hutspot, hutspot met klapstuk | 400g | 380 | 14 | 16 | 44 | 7 | kal | Hutspot (carrot and onion mash), ready meal (1 portion) | carrot mash |
| Kant-en-klaar lasagne bolognese (1 portie) | kant en klaar lasagne, lasagne maaltijd, diepvries lasagne, lasagne bolognese kant-en-klaar, magnetron lasagne, ah lasagne | 350g | 440 | 22 | 20 | 42 | 4 | cal, fe, b12 | Lasagne bolognese, ready meal (1 portion) | microwave lasagne |
| Kant-en-klaar macaroni (1 portie) | kant en klaar macaroni, macaroni maaltijd, diepvries macaroni, magnetron macaroni, macaroni ham kaas, ah macaroni | 400g | 520 | 22 | 20 | 62 | 4 | cal, b12 | Macaroni, ready meal (1 portion) | macaroni cheese ready meal |
| Kant-en-klaar nasi goreng (1 portie) | kant en klaar nasi, nasi maaltijd, diepvries nasi, nasi goreng kant-en-klaar, magnetron nasi, wokmaaltijd nasi | 400g | 480 | 18 | 15 | 65 | 4 | - | Nasi goreng, ready meal (1 portion) | fried rice ready meal |
| Kant-en-klaar nasi met sate (1 portie) | nasi met sate, nasi sate, kant en klaar nasi sate, nasi goreng met sate, diepvries nasi sate, magnetron nasi sate, nasi met satestokjes, nasi saté | 450g | 620 | 28 | 22 | 74 | 5 | fe, b12 | Nasi with satay, ready meal (1 portion) | fried rice with satay |
| Kant-en-klaar ovenschotel (aardappel-gehakt, 1 portie) | ovenschotel, oven schotel, kant en klaar ovenschotel, aardappel ovenschotel, gegratineerde ovenschotel, gehakt ovenschotel | 400g | 500 | 24 | 26 | 42 | 4 | cal, fe, b12 | Oven bake, ready meal (potato and mince, 1 portion) | cottage pie ready meal |
| Kant-en-klaar spaghetti bolognese (1 portie) | kant en klaar spaghetti bolognese, spaghetti bolognese maaltijd, diepvries spaghetti bolognese, magnetron spaghetti bolognese, spaghetti bolo kant-en-klaar, spaghetti met gehakt maaltijd, pasta bolognese kant-en-klaar | 400g | 520 | 24 | 18 | 66 | 5 | fe, b12 | Spaghetti bolognese, ready meal (1 portion) | - |
| Kant-en-klaar stamppot andijvie (1 portie) | stamppot andijvie, andijviestamppot, kant en klaar stamppot andijvie, andijvie stamppot, maaltijd andijvie, stampot andijvie, andijvie met aardappel, rauwe andijvie stamppot | 400g | 400 | 14 | 18 | 44 | 7 | fe, cal, kal | Endive stamppot (mash), ready meal (1 portion) | endive mash |
| Kant-en-klaar wokmaaltijd kip (1 portie) | wokmaaltijd, wok maaltijd, kant en klaar wok, wokgerecht kip, roerbak kip, diepvries wokmaaltijd, wokschotel | 400g | 420 | 24 | 14 | 48 | 5 | fe | Chicken stir-fry, ready meal (1 portion) | wok meal |
| Kibbeling diepvries (gefrituurd) | kibbeling, kibbelingen, diepvries kibbeling, gefrituurde kibbeling, viskibbeling, kabeljauw kibbeling | 100g | 230 | 13 | 13 | 15 | 1 | omega-3 | Frozen kibbeling (battered fish pieces, deep-fried) | - |
| Kip cordon bleu diepvries (1 stuk, 130g) | cordon bleu kip, kip cordon bleu, diepvries cordon bleu, gepaneerde kip ham kaas, oven cordon bleu, chicken cordon bleu | 130g | 320 | 18 | 18 | 20 | 1 | cal, b12 | Frozen chicken cordon bleu (1 piece, 130 g) | - |
| Loempia diepvries (1 stuk, 100g) | loempia, loempia diepvries, loempias, grote loempia, spring roll, vietnamese loempia | 100g | 200 | 5 | 9 | 25 | 2 | - | Frozen spring roll (1 piece, 100 g) | - |
| Loempia groente (familie-pak, 1 stuk 60g) | loempia groente, groenteloempia, vegetarische loempia, groente loempia, veggie loempia, loempia vega | 60g | 120 | 3 | 5 | 15 | 2 | - | Vegetable spring roll (family pack, 1 piece 60 g) | veggie spring roll |
| Loempia groente groot (1 stuk, 140g) | loempia groente groot, grote groenteloempia, grote loempia groente, vegetarische loempia groot, groente loempia groot, veggie loempia groot, loempia vega groot | 140g | 280 | 7 | 12 | 36 | 3 | - | Vegetable spring roll, large (1 piece, 140 g) | large veggie spring roll |
| Maaltijdsalade caesar (kant-en-klaar) | maaltijdsalade caesar, caesar salade, salade caesar, kant en klaar caesarsalade, caesar maaltijdsalade, caesarsalade kip, lunchsalade caesar, ceasar salade | 250g | 340 | 18 | 22 | 16 | 3 | cal | Caesar meal salad (ready-made) | - |
| Maaltijdsalade kip (kant-en-klaar) | maaltijdsalade, maaltijd salade, kant en klaar salade, salade kip, kipsalade maaltijd, lunchsalade, saladbowl kip | 250g | 320 | 20 | 20 | 14 | 3 | - | Chicken meal salad (ready-made) | chicken salad, lunch salad |
| Maaltijdsalade pasta (kant-en-klaar) | pastasalade, pasta salade, maaltijdsalade pasta, kant en klaar pastasalade, pasta maaltijdsalade, lunch pastasalade | 250g | 380 | 11 | 18 | 42 | 4 | - | Pasta meal salad (ready-made) | pasta salad |
| Maiskolfjes diepvries (1 stuk, 80g) | maiskolf, maiskolfjes, mini maiskolf, corn on the cob, diepvries mais, mais kolf | 80g | 80 | 2 | 1 | 15 | 2 | - | Frozen mini corn on the cob (1 piece, 80 g) | - |
| Mini frikandel (1 stuk, 20g) | mini frikandel, frikandelletje, mini frikandellen, frikandel mini, frituurhapje | 20g | 50 | 2 | 4 | 1.5 | 0 | - | Mini frikandel (1 piece, 20 g) | - |
| Mini kaassouffle (borrel, 1 stuk 18g) | mini kaassouffle, mini kaassoufles, kaassouffle mini, borrel kaassouffle, mini cheese souffle, kaashapje | 18g | 50 | 1 | 3 | 4 | 0 | cal | Mini kaassoufflé (party snack, 1 piece 18 g) | - |
| Mini loempia (1 stuk, 25g) | mini loempia, mini loempias, loempiaatje, mini spring roll, vietnamese hapjes, oosterse hapjes | 25g | 50 | 1 | 2.5 | 6 | 0.5 | - | Mini spring roll (1 piece, 25 g) | - |
| Nasischijf (1 stuk, 100g) | nasischijf, nasischijven, nasi schijf, nasihap, frituur nasischijf | 100g | 210 | 5 | 10 | 25 | 2 | - | Nasischijf (deep-fried rice patty, 1 piece, 100 g) | - |
| Pizzabaguette (1 stuk, 125g) | pizzabaguette, pizza baguette, pizzabaguettes, pizzastokje, pizza stick, oven pizzabaguette | 125g | 290 | 11 | 12 | 34 | 2 | cal | Pizza baguette (1 piece, 125 g) | - |
| Pizzasnack (1 stuk, 40g) | pizzasnack, pizza snack, pizzasnacks, pizzabroodje mini, pizzahapje, frituur pizzasnack | 40g | 105 | 3 | 5 | 12 | 1 | - | Pizza snack (1 piece, 40 g) | - |
| Quiche kant-en-klaar (1 punt, 150g) | quiche, quiche lorraine, kant en klaar quiche, quiche punt, hartige taart, quiche kaas spek, quiche kip, quiche groente | 150g | 390 | 13 | 26 | 26 | 2 | cal, b12 | Quiche, ready-made (1 slice, 150 g) | savoury tart |
| Rosti / aardappelrosti (1 stuk, 75g) | rosti, rostis, aardappelrosti, rosti driehoek, hash brown, aardappelkoekje, oven rosti | 75g | 155 | 2 | 9 | 17 | 2 | - | Rösti / potato rösti (1 piece, 75 g) | hash browns |
| Samosa (1 stuk, 40g) | samosa, samosas, samoosa, indiase hapjes, groente samosa, driehoekje | 40g | 95 | 2 | 5 | 10 | 1 | - | Samosa (1 piece, 40 g) | - |
| Saucijzenbroodje diepvries (1 stuk, 90g) | saucijzenbroodje, saucijzenbroodjes, worstenbroodje, worstenbrood, saucijzen broodje, bladerdeeg worst | 90g | 290 | 8 | 19 | 21 | 1 | - | Frozen sausage roll (1 piece, 90 g) | - |
| Visburger diepvries (1 stuk, 90g) | visburger, vis burger, diepvries visburger, fish burger, kabeljauwburger, visschijf | 90g | 195 | 11 | 10 | 15 | 1 | omega-3 | Frozen fish burger (1 piece, 90 g) | - |
| Vleeskroket (1 stuk, 70g) | kroket, vleeskroket, kroketten, kroketje, rundvleeskroket, frituur kroket | 70g | 160 | 5 | 9 | 15 | 1 | - | Meat croquette (1 piece, 70 g) | beef croquette, dutch kroket |
| Wrap kant-en-klaar kip (1 stuk) | wrap kip, kant en klaar wrap, wrap kant-en-klaar, kipwrap, kip wrap, chicken wrap, wrap kip caesar, tortilla wrap kip | 180g | 340 | 18 | 13 | 38 | 3 | fe | Chicken wrap, ready-made (1 piece) | - |

## 20. WERELDKEUKEN EN KOOKINGREDIENTEN

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Bami kruidenmix | bami kruidenmix, bami kruiden, bami mix, bamimix, bami seasoning, kruidenmix bami, bami kruidenpakket, conimex bami | 5g | 15 | 0.5 | 0.3 | 2.5 | 0.4 | - | Bami spice mix | - |
| Curry roti (vel) | roti, curry roti, roti vel, rotivel, surinaamse roti, roti pannenkoek, roti blad, dhalpuri roti | 100g | 275 | 7 | 7 | 45 | 2 | - | Curry roti (flatbread sheet) | roti flatbread |
| Edamame (sojabonen), gekookt | edamame, sojabonen, soja bonen, edamame bonen, green soybeans, jonge sojabonen | 100g | 121 | 11 | 5 | 5 | 5 | fe, mag, kal | Edamame (soya beans), cooked | soybeans, young soya beans |
| Gedroogde oregano | oregano, oregano gedroogd, oregano kruiden, gedroogde oregano, wilde marjolein, dried oregano | 3g | 8 | 0.3 | 0.1 | 1.4 | 1.2 | - | Dried oregano | - |
| Gele currypasta | gele currypasta, yellow curry paste, gele curry pasta, thaise gele curry, yellow curry | 15g | 20 | 0.5 | 0.6 | 3 | 1 | - | Yellow curry paste | - |
| Gember (sushi) | gember sushi, sushi gember, gari, ingelegde gember, pickled ginger, zoetzure gember | 15g | 8 | 0.1 | 0 | 1.8 | 0.2 | - | Ginger (sushi) | sushi ginger |
| Groene currypasta | groene currypasta, green curry paste, groene curry pasta, thaise groene curry, green curry | 15g | 18 | 0.6 | 0.4 | 2.8 | 1 | - | Green curry paste | - |
| Japanse currysaus, bereid | japanse curry, curry blok, curry roux, golden curry, katsu curry saus, japanse currysaus | 100g | 109 | 2 | 5 | 14 | 1 | - | Japanese curry sauce, prepared | japanese curry, katsu curry sauce |
| Kidneybonen (blik), uitgelekt | kidneybonen, kidney beans, rode bonen, red kidney beans, bonen blik, rode kidneybonen | 100g | 115 | 8 | 0.5 | 17 | 7 | fe, mag, kal | Kidney beans (tinned), drained | canned kidney beans, tinned kidney beans |
| Kikkererwten (blik), uitgelekt | kikkererwten, chickpeas, kikkererwten blik, garbanzo bonen, ceci, kekers, kikkererwt, kikkererwten uitgelekt | 100g | 140 | 7 | 2.5 | 18 | 6 | fe, mag | Chickpeas (tinned), drained | canned chickpeas, tinned chickpeas, garbanzo beans |
| Kokosroom | kokosroom, coconut cream, kokos room, creamed coconut, kokoscreme | 50ml | 162 | 1.5 | 16 | 3 | 0.5 | - | Coconut cream | - |
| Kruidnagel (gemalen) | kruidnagel, kruidnagels, cloves, kruidnagelpoeder, clove, gemalen kruidnagel | 5g | 15 | 0.3 | 0.7 | 2 | 1.7 | - | Cloves (ground) | ground cloves |
| Mais (blik), uitgelekt | mais, maiskorrels, sweetcorn, corn, suikermais, mais blik, mais korrels | 100g | 90 | 3 | 1.2 | 16 | 2.5 | - | Sweetcorn (tinned), drained | canned corn, tinned sweetcorn, sweet corn |
| Misopasta | miso, misopasta, miso paste, miso pasta, japanse miso, sojabonenpasta | 15g | 29 | 1.9 | 0.9 | 3.3 | 0.8 | - | Miso paste | - |
| Nasi kruidenmix | nasi kruidenmix, nasi kruiden, nasi mix, nasimix, nasi seasoning, kruidenmix nasi, nasi kruidenpakket, conimex nasi | 5g | 15 | 0.5 | 0.3 | 2.5 | 0.4 | - | Nasi spice mix | - |
| Nori (vel) | nori, nori vel, zeewier, seaweed, sushi zeewier, nori sheet, nori blad | 3g | 10 | 1.2 | 0.1 | 1.3 | 1 | - | Nori (sheet) | seaweed sheet |
| Pad thai saus | pad thai saus, pad thai sauce, padthai saus, tamarinde saus, thaise pad thai, padthaisaus | 30g | 54 | 0.6 | 0.2 | 12 | 0.3 | - | Pad thai sauce | - |
| Panko (paneermeel) | panko, panko paneermeel, paneermeel, breadcrumbs, japans paneermeel, broodkruim | 20g | 75 | 2.5 | 1 | 14 | 0.6 | - | Panko (breadcrumbs) | japanese breadcrumbs |
| Ramen noedels, gekookt | ramen, ramen noedels, ramen noodles, instant noedels, japanse ramen, ramennoedels | 150g | 219 | 6 | 3 | 42 | 2 | - | Ramen noodles, cooked | - |
| Rijstpapier (vel) | rijstpapier, rice paper, loempiavel, zomerrol vel, rijstvel, spring roll wrapper, rijstwafel vel | 10g | 34 | 0.5 | 0 | 8 | 0.2 | - | Rice paper (sheet) | - |
| Rode currypasta | rode currypasta, red curry paste, rode curry pasta, thaise rode curry, red curry | 15g | 20 | 0.5 | 0.5 | 3 | 1 | - | Red curry paste | - |
| Sojasaus zoutarm | sojasaus zoutarm, zoutarme sojasaus, light soy sauce, minder zout sojasaus, kikkoman zoutarm | 15ml | 8 | 1.2 | 0 | 0.7 | 0 | - | Soy sauce, reduced salt | low-sodium soy sauce, low-salt soy sauce |
| Sriracha saus | sriracha, sriracha saus, sriracha sauce, pittige saus, hot chili sauce, rode pepersaus | 10g | 10 | 0.2 | 0.1 | 2 | 0.2 | - | Sriracha sauce | - |
| Taco kruidenmix | taco kruidenmix, taco kruiden, taco seasoning, fajita kruiden, mexicaanse kruidenmix, taco mix | 5g | 15 | 0.5 | 0.3 | 2.5 | 0.5 | - | Taco seasoning mix | fajita seasoning |
| Taco shells (2 stuks) | taco shells, tacoschelpen, taco, harde taco, taco bowls, tortilla taco, taco schelp | 26g | 122 | 2 | 6 | 15 | 1.5 | - | Taco shells (2 pieces) | hard taco shells |
| Tahoe (tofu) naturel | tofu, tahoe, tofu naturel, sojakaas, bean curd, vaste tofu, firm tofu | 100g | 120 | 13 | 7 | 1.5 | 0.5 | cal, fe, mag | Tofu (tahoe), plain | - |
| Tandoori kruidenmix | tandoori, tandoori masala, tandoori kruiden, tandoori mix, tandoori specerijen | 5g | 16 | 0.7 | 0.5 | 2.3 | 1.2 | - | Tandoori spice mix | - |
| Tomatenblokjes (blik) | tomatenblokjes, tomaten in blik, gepelde tomaten, blik tomaten, chopped tomatoes, tomatenstukjes, gehakte tomaten | 100g | 21 | 1.2 | 0.2 | 3.5 | 1 | - | Chopped tomatoes (tinned) | canned tomatoes, tinned tomatoes, diced tomatoes |
| Tortilla wraps (tarwe) | tortilla, wraps, tortilla wrap, wrap, tarwewrap, tortillawrap, tarwe tortilla, fajita wrap, soft tortilla | 62g | 190 | 5 | 4 | 32 | 2 | - | Tortilla wraps (wheat) | flour tortillas, soft tortillas |
| Tortillachips (nacho) | tortillachips, nachos, nacho chips, tortilla chips, doritos, nacho, maischips | 30g | 143 | 2 | 7 | 18 | 1.5 | - | Tortilla chips (nacho) | corn chips |
| Wokolie | wokolie, wok olie, wok oil, wokolie sesam, bakolie wok, wokolie fles, roerbakolie | 15ml | 124 | 0 | 14 | 0 | 0 | - | Wok oil | stir-fry oil |
| Zwarte bonen (blik), uitgelekt | zwarte bonen, black beans, zwarte bonen blik, mexicaanse bonen, turtle beans, blackbeans | 100g | 115 | 8 | 0.5 | 20 | 7.5 | fe, mag | Black beans (tinned), drained | canned black beans, tinned black beans |

## 21. MAALTIJDEN THUIS (GEMIDDELD BORD)

| Item | Aliases | Portie | kcal | E | V | KH | Vezels | Micro | English | English aliases |
|---|---|---|---|---|---|---|---|---|---|---|
| Spaghetti bolognese (thuis, 1 bord) | spaghetti bolognese, spaghetti, bolognese, spaghetti bolo, spag bol, spaghetti thuis, spaghetti zelfgemaakt, pasta bolognese, bolo | 580g | 770 | 40 | 30 | 79 | 7 | fe, zn, kal | Spaghetti bolognese (home-made, 1 plate) | home-made spaghetti bolognese |
| Spaghetti met balletjes in tomatensaus (thuis, 1 bord) | spaghetti met balletjes, spaghetti balletjes, spaghetti gehaktballetjes, pasta met balletjes, spaghetti meatballs thuis | 500g | 760 | 36 | 32 | 79 | 5 | b12, zn, fe | Spaghetti with meatballs in tomato sauce (home-made, 1 plate) | spaghetti and meatballs |
| Macaroni met ham en kaas (thuis, 1 bord) | macaroni met ham en kaas, macaroni ham kaas, macaroni hesp kaas, macaroni, macaroni kaassaus, macaroni thuis, mac and cheese | 440g | 690 | 33 | 27 | 75 | 3.5 | cal | Macaroni with ham and cheese (home-made, 1 plate) | macaroni cheese, macaroni cheese with ham |
| Pasta carbonara (thuis, 1 bord) | pasta carbonara, carbonara, spaghetti carbonara, carbonara thuis, tagliatelle carbonara | 400g | 790 | 38 | 39 | 66 | 3 | vitd, b12 | Pasta carbonara (home-made, 1 plate) | home-made carbonara |
| Pasta pesto met kip (thuis, 1 bord) | pasta pesto, pesto pasta, pasta pesto kip, pasta met pesto en kip, kip pesto pasta | 440g | 690 | 48 | 24 | 67 | 4.5 | fe, kal | Pesto pasta with chicken (home-made, 1 plate) | chicken pesto pasta |
| Pasta met zalm en spinazie in roomsaus (thuis, 1 bord) | pasta zalm, pasta met zalm, pasta zalm spinazie, zalmpasta, pasta zalm room | 500g | 720 | 39 | 30 | 68 | 5.5 | omega-3, vitd, b12, mag, fe, kal | Pasta with salmon and spinach in cream sauce (home-made, 1 plate) | salmon pasta |
| Pasta met scampi in tomatensaus (thuis, 1 bord) | pasta scampi, pasta met scampi, scampi pasta, spaghetti scampi, pasta scampi tomaat | 500g | 570 | 40 | 11 | 73 | 5 | b12 | Pasta with scampi in tomato sauce (home-made, 1 plate) | prawn pasta, shrimp pasta |
| Chili con carne met rijst (thuis, 1 bord) | chili con carne, chili, chili met rijst, chili con carne thuis, chili zelfgemaakt | 670g | 750 | 38 | 22 | 94 | 11.5 | fe, zn, mag, kal | Chilli con carne with rice (home-made, 1 plate) | home-made chilli |
| Kipcurry met rijst en groenten (thuis, 1 bord) | kipcurry met rijst, kip curry rijst, curry met rijst, kipcurry thuis, curry kip, kip curry kokos | 580g | 720 | 47 | 26 | 71 | 5 | fe, kal, cal | Chicken curry with rice and vegetables (home-made, 1 plate) | coconut chicken curry |
| Wokschotel kip met groenten en noedels (thuis, 1 bord) | wok, wokschotel, wok kip, wok met noedels, wok kip groenten, roerbak kip, noedels met kip | 510g | 620 | 47 | 17 | 66 | 7.5 | fe, kal | Chicken stir-fry with vegetables and noodles (home-made, 1 plate) | chicken noodles, chicken stir fry |
| Nasi goreng met kip (thuis, 1 bord) | nasi goreng thuis, nasi met kip, nasi, gebakken rijst met kip, nasi zelfgemaakt | 490g | 660 | 46 | 22 | 66 | 3.5 | fe, kal, vitd, b12 | Nasi goreng with chicken (home-made, 1 plate) | chicken fried rice |
| Kip, rijst en broccoli (mealprep, 1 bakje) | kip rijst broccoli, kip met rijst, kip rijst, mealprep, meal prep, kip rijst groenten, bakje kip rijst | 510g | 620 | 56 | 12 | 64 | 5.5 | fe, cal, kal | Chicken, rice and broccoli (meal prep, 1 container) | chicken and rice, chicken rice broccoli |
| Kipfilet met aardappelen en groenten (thuis, 1 bord) | kip aardappelen groenten, kip met patatten, kipfilet met aardappelen, kip patatten groenten | 610g | 600 | 55 | 15 | 54 | 10.5 | fe, kal, cal | Chicken breast with potatoes and vegetables (home-made, 1 plate) | chicken and potatoes |
| Biefstuk met aardappelen en groenten (thuis, 1 bord) | biefstuk met aardappelen, steak aardappelen, biefstuk patatten, biefstuk groenten, steak met groenten | 590g | 750 | 56 | 34 | 48 | 10 | fe, zn, kal | Steak with potatoes and vegetables (home-made, 1 plate) | steak and potatoes |
| Zalm met aardappelen en groenten (thuis, 1 bord) | zalm met aardappelen, zalm patatten, zalm groenten, zalmfilet met aardappelen | 560g | 620 | 42 | 25 | 48 | 9.5 | omega-3, vitd, b12, kal, cal | Salmon with potatoes and vegetables (home-made, 1 plate) | salmon and potatoes |
| Witte vis met puree en spinazie (thuis, 1 bord) | vis met puree, kabeljauw puree spinazie, vis puree spinazie, witte vis puree, vis met spinazie | 560g | 530 | 42 | 21 | 39 | 7.5 | b12, kal, cal, mag, fe | White fish with mashed potato and spinach (home-made, 1 plate) | cod with mash and spinach, fish and mash |
| Balletjes in tomatensaus met puree (thuis, 1 bord) | balletjes in tomatensaus, balletjes met puree, boulettes tomatensaus, balletjes tomatensaus puree, gehaktballetjes met puree | 550g | 700 | 31 | 36 | 58 | 6 | b12, fe, kal, cal | Meatballs in tomato sauce with mashed potato (home-made, 1 plate) | meatballs and mash |
| Stoofvlees met ovenfrietjes (thuis, 1 bord) | stoofvlees met frietjes thuis, stoverij met frietjes, stoofvlees friet thuis, carbonnades thuis | 450g | 720 | 37 | 30 | 63 | 6.5 | fe, kal | Stoofvlees (Flemish beef stew) with oven fries (home-made, 1 plate) | beef stew with chips, flemish stew with fries |
| Stoofvlees met puree (thuis, 1 bord) | stoofvlees met puree, stoverij met puree, stoofvlees puree, stoofvlees met patatten | 500g | 660 | 37 | 28 | 50 | 5 | fe, kal, cal | Stoofvlees (Flemish beef stew) with mashed potato (home-made, 1 plate) | beef stew with mash, flemish stew with mash |
| Wortelstoemp met worst (thuis, 1 bord) | stoemp, wortelstoemp, stoemp met worst, wortelpuree met worst, hutsepot met worst, stoemp worst | 530g | 660 | 22 | 40 | 51 | 8 | kal, cal, vitd, b12, zn | Carrot stoemp (mash) with sausage (home-made, 1 plate) | carrot mash with sausage, sausage and mash |
| Witloof met ham in kaassaus en puree (thuis, 1 bord) | witloof met ham, witloof in de oven, witloof ham kaassaus, witloofrolletjes, chicon au gratin, witloof met hesp | 700g | 680 | 34 | 36 | 49 | 11 | kal, cal | Chicory with ham in cheese sauce and mashed potato (home-made, 1 plate) | chicory gratin, endive gratin, belgian endive with ham |
| Ovenschotel gehakt en puree (thuis, 1 bord) | ovenschotel thuis, hachis parmentier, gehakt met puree, shepherds pie, ovenschotel gehakt puree, puree ovenschotel | 480g | 700 | 38 | 39 | 44 | 5 | fe, zn, kal, cal | Oven bake with mince and mashed potato (home-made, 1 plate) | cottage pie, shepherd's pie |
| Bloemkool in kaassaus met aardappelen en gehaktbal (thuis, 1 bord) | bloemkool met kaassaus, bloemkool kaassaus, bloemkool in witte saus, bloemkool met gehaktbal, bloemkool aardappelen | 620g | 710 | 34 | 38 | 54 | 8 | kal, cal, b12, zn, fe | Cauliflower in cheese sauce with potatoes and meatball (home-made, 1 plate) | cauliflower cheese |
| Aardappelen, groenten en vlees (gemiddeld bord) | gemiddeld bord, warme maaltijd, avondeten, aardappelen vlees groenten, patatten vlees groenten, vlees met aardappelen, avondmaal | 660g | 650 | 37 | 28 | 57 | 10.5 | kal, cal, b12, zn, fe | Potatoes, vegetables and meat (average plate) | meat and two veg, evening meal, dinner, average plate |
| Kippenbout met appelmoes en ovenfrietjes (thuis, 1 bord) | kip met appelmoes, kip appelmoes frietjes, kip met frietjes en appelmoes, kippenbout met appelmoes, kip compote frieten | 500g | 700 | 32 | 29 | 73 | 7 | b12, zn, kal | Chicken leg with apple sauce and oven fries (home-made, 1 plate) | chicken with apple sauce and chips |
| Couscous met kip en groenten (thuis, 1 bord) | couscous met kip, couscous kip, couscous kip groenten, couscous thuis | 490g | 600 | 48 | 16 | 60 | 6.5 | fe, kal | Couscous with chicken and vegetables (home-made, 1 plate) | chicken couscous |
| Risotto met kip en champignons (thuis, 1 bord) | risotto met kip, risotto kip champignons, risotto champignons, risotto thuis | 450g | 610 | 44 | 18 | 65 | 2 | fe, kal, vitd | Risotto with chicken and mushrooms (home-made, 1 plate) | chicken risotto, mushroom risotto |
| Wraps met kip en groenten (thuis, 2 wraps) | wraps met kip, wrap kip, kipwraps, wraps thuis, wrap met kip en groenten, fajitas | 360g | 560 | 42 | 17 | 54 | 5.5 | fe, kal, cal | Wraps with chicken and vegetables (home-made, 2 wraps) | chicken wraps |
| Pokebowl met zalm (thuis, 1 kom) | pokebowl, poke bowl, poke, pokebowl zalm, sushibowl, zalmbowl | 430g | 620 | 34 | 23 | 61 | 7 | omega-3, vitd, b12, fe, mag, kal | Poke bowl with salmon (home-made, 1 bowl) | salmon poke bowl, sushi bowl |
| Hamburger op broodje (thuis, zonder friet) | hamburger thuis, burger thuis, zelfgemaakte burger, hamburger op broodje, broodje hamburger | 260g | 570 | 36 | 32 | 31 | 2 | b12, zn, fe, kal | Hamburger in a bun (home-made, no fries) | home-made burger |
| Maaltijdsalade met kip (thuis, 1 kom) | salade met kip, kipsalade thuis, maaltijdsalade thuis, slaatje met kip, salade kip | 440g | 350 | 40 | 12 | 15 | 3.5 | kal, fe | Meal salad with chicken (home-made, 1 bowl) | chicken salad |
| Boterhammen met kaas (2 sneden bruin) | boterhammen met kaas, boterham met kaas, broodjes kaas, brood met kaas, 2 boterhammen kaas, boterhammen kaas | 100g | 340 | 16 | 17 | 26 | 4 | mag, fe, cal, b12 | Bread with cheese (2 slices of brown bread) | cheese sandwich, cheese sandwiches |
| Boterhammen met ham (2 sneden bruin) | boterhammen met ham, boterham met hesp, boterhammen met hesp, brood met ham, 2 boterhammen ham, boterhammen ham | 100g | 240 | 14 | 7 | 26 | 4 | mag, fe | Bread with ham (2 slices of brown bread) | ham sandwich, ham sandwiches |
| Boterhammen met choco (2 sneden bruin) | boterhammen met choco, boterham met choco, brood met choco, chocoboterham, 2 boterhammen choco, boterhammen choco | 80g | 300 | 7 | 12 | 38 | 4.5 | mag, fe | Bread with chocolate spread (2 slices of brown bread) | chocolate spread sandwich, choco sandwich |
| Kwark met fruit en granola (1 kom) | kwark met fruit, kwark granola, kwarkbowl, ontbijtkom kwark, kwark met granola, kwark bessen granola | 330g | 320 | 27 | 6 | 39 | 4.5 | cal, b12, mag, fe | Quark with fruit and granola (1 bowl) | quark bowl, quark with berries |
| Havermout met melk en banaan (1 kom) | havermout met melk, havermout banaan, havermoutpap met banaan, porridge banaan, pap met banaan, ontbijt havermout | 400g | 400 | 16 | 8 | 65 | 7.5 | mag, fe, cal, vitd, b12, kal | Porridge with milk and banana (1 bowl) | oats with milk and banana, oatmeal with banana |
