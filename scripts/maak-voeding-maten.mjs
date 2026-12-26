#!/usr/bin/env node
// Maakt data/voeding-maten.json: gewone maten naast gram voor producten uit data/voedingsmiddelen.json (nr. 25 van de
// werklijst; dat het er komt, besliste Max op 22/12/2026). "Wit brood (sneetje)" krijgt zo "1 sneetje" in plaats van enkel
// "30 g". De gewichten zijn een voorstel: Max leest de 100 gewoonste producten nog na.
//
//   node scripts/maak-voeding-maten.mjs
//
// Een product zonder maat staat er bewust niet in: daar blijft het gram (vlees, rijst, pasta, groenten per 100 g, en blikjes
// tonijn, die van 56 tot 112 g gaan). Een nieuw product in de lijst? Zet het hieronder bij de maat die vanzelf spreekt.
//
// Waar de gewichten vandaan komen:
//   maat zonder getal   de portie die de voedingslijst zelf al geeft; dat is ook de gewone maat, die vooraan staat
//   maat met getal      een gangbaar gewicht zonder schil of pit. Een glas is 200 ml, een kop 150 ml, een eetlepel 15 g en een
//                       koffielepel 5 g, net als bij "Beschrijf het" (lib/server/ai-model.mjs). De gewoonste stuks en
//                       plakjes zijn op 22/12/2026 nagekeken met "Maten en gewichten" van de Hoge Gezondheidsraad (HGR 6545-2, 2005): een
//                       sneetje kaas 25 g (voorverpakt nu 20 tot 25 g), paprika 150 g, pompelmoes 210 g, surimi 17 g, visstick 30 g
// Bij dranken telt het getal in ml, in dezelfde eenheid als de portie in de lijst.
import {readFileSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const ROOT=join(dirname(fileURLToPath(import.meta.url)),'..');
export const UIT_PAD=join(ROOT,'data','voeding-maten.json');
export const VERSIE=1;

// Sleutel in de tabel → de vier woorden die de app toont. Meervoud vanaf 2.
export const WOORDEN={
 stuk:['stuk','stuks','piece','pieces'],
 sneetje:['sneetje','sneetjes','slice','slices'],
 plakje:['plakje','plakjes','slice','slices'],
 boterham:['boterham','boterhammen','slice','slices'],
 schijf:['schijf','schijven','slice','slices'],
 'stuk taart':['stuk','stukken','slice','slices'],
 helft:['helft','helften','half','halves'],
 pizza:['pizza','pizza\'s','pizza','pizzas'],
 'halve pizza':['halve pizza','halve pizza\'s','half pizza','half pizzas'],
 koekje:['koekje','koekjes','biscuit','biscuits'],
 reep:['reep','repen','bar','bars'],
 blokje:['blokje','blokjes','square','squares'],
 'blokje bouillon':['blokje','blokjes','cube','cubes'],
 'blokje fudge':['blokje','blokjes','piece','pieces'],
 puntje:['puntje','puntjes','triangle','triangles'],
 rolletje:['rolletje','rolletjes','roll','rolls'],
 stokje:['stokje','stokjes','skewer','skewers'],
 teentje:['teentje','teentjes','clove','cloves'],
 bol:['bol','bollen','ball','balls'],
 bolletje:['bolletje','bolletjes','scoop','scoops'],
 vel:['vel','vellen','sheet','sheets'],
 eetlepel:['eetlepel','eetlepels','tablespoon','tablespoons'],
 koffielepel:['koffielepel','koffielepels','teaspoon','teaspoons'],
 schep:['schep','scheppen','scoop','scoops'],
 handvol:['handvol','handenvol','handful','handfuls'],
 glas:['glas','glazen','glass','glasses'],
 'groot glas':['groot glas','grote glazen','large glass','large glasses'],
 glaasje:['glaasje','glaasjes','shot','shots'],
 pintje:['pintje','pintjes','glass','glasses'],
 kop:['kop','koppen','cup','cups'],
 mok:['mok','mokken','mug','mugs'],
 beker:['beker','bekers','cup','cups'],
 shake:['shake','shakes','shake','shakes'],
 kom:['kom','kommen','bowl','bowls'],
 bord:['bord','borden','plate','plates'],
 portie:['portie','porties','portion','portions'],
 menu:['menu','menu\'s','meal','meals'],
 potje:['potje','potjes','pot','pots'],
 flesje:['flesje','flesjes','bottle','bottles'],
 blikje:['blikje','blikjes','can','cans'],
 'blikje vis':['blikje','blikjes','tin','tins'],
 blik:['blik','blikken','tin','tins'],
 'bakje fruit':['bakje','bakjes','punnet','punnets'],
 'bakje eten':['bakje','bakjes','container','containers'],
 zakje:['zakje','zakjes','bag','bags'],
 'zakje poeder':['zakje','zakjes','sachet','sachets'],
 capsule:['capsule','capsules','capsule','capsules'],
 tablet:['tablet','tabletten','tablet','tablets'],
};

// [de maten, de producten]. De eerste maat is de gewone.
export const MATEN=[
 // Brood, ontbijt en aardappelen
 ['sneetje','Wit brood (sneetje) | Bruin brood (sneetje) | Volkoren brood (sneetje) | Zuurdesembrood (sneetje) | Pain perdu (sneetje) | Krentenbrood (sneetje) | Peperkoek (sneetje) | Stokbrood (sneetje) | Meergranenbrood (sneetje) | Roggebrood (sneetje) | Speltbrood (sneetje) | Volkorenbrood (sneetje) | Proteinebrood (sneetje) | Toastbrood (sneetje)'],
 ['stuk','Pistolet | Boterkoek | Croissant | Pannenkoek | Wrap tortilla | Pita brood | Croque monsieur | Bagel | Bake-off afbakbroodje | Beschuit | Briochebroodje | Ciabatta (broodje) | Cracker (volkoren) | Desembroodje (klein) | Focaccia | Gepofte aardappel | Hamburgerbroodje | Hotdogbroodje | Kaiserbroodje | Knackebrod (cracker) | Krentenbol | Maistortilla | Maiswafel | Melba toast | Naanbrood | Sandwich (zacht broodje) | Tarwetortilla wrap | Volkoren knackebrod (cracker) | Waldkornbroodje | Proteine wrap (1 stuk) | Volkoren wrap (1 stuk) | Tortilla wraps (tarwe) | Rijstwafel met melkchocolade | Rijstwafel met pure chocolade'],
 ['stuk 70','Aardappel gekookt'],
 ['stuk 19','Weetabix'],
 ['stuk 13','Taco shells (2 stuks)'],
 ['kom, eetlepel 10','Havervlokken droog | Granola | Muesli | Cruesli | Cruesli chocolade | Fruitmuesli | Granola met noten en honing | Krokante muesli (granola) | Muesli naturel | Proteine granola | Quaker oats | Proteine havermout (droog)'],
 ['kom','Cornflakes | Havermout gekookt (met water) | All-Bran vezelvlokken | Brinta | Cheerios | Coco Pops | Frosties (cornflakes) | Rice Krispies | Special K | Havermoutpap (klaar, met water) | Yoghurt-muesli ontbijt | Popcorn gezouten | Fruitsalade (vers)'],
 ['zakje poeder','Instant havermout zakje (vanille/fruit) | Vanillesuiker | Gist (gedroogd)'],
 ['halve pizza','Pizza diepvries (halve) | Diepvriespizza margherita (1/2 pizza) | Diepvriespizza salami (1/2 pizza)'],
 ['eetlepel 10','Tarwebloem'],

 // Eieren
 ['stuk','Ei gekookt (1) | Ei gebakken (1, met boter) | Eiwitten alleen (1) | Cloud eggs (1 ei) | Croque madame (1 stuk) | Eggs Benedict (1 muffin met ei) | Ei hardgekookt (1) | Ei zachtgekookt (1) | Eierburrito ontbijt (1 stuk) | Eierdooier (1) | Eierkoek (1) | Eiermuffin (1 stuk) | Eierpannenkoek (1 stuk) | Eierwrap (1 stuk) | Eiwitwafel (1 stuk) | Gekookt ei medium (1) | Gepocheerd ei (1) | Heel ei rauw (1) | Onsen ei (1) | Ovenei (1 ei in ovenschaaltje) | Pannenkoek naturel (1) | Scotch egg (1 stuk) | Spiegelei met boter (1) | Spiegelei zonder boter (1) | Wentelteefjes (1 stuk)'],
 ['stuk 75','Eiwitpannenkoek (2 stuks)'],
 ['stuk 9','Kwarteleieren gekookt (5 stuks)'],
 ['stuk 30','Mini eierwafeltjes hartig (3 stuks)'],
 ['helft 30','Gevulde eieren (2 helften)'],
 ['portie','Omelet (2 eieren met boter) | Roerei (2 eieren met melk) | Quiche lorraine (1 portie) | Boerenomelet (portie) | Eieren Florentine (portie) | Eierfoeyong (portie) | Eiersalade met avocado (portie) | Eiersalade met tonijn (portie) | Eiersalade naturel (portie) | Eiwitomelet (4 eiwitten) | Frittata (portie) | Gebakken ei met spek en avocado (portie) | Japanse tamagoyaki (portie) | Omelet groente (2 eieren) | Omelet ham-kaas (2 eieren) | Omelet met champignons (2 eieren) | Omelet met kaas (2 eieren) | Omelet met spinazie en feta (2 eieren) | Omelet naturel (2 eieren) | Roerei met boter (2 eieren) | Roerei met kaas (2 eieren) | Roerei met zalm (portie) | Roerei zonder boter (2 eieren) | Shakshuka (portie) | Spek en eieren (portie) | Strapatsada (Griekse eieren met tomaat) (portie) | Tortilla espanola (portie) | Uitsmijter (3 eieren, ham en kaas)'],

 // Vlees, vis en vleesvervangers. Een kipfilet of steak weeg je: die blijven in gram
 ['plakje','Kalkoenfilet (vleeswaren, schel) | Beenhem (vleeswaren, schel) | Salami (schel) | Rosbief (vleeswaren, schel) | Kippenwit (vleeswaren, schel) | Boterhamworst (plak) | Casselerrib (plak) | Gerookte kalkoenworst (plak) | Grillworst (plak) | Kalkoenfilet gerookt (plak) | Mortadella (plak) | Ardense ham (plak) | Parmaham (plak) | Serranoham (plak) | Vegan kaas (plak) | Vegetarische kaasplak (geel) | Vegetarische kipfilet (vleeswaren, schijf) | Vegetarische salami (vleeswaren, schijf)'],
 ['plakje 20','Kipfilet gerookt (vleeswaren, plak)'],
 ['plakje 15','Bacon'],
 ['plakje 25','Zalm gerookt'],
 ['stuk','Hamburger (rund) | Worst (chipolata) | Kalfsburger | Cordon bleu | Schnitzel | Boulet luikois | Blinde vink (gebakken) | Bratwurst (gebakken) | Frikandel (gefrituurd) | Gehaktbal (rund, gebakken) | Hotdogworst | Kipworst (gebakken) | Runderhamburger (gebakken) | Saucijs (verse worst, gebakken) | Saucijzenbroodje | Slavink (gebakken) | Witte pens (gebakken) | Worstenbrood | Kipburger (gebakken, 1 stuk) | Garnalenkroket | Lekkerbek | Visburger (witvis, gepaneerd) | Zalmburger | Erwteneiwit burger | Lupineburger | Vegetarische burger | Vegetarische cordon bleu | Vegetarische schnitzel | Vegetarische worst | Vegetarisch hotdogworstje'],
 ['stuk 20','Kipnuggets | Visnuggets | Vegetarische nuggets | Vegetarische bitterballen'],
 ['stuk 30','Visstick | Fishfingers / vissticks (gebakken) | Visstick naturel'],
 ['stuk 25','Sushi (8 stuks)'],
 ['stuk 17','Surimi'],
 ['blikje vis','Sardienen in olie'],
 ['eetlepel 15','Americain (vleeswaren, schel) | Leverworst (smeerbaar) | Eiersalade | Krabsalade (industrieel) | Tonijnsalade | Zalmsalade'],

 // Zuivel en ijs
 ['potje','Yoghurt natuur magere | Yoghurt natuur volle | Skyr natuur | Skyr met fruit | Kwark magere | Geitenyoghurt | Griekse yoghurt 0% | Griekse yoghurt vol (10%) | Magere kwark met fruit | Proteine kwark | Proteine yoghurt | Pudding (vanille) | Rijstpap | Volle kwark | Yoghurt Griekse stijl met fruit | Yoghurt naturel (vol) | Proteine pudding (high protein) | Proteine mousse chocolade (high protein) | Panna cotta | Chocomousse Aldi | Amandelyoghurt | Kokosyoghurt | Sojayoghurt natuur | Overnight oats'],
 ['potje 200, eetlepel 15','Cottage cheese'],
 ['plakje 25','Gouda jong | Gouda oud | Cheddar (plak) | Edammer (plak) | Emmentaler (plak) | Havarti | Jong belegen kaas (plak) | Kaasplak 30+ (jong belegen) | Leerdammer (plak) | Maasdammer (plak)'],
 ['bol 125','Mozzarella | Mozzarella light'],
 ['bol','Burrata'],
 ['handvol, eetlepel 15','Geraspte kaas (jong belegen) | Geraspte mozzarella | Vegan geraspte kaas'],
 ['handvol','Kaasblokjes (jong belegen)'],
 ['eetlepel 10','Parmezaan'],
 ['eetlepel 15','Ricotta | Geitenkaas zacht (smeer) | Boursin (kruidenroomkaas) | Kruidenkaas smeer | Roomkaas light (Philadelphia balance) | Roomkaas naturel (Philadelphia) | Smeerkaas naturel | Mascarpone | Creme fraiche | Creme fraiche light | Zure room | Slagroom vloeibaar | Kookroom | Kokosroom | Vegan room (kookroom) | Vegan roomkaas naturel | Vegan smeerkaas'],
 ['bolletje','Roomijs vanille (bolletje) | Schepijs chocolade (bolletje) | Vegan ijs (plantaardig)'],
 ['stuk','Babybel | Magnum (1) | Calippo | Cornetto (ijsje) | Raketje (waterijs) | Tiramisu ijsje'],

 // Groenten en fruit
 ['stuk','Tomaat | Wortel | Ui | Witloof | Maiskolf | Jalapeño | Spaanse peper | Verse rode peper (chili) | Banaan | Appel | Peer | Kiwi | Kiwi goud (Sungold) | Sinaasappel | Mandarijn | Citroen | Perzik | Pruim | Vijgen vers'],
 ['stuk 400','Komkommer'],
 ['stuk 250','Courgette'],
 ['stuk 150','Paprika rood | Paprika geel'],
 ['stuk 140','Avocado'],
 ['stuk 25','Sjalot'],
 ['stuk 15','Lente-ui'],
 ['teentje','Knoflook'],
 ['handvol 30','Sla | Spinazie rauw'],
 ['handvol 25','Rucola | Veldsla'],
 ['handvol, stuk 12','Cherrytomaatjes'],
 ['handvol, stuk 4','Olijven'],
 ['stuk 20','Falafel (3 stuks) | Verse dadels (medjoul)'],
 ['blik 400','Tomatenblokjes uit blik | Tomatenblokjes (blik)'],
 ['blik 240','Kikkererwten (blik), uitgelekt | Kidneybonen (blik), uitgelekt | Zwarte bonen (blik), uitgelekt'],
 ['stuk 210','Grapefruit (pompelmoes)'],
 ['stuk 135','Kaki (sharonfruit)'],
 ['stuk 200','Mango'],
 ['stuk 130','Bloedsinaasappel'],
 ['stuk 60','Limoen'],
 ['stuk 35','Abrikoos (vers)'],
 ['handvol, stuk 15','Aardbeien'],
 ['handvol, stuk 6','Druiven'],
 ['handvol','Kersen'],
 ['handvol 50, bakje fruit 125','Bosbessen | Frambozen | Bramen'],
 ['handvol 50','Diepvries frambozen (ontdooid) | Diepvries zomerfruit (mix, ontdooid)'],
 ['schijf','Watermeloen | Cantaloupemeloen | Galiameloen | Honingmeloen'],
 ['handvol, eetlepel 10','Rozijnen | Gedroogde cranberry\'s'],
 ['handvol','Gedroogde mango | Gemengde zuidvruchten | Bananenchips | Kokoschips'],
 ['stuk 9','Gedroogde dadels'],
 ['stuk 8','Gedroogde abrikozen'],
 ['stuk 10','Gedroogde pruimen'],
 ['potje, eetlepel 15','Appelmoes'],

 // Noten, zaden, vetstof en suiker
 ['handvol','Amandelen | Walnoten | Cashewnoten | Pistache | Hazelnoten | Pecannoten | Macadamia | Gemengde noten | Gezouten pinda\'s | Pinda\'s (ongezouten) | Studentenhaver | Tijgernoten'],
 ['handvol, stuk 4','Paranoten'],
 ['eetlepel, koffielepel 7','Pindakaas'],
 ['eetlepel, koffielepel 5','Pindakaas met stukjes (crunchy) | Pindakaas met stukjes noot (crunchy) | Amandelpasta | Cashewpasta | Hazelnootpasta | Notenpasta hazelnoot (100%) | Notenpasta naturel (amandel/cashew) | Tahin | Chiazaad'],
 ['eetlepel 10','Lijnzaad | Pompoenpitten | Zonnebloempitten | Pijnboompitten | Sesamzaad | Hennepzaad | Maanzaad'],
 ['eetlepel 5','Kokosrasp'],
 ['eetlepel, koffielepel 5','Arachideolie | Bakboter (vloeibaar) | Druivenpitolie | Ghee | Koolzaadolie | Lijnzaadolie | Maïsolie | Sesamolie | Sojaolie | Walnootolie | Wokolie | Zonnebloemolie'],
 ['koffielepel 5, eetlepel 15','Olijfolie | Kokosolie | Boter | Margarine | Halvarine | Plantaardige roomboter (vegan) | Vegan boter (margarine)'],
 ['eetlepel 15, blik 400','Kokosmelk (blik)'],
 ['koffielepel, eetlepel 15','Suiker wit | Bruine suiker'],
 ['koffielepel 5, eetlepel 15','Kokosbloesemsuiker'],
 ['koffielepel','Erythritol | Xylitol | Truffelolie | Creatine monohydraat | Bakpoeder | Zout'],

 // Zoet beleg
 ['eetlepel, koffielepel 5','Honing | Vloeibare honing | Ahornsiroop | Agavesiroop | Appelstroop | Dadelstroop | Rijststroop | Stroop (suikerstroop) | Luikse siroop | Pruimenstroop | Choco (nutella) | Chocopasta hazelnoot (Nutella) | Chocopasta melk | Chocopasta puur | Hazelnootpasta puur (Duo Penotti) | Speculaaspasta | Speculoospasta | Speculoospasta met stukjes (crunchy) | Aardbeienjam (minder suiker) | Abrikozenjam | Bosvruchtenjam | Frambozenjam | Jam (minder suiker) | Kersenjam | Lemon curd | Sinaasappelmarmelade | Sandwichspread (groente) | Sandwichspread kerrie'],
 ['eetlepel','Hagelslag melk | Hagelslag puur | Chocoladevlokken melk | Chocoladevlokken puur | Vruchtenhagel | Muisjes (roze/wit) | Gestampte muisjes'],
 ['plakje','Kokosbrood (plak)'],

 // Sauzen en smaakmakers
 ['eetlepel, koffielepel 5','Mayonaise | Mayo | Vegan mayonaise | Tartaarsaus | Ketchup | Curryketchup | Andalouse saus | Cocktailsaus | Looksaus | BBQ saus | Bickysaus | Chimichurri | Hoisinsaus | Honing-mosterdsaus | Joppiesaus | Ketjap manis | Mango chutney | Oestersaus | Samuraisaus | Sojasaus | Sojasaus zoutarm | Sriracha mayo | Sweet chili saus | Teriyakisaus | Vinaigrette | Dijonmosterd | Gele mosterd | Grove mosterd | Honingmosterd | Appelazijn | Balsamicoazijn | Rode wijnazijn | Witte azijn | Limoensap | Citroensap puur (scheutje) | Harissa | Mierikswortel (geraspt) | Gemberpasta | Gele currypasta | Groene currypasta | Rode currypasta | Misopasta'],
 ['eetlepel 15','Hummus | Tzatziki | Guacamole | Pesto | Pestosaus (groen) | Frietsaus | Cheddar-jalapeno dipsaus | Hollandaisesaus | Pittige tomatensalsa (taco) | Raita | Ranch dressing | Salsa (tomatensalsa) | Satesaus (pindasaus) | Sweet & sour saus | Truffelsaus | Yoghurt-knoflookdressing | Pad thai saus | Currypasta (rood/groen) | Mangochutney | Piccalilly | Champignonroomsaus | Pepersaus | Bearnaise | Zoetzure saus | Hollandaise | Archiducsaus | Bechamelsaus (witte saus) | Currysaus | Dragonsaus | Gorgonzolasaus | Kaassaus | Mosterdsaus | Provencaalse saus | Romige peperroomsaus | Stroganoffsaus | Vleesjus (gravy)'],
 ['koffielepel 5, eetlepel 15','Sambal oelek | Hete chilisaus (sambal-stijl) | Sriracha | Sriracha saus'],
 ['blokje bouillon','Kippenbouillon (blokje) | Runderbouillon (blokje) | Bouillon rund (blokje) | Bouillonblokje'],

 // Soep en dranken
 ['kom','Aardappel-preisoep | Aspergesoep | Aziatische noedelsoep (cup) | Bietensoep (borsjt) | Bisque (kreeftensoep) | Bloemkoolsoep | Bonensoep | Broccolisoep | Bruine bonensoep | Champignonsoep | Courgettesoep | Erwtensoep (blik) | Gazpacho | Goulashsoep (blik) | Groentesoep | Kerriesoep | Kikkererwtensoep | Kippensoep (zak) | Knolselderijsoep | Linzensoep | Maissoep | Minestrone | Misosoep | Mosterdsoep | Paprikasoep | Pho bouillon | Pompoensoep | Ramenbouillon | Ribollita (toscaanse soep) | Selderijsoep | Spinaziesoep | Tom kha (kokossoep) | Tomatencremesoep | Tomatensoep (blik) | Tortillasoep | Uiensoep | Vissoep | Wortel-gembersoep | Wortelsoep'],
 ['mok','Bouillon groente | Bouillon kip | Gemberbouillon | Latte macchiato | Flat white | Chai latte | Matcha latte | Warme chocomelk | Warme chocolademelk'],
 ['mok, kop 150','Koffie zwart | Koffie met melk | Cappuccino | Thee zwart/groen | Rooibosthee | Gemberthee | Verse muntthee'],
 ['beker','IJskoffie (beker) | Frappuccino | Bubble tea | Aardbeienmilkshake | Bananenmilkshake'],
 ['glas','Melk halfvol | Melk volle | Plantaardige melk (haver/amandel) | Chocolademelk (Cecemel) | Sinaasappelsap | Fruitsap (gem) | Bietensap | Groentesap (V8) | Tomatensap | Wortelsap | Roosvicee | Eiernog alcoholvrij (glas)'],
 ['groot glas, glas 200','Magere melk | Halfvolle melk lactosevrij | Karnemelk | Kefir natuur | Drinkyoghurt | Chocomel (250ml) | Milkshake (vanille) | Kokosdrink ongezoet | Rijstdrink ongezoet | Sojadrink chocolade | Sojadrink gezoet | Sojadrink ongezoet | Smoothie (gem) | ACE-sap | Ananassap | Appelsap | Cranberrysap | Druivensap | Granaatappelsap | Grapefruitsap | Multivitaminesap | Perensap | Bitter lemon | Cassis | Ginger ale | Tonic | Rivella | Kombucha | Citroenlimonade (zelfgemaakt) | Diksap aangelengd | Limonadesiroop aangelengd | Ranja | Vlierbloesemsiroop aangelengd'],
 ['glas 200, flesje 500','Water | Spuitwater'],
 ['groot glas, glas 200, flesje 500','Spa blauw (plat water)'],
 ['blikje, glas 200','Cola normaal | Cola zero / Monster Zero | Ice tea (33cl) | Ice tea zero (33cl) | Ice tea green | Sprite / 7up (33cl) | 7Up / Sprite | Fanta orange (33cl) | Sinas (sinaasappellimonade) | Dr Pepper | Spa Fruit'],
 ['blikje','Red Bull (25cl) | Energiedrank zero | Hard seltzer (33cl)'],
 ['flesje','AA drink / Aquarius (50cl) | Crystal Clear | Sportdrank isotoon | Vitaminewater | Actimel | Yakult | Yoghurtdrank probiotica (Yakult) | Skyr drink (proteine) | Eiwitdrank kant-en-klaar (flesje) | Proteine shake RTD (flesje)'],
 ['schep','Eiwitshake (1 schep whey) | Whey protein (1 schep) | Clear whey (1 schep, 25g) | Vegan eiwitpoeder (plantaardig)'],
 ['shake','Eiwitshake (1 schep whey + 250ml melk)'],
 ['capsule','Omega-3 capsule | Ashwagandha capsule'],
 ['tablet','Vit D3 supplement | Magnesium supplement | Zink supplement | Multivitamine'],

 // Alcohol
 ['flesje, pintje 250','Bier pils (33cl)'],
 ['flesje','Bier triple (33cl) | Omer (speciaalbier 33cl) | Hoegaarden (witbier 33cl) | Leffe blond (33cl) | Alcoholvrij bier (33cl) | Bok bier (33cl) | Bruin bier (33cl) | Cider (33cl) | Cider rose / fruitcider (33cl) | Dubbel bier (33cl) | Geuze / lambiek (37,5cl) | IPA bier (33cl) | Karmeliet Tripel (33cl) | Kornuit / pils speciaal (33cl) | Kriek / fruitbier (25cl) | La Chouffe (33cl) | Quadrupel bier (33cl) | Radler (33cl) | Saison bier (33cl) | Sterke alcopop / breezer (27,5cl) | Stout / porter (33cl) | Weizen / witbier (33cl) | Westmalle Tripel (33cl) | Westvleteren / trappist (33cl)'],
 ['glas','Witte wijn (glas) | Rode wijn (glas) | Rose wijn (glas) | Cava/Prosecco (glas) | Cocktail (gem) | Aperol Spritz | Whisky cola | Cuba libre | Dessertwijn (glas) | Gin-tonic | Gluhwein (glas) | Martini / vermouth (glas) | Negroni | Pina colada | Port (glas) | Sangria (glas) | Sherry (glas)'],
 ['groot glas','Wijn (groot glas, 25cl)'],
 ['glaasje','Sterke drank (whisky, gin, vodka) | Baileys | Picon | Advocaat (borrel) | Amaretto (borrel) | Bessenjenever (borrel) | Campari (borrel) | Likeur (zoet, gem) | Limoncello (borrel) | Pastis / ricard (borrel) | Gemberdrank shot'],

 // Snacks en zoet
 ['stuk','Mello cake (1) | Praline (1) | Oliebol | Paaseitje (1 klein) | Rijstwafel naturel (1) | Twix (1) | Bounty (1) | Kinder bueno (1) | Donut | Brownie | Luikse wafel | After Eight (1) | Appelflap | Bamischijf (snack) | Belgische suikerwafel | Berlinerbol | Bitterbal (1) | Cupcake | Eclair | Ferrero Rocher (1) | Frangipane (1) | Gevulde koek | Kaastengel (1) | Kinder chocolade (1 reepje) | Lolly | Mini saucijzenbroodje | Muffin (chocolade) | Roomsoes | Roze koek | Stroopwafel | Toffee (1) | Tompouce | TUC cracker (1)'],
 ['stuk 7','Marshmallows'],
 ['stuk 0.5','Tic Tac (10 stuks)'],
 ['koekje','Liegeoise (1) | Speculoos (1) | Bastogne koek (1) | Bokkenpootje | Chocoladekoek (cookie) | Chocolate chip cookie | Jodenkoek | Kano koek | Liga evergreen (1) | Oreo (1 koekje) | Sultana (1 koekje)'],
 ['stuk taart','Appeltaart (punt) | Carrot cake (punt) | Cheesecake (punt) | Quiche kant-en-klaar (1 punt, 150g)'],
 ['reep','Chocolade melk (reep) | Eiwitreep gemiddeld | Snickers (1) | Mars (1) | KitKat (4-vinger) | Snickers Protein reep | Twix Protein wafel'],
 ['blokje','Pure chocolade (1 vakje) | Pure chocolade zonder toegevoegde suiker (1 vakje)'],
 ['blokje 10','Chocolade puur 70%+ | Lindt chocolade (2 blokjes) | Milka chocolade (2 blokjes)'],
 ['blokje fudge','Fudge (1 blokje)'],
 ['puntje 10','Toblerone (3 punten)'],
 ['rolletje','Mentos (1 rolletje)'],
 ['zakje','M&Ms (zakje 45g) | M&M\'s (zakje) | Maltesers (zakje) | Skittles (zakje)'],
 ['handvol 30','Chips (zoute)'],
 ['handvol','Lays naturel | Naturel chips (handvol) | Chips paprika | Croky chips (handvol) | Doritos (handvol) | Bugles (handvol) | Cheetos (handvol) | Pringles (handvol) | Wokkels (handvol) | Tortillachips (nacho) | Borrelnootjes | Tijgernootjes | Japanse mix | Pinda\'s gezouten | Chocolade kruidnoten | Kaneelkoek (kruidnoten) | Pepernoten | Haribo goudberen | Winegums | Zure gummibeertjes | Drop (zoete)'],

 // Diepvries en kant-en-klaar
 ['stuk 25','Aardappelkroketten oven (5 stuks)'],
 ['stuk','Bicky burger (1 stuk, 110g) | Bladerdeeghapjes / mini quiches (1 stuk, 25g) | Diepvries pannenkoeken (1 stuk, 70g) | Frikandel speciaal (met saus en ui, 1 stuk) | Garnaalkroket (1 stuk, 70g) | Garnalenkroketjes borrel (1 stuk, 25g) | Gehaktbal kant-en-klaar (1 stuk, 80g) | Gehaktschnitzel diepvries (1 stuk, 100g) | Groentekroket (1 stuk, 70g) | Hamburger kant-en-klaar (1 stuk, 90g) | Kaaskroket (1 stuk, 70g) | Kaassouffle (1 stuk, 50g) | Kip cordon bleu diepvries (1 stuk, 130g) | Loempia diepvries (1 stuk, 100g) | Loempia groente (familie-pak, 1 stuk 60g) | Loempia groente groot (1 stuk, 140g) | Maiskolfjes diepvries (1 stuk, 80g) | Mini frikandel (1 stuk, 20g) | Mini kaassouffle (borrel, 1 stuk 18g) | Mini loempia (1 stuk, 25g) | Nasischijf (1 stuk, 100g) | Pizzabaguette (1 stuk, 125g) | Pizzasnack (1 stuk, 40g) | Rosti / aardappelrosti (1 stuk, 75g) | Samosa (1 stuk, 40g) | Saucijzenbroodje diepvries (1 stuk, 90g) | Visburger diepvries (1 stuk, 90g) | Vleeskroket (1 stuk, 70g) | Wrap kant-en-klaar kip (1 stuk)'],
 ['portie','Kant-en-klaar bami goreng (1 portie) | Kant-en-klaar boerenkoolstamppot (1 portie) | Kant-en-klaar chili con carne (1 portie) | Kant-en-klaar curry kip met rijst (1 portie) | Kant-en-klaar hutspot (1 portie) | Kant-en-klaar lasagne bolognese (1 portie) | Kant-en-klaar macaroni (1 portie) | Kant-en-klaar nasi goreng (1 portie) | Kant-en-klaar nasi met sate (1 portie) | Kant-en-klaar ovenschotel (aardappel-gehakt, 1 portie) | Kant-en-klaar spaghetti bolognese (1 portie) | Kant-en-klaar stamppot andijvie (1 portie) | Kant-en-klaar wokmaaltijd kip (1 portie) | Maaltijdsalade caesar (kant-en-klaar) | Maaltijdsalade kip (kant-en-klaar) | Maaltijdsalade pasta (kant-en-klaar) | Visfilet in roomsaus (kant-en-klaar)'],
 ['vel','Nori (vel) | Rijstpapier (vel) | Curry roti (vel)'],

 // Hele gerechten: thuis een bord, op restaurant een portie
 ['bord','Spaghetti bolognese (thuis, 1 bord) | Spaghetti met balletjes in tomatensaus (thuis, 1 bord) | Macaroni met ham en kaas (thuis, 1 bord) | Pasta carbonara (thuis, 1 bord) | Pasta pesto met kip (thuis, 1 bord) | Pasta met zalm en spinazie in roomsaus (thuis, 1 bord) | Pasta met scampi in tomatensaus (thuis, 1 bord) | Chili con carne met rijst (thuis, 1 bord) | Kipcurry met rijst en groenten (thuis, 1 bord) | Wokschotel kip met groenten en noedels (thuis, 1 bord) | Nasi goreng met kip (thuis, 1 bord) | Kipfilet met aardappelen en groenten (thuis, 1 bord) | Biefstuk met aardappelen en groenten (thuis, 1 bord) | Zalm met aardappelen en groenten (thuis, 1 bord) | Witte vis met puree en spinazie (thuis, 1 bord) | Balletjes in tomatensaus met puree (thuis, 1 bord) | Stoofvlees met ovenfrietjes (thuis, 1 bord) | Stoofvlees met puree (thuis, 1 bord) | Wortelstoemp met worst (thuis, 1 bord) | Witloof met ham in kaassaus en puree (thuis, 1 bord) | Ovenschotel gehakt en puree (thuis, 1 bord) | Bloemkool in kaassaus met aardappelen en gehaktbal (thuis, 1 bord) | Aardappelen, groenten en vlees (gemiddeld bord) | Kippenbout met appelmoes en ovenfrietjes (thuis, 1 bord) | Couscous met kip en groenten (thuis, 1 bord) | Risotto met kip en champignons (thuis, 1 bord)'],
 ['kom','Pokebowl met zalm (thuis, 1 kom) | Maaltijdsalade met kip (thuis, 1 kom) | Kwark met fruit en granola (1 kom) | Havermout met melk en banaan (1 kom) | Ramen (kom) | Pho (Vietnamese noedelsoep) | Tom kha kai (Thaise kokossoep) | Tom yum (Thaise soep) | Bibimbap'],
 ['bakje eten','Kip, rijst en broccoli (mealprep, 1 bakje)'],
 ['stuk 180','Wraps met kip en groenten (thuis, 2 wraps)'],
 ['boterham 50','Boterhammen met kaas (2 sneden bruin) | Boterhammen met ham (2 sneden bruin)'],
 ['boterham 40','Boterhammen met choco (2 sneden bruin)'],
 ['pizza','Pizza margherita (resto) | Pizza salami (resto) | Pizza hawaii (resto) | Pizza quattro formaggi (resto) | Pizza salami/pepperoni (resto)'],
 ['stuk','Hamburger op broodje (thuis, zonder friet) | Panini kip | Pittabroodje | Loempia (grote) | Mitraillette | Burrito | Calzone | Club sandwich | Durum (shoarma) | Falafel wrap | Kebab (broodje doner) | Quesadilla (kaas en kip)'],
 ['stuk 70','Bruschetta (2 stuks)'],
 ['stuk 40','Dim sum (gestoomd, 4 stuks)'],
 ['stuk 80','Garnaalkroketten (2 stuks) | Kaaskroketten (2 stuks)'],
 ['stuk 30','Gyoza (6 stuks)'],
 ['stuk 100','Souvlaki (spies, 2 stuks)'],
 ['stuk 110','Taco (rund, 2 stuks)'],
 ['stokje 50','Sate kip (4 stokjes)'],
 ['menu','Hamburger menu (burger + frietjes) | Quick wrap menu'],
 ['portie','Lasagne (gerecht) | Risotto (gerecht) | Cannelloni (gerecht) | Kipcurry (gerecht) | Stoofvlees (gerecht) | Vispannetje (gerecht) | Mosselen (gerecht 1kg) | Griekse salade (resto-portie) | Pasta carbonara (resto) | Pasta bolognese (resto) | Pasta met seafood | Steak frietjes (resto, 200g vlees) | Salade bowl gemiddeld | Chinees (resto, gem) | Tiramisu (resto, 1 portie) | Dame blanche | Pain perdu dessert (resto) | Vol-au-vent (gerecht) | Vol-au-vent met frieten | Vol-au-vent met friet | Nasi goreng (resto) | Bami goreng (resto) | Stoofvlees met frieten (resto) | Stoofvlees met friet (Vlaams) | Mosselen met frieten (1kg) | Croque met soep en sla | Sushi maaltijd (12 stuks) | Babi pangang (met rijst) | Babi pangang schotel | Biryani (kip) | Butter chicken (met rijst) | Caesar salad | Caprese (tomaat mozzarella) | Carpaccio (rund) | Chicken tikka masala (met rijst) | Chili con carne (met rijst) | Cordon bleu met frietjes | Couscous met groenten | Fish and chips | Foe yong hai (met rijst) | Friet met mayonaise (portie) | Groene curry (Thais, met rijst) | Gyrosschotel (met frietjes) | Kapsalon | Moussaka | Nachos met kaas en guacamole | Pad thai | Paella | Pasta arrabiata | Pasta pesto (kip) | Rendang (met rijst) | Rode curry (Thais, met rijst) | Sateschotel (met pindasaus en rijst) | Scampi diabolique (met brood) | Shoarmaschotel (met saus en frietjes) | Spaghetti met balletjes | Tajine (kip met groenten) | Vitello tonnato | Wienerschnitzel met frietjes'],
];

const splits=(s,teken)=>s.split(teken).map(x=>x.trim()).filter(Boolean);

// "eetlepel, koffielepel 5" → [['eetlepel',null],['koffielepel',5]]
export function leesMaten(tekst){
 return splits(tekst,',').map(deel=>{
  const m=deel.match(/^(.*?)(?: (\d+(?:\.\d+)?))?$/);
  return [m[1],m[2]===undefined?null:Number(m[2])];
 });
}

export function maakMaten(items,tabel=MATEN){
 const opNaam=new Map(items.map(i=>[i.name,i])),uit=new Map(),fouten=[];
 for(const [maten,namen] of tabel)for(const naam of splits(namen,'|')){
  const item=opNaam.get(naam);
  if(!item){fouten.push(`"${naam}" staat niet in de voedingslijst`);continue;}
  if(uit.has(naam)){fouten.push(`"${naam}" staat er twee keer`);continue;}
  uit.set(naam,leesMaten(maten).map(([woord,gram])=>{
   if(!Object.hasOwn(WOORDEN,woord)){fouten.push(`"${naam}": onbekende maat "${woord}"`);return null;}
   const [nl,nl_meer,en,en_meer]=WOORDEN[woord];
   return {nl,nl_meer,en,en_meer,g:gram??item.portie.grams};
  }));
 }
 if(fouten.length)throw new Error(`Eerst dit rechtzetten:\n  ${fouten.join('\n  ')}`);
 // In de volgorde van de voedingslijst, zodat een verschil in Git leesbaar blijft.
 return {versie:VERSIE,producten:Object.fromEntries(items.filter(i=>uit.has(i.name)).map(i=>[i.name,uit.get(i.name)]))};
}
export function alsTekst(maten){
 return `{\n "versie":${maten.versie},\n "producten":{\n${Object.entries(maten.producten).map(([naam,m])=>`  ${JSON.stringify(naam)}:${JSON.stringify(m)}`).join(',\n')}\n }\n}\n`;
}

function main(){
 const items=JSON.parse(readFileSync(join(ROOT,'data','voedingsmiddelen.json'),'utf8')).items,maten=maakMaten(items),tekst=alsTekst(maten);
 writeFileSync(UIT_PAD,tekst);
 const alle=Object.values(maten.producten);
 console.log(`${alle.length} van de ${items.length} producten met een gewone maat, ${alle.filter(m=>m.length>1).length} met meer dan één (${Math.round(tekst.length/1024)} kB).`);
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)main();
