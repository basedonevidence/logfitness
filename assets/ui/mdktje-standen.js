// De standen van het MDK'tje (18/11/2026): wat hij doet in rust, de tussendoortjes, en per scenario de gekozen
// uitwerking uit de animatielijst van 17/11 (de code tussen haakjes verwijst naar die lijst). Zuivere gegevens,
// geen DOM. Een stand is een combinatie van lagen: lijf, ogen, twee armen (houding, beweging, iets in de hand),
// benen, de houding van het hele figuur, en dingen op of boven hem. De tekening staat in mdktje.js.
//  duur     hoe lang een eenmalige animatie speelt voor hij terugkeert naar zijn basis (ms)
//  blijvend true = deze stand kan een basis zijn: hij blijft erin tot er iets anders gebeurt
// Sinds 25/11/2026 heeft elk scenario meer dan één uitwerking (VARIANTEN): hij wisselt ze af, zodat hij niet elke
// keer hetzelfde doet. En op een feestdag speelt hij één keer een eigen animatie (de standen `feest-…`); wat hij
// die dag draagt of bij zich heeft, staat in mdktje-feestdagen.js.
// Sinds 26/11/2026 (vraag van Maxime: "voor elke animatie nog een extra, even hoogwaardig alternatief") staat er
// bij elke stand een tweede: een andere rust, twaalf tussendoortjes erbij, per scenario dubbel zoveel
// uitwerkingen en per feestdag een tweede animatie. De nieuwe staan telkens onder de bestaande.
const neer={houding:'neer',beweging:'hang'},stilNeer={houding:'neer',beweging:'stil'};
export const STANDEN=Object.freeze({
 // De rust: lagen met elk een eigen tempo, zodat het niet als één lusje aanvoelt.
 rust:{blijvend:true,a:{houding:'idle',lijf:'adem',ogen:'leef',armL:{houding:'neer',beweging:'hang',buiten:'i1'},armR:{houding:'neer',beweging:'hang',buiten:'i2'},benen:'tik'}},
 // De kleine figuurtjes bij een antwoord: rustig, zonder regelaar.
 kalm:{blijvend:true,a:{lijf:'adem',ogen:'open',houding:'',armL:stilNeer,armR:stilNeer}},
 wipt:{blijvend:true,a:{lijf:'veer',ogen:'denk',houding:'',armL:stilNeer,armR:stilNeer}},
 // De tweede rust (26/11): andere tempo's, de linkervoet tikt, hij kijkt af en toe omhoog. Beide armen hangen.
 'rust-kijk':{blijvend:true,a:{houding:'idle2',lijf:'adem',ogen:'leef2',armL:{houding:'neer',beweging:'hang',buiten:'i3'},armR:{houding:'neer',beweging:'hang',buiten:'i4'},benen:'tik2'}},
 'kalm-kijk':{blijvend:true,a:{lijf:'adem',ogen:'rechts',houding:'',armL:stilNeer,armR:stilNeer}}, // kijkt naar zijn antwoord
 'wipt-stap':{blijvend:true,a:{lijf:'draaf',ogen:'rol',houding:'',armL:stilNeer,armR:stilNeer,benen:'stap'}}, // trappelt ter plaatse
 // Tussendoortjes in rust (R1 tot R8).
 'tussen-zwaai':{duur:3700,a:{lijf:'adem',ogen:'blij',armL:{houding:'groet'},armR:neer}},
 'tussen-rek':{duur:3500,a:{lijf:'strek',ogen:'toe',armL:{houding:'hoog',beweging:'rek'},armR:{houding:'hoog',beweging:'rek'}}},
 'tussen-speur':{duur:3000,a:{lijf:'adem',ogen:'speur',houding:'speur',armL:neer,armR:neer}},
 'tussen-huppel':{duur:2200,a:{lijf:'spring',ogen:'blij',armL:{houding:'neer',beweging:'zwier'},armR:{houding:'neer',beweging:'zwier'}}},
 'tussen-draai':{duur:2200,a:{lijf:'adem',ogen:'blij',houding:'tol',armL:{houding:'breed',beweging:'stil'},armR:{houding:'breed',beweging:'stil'}}},
 'tussen-schud':{duur:1700,a:{lijf:'veer',ogen:'open',armL:{houding:'neer',beweging:'losschud'},armR:{houding:'neer',beweging:'losschud'}}},
 'tussen-teen':{duur:2400,a:{lijf:'teen',ogen:'omhoog',armL:neer,armR:neer}},
 'tussen-knipoog':{duur:1900,a:{lijf:'knik',ogen:'knipoog',armL:neer,armR:neer}},
 'tussen-curl':{duur:3200,a:{lijf:'adem',ogen:'open',armL:neer,armR:{houding:'tas',beweging:'curl',hand:'halter'}}},
 'tussen-slok':{duur:5200,a:{lijf:'nip',ogen:'nip',houding:'leun',armL:{houding:'tas',beweging:'nip',hand:'shaker'},armR:neer}},
 'tussen-buig':{duur:3000,a:{lijf:'buig',ogen:'blij',armL:neer,armR:neer}},
 'tussen-dans':{duur:2800,a:{lijf:'wieg',ogen:'blij',armL:{houding:'op',beweging:'zwaai'},armR:{houding:'op',beweging:'zwaai'}}},
 // Twaalf tussendoortjes erbij (26/11).
 'tussen-molen':{duur:3200,a:{lijf:'adem',ogen:'open',armL:{houding:'zij',beweging:'molen'},armR:{houding:'zij',beweging:'molen'}}}, // armcirkels
 'tussen-squat':{duur:4400,a:{lijf:'squat',ogen:'open',houding:'',armL:{houding:'zij',beweging:'stil'},armR:{houding:'zij',beweging:'stil'},benen:'squat'}}, // twee squats
 'tussen-hinkel':{duur:3200,a:{lijf:'draaf',ogen:'blij',houding:'',armL:{houding:'breed',beweging:'balans'},armR:{houding:'breed',beweging:'balans'},benen:'hinkel'}}, // hinkelt op één been
 'tussen-touw':{duur:3300,a:{lijf:'spring',ogen:'blij',houding:'',armL:{houding:'tas',beweging:'stil'},armR:{houding:'tas',beweging:'stil'},op:['springtouw']}}, // touwtjespringen
 'tussen-vlinder':{duur:4000,a:{lijf:'adem',ogen:'vlieg',armL:neer,armR:neer,los:['vlinder']}}, // kijkt een vlinder na
 'tussen-jongleer':{duur:4800,a:{lijf:'veer',ogen:'volgbal',armL:{houding:'op',beweging:'werp'},armR:{houding:'op',beweging:'werp'},los:['ballen']}}, // jongleert met drie ballen
 'tussen-geeuw':{duur:3400,a:{lijf:'strek',ogen:'toe',armL:{houding:'wang',beweging:'stil'},armR:neer}}, // geeuwt met de hand voor de mond
 'tussen-salto':{duur:2400,a:{lijf:'adem',ogen:'blij',houding:'salto',armL:{houding:'hoog',beweging:'stil'},armR:{houding:'hoog',beweging:'stil'},benen:''}}, // een salto
 'tussen-fluit':{duur:4200,a:{lijf:'schommel',ogen:'rond',houding:'',armL:neer,armR:neer,los:['noten']}}, // fluit een deuntje
 'tussen-boks':{duur:3200,a:{lijf:'veer',ogen:'open',armL:{houding:'tas',beweging:'boks'},armR:{houding:'tas',beweging:'boks'}}}, // schaduwboksen
 'tussen-duik':{duur:3000,a:{lijf:'duik',ogen:'groot',houding:'',armL:neer,armR:neer}}, // duikt weg en komt weer boven
 'tussen-muziek':{duur:4600,a:{lijf:'bob',ogen:'toe',armL:{houding:'neer',beweging:'zwier'},armR:{houding:'neer',beweging:'zwier'},op:['koptelefoon']}}, // koptelefoon op
 // Het moment van de dag (beginscherm).
 ochtend:{blijvend:true,a:{lijf:'nip',ogen:'nip',houding:'leun',armL:{houding:'tas',beweging:'nip',hand:'mok'},armR:neer}}, // 1a Koffie nippen
 avond:{duur:3500,a:{lijf:'strek',ogen:'toe',armL:{houding:'hoog',beweging:'rek'},armR:neer}}, // 3b Geeuwen en rekken
 laat:{blijvend:true,a:{lijf:'slaap',ogen:'toe',armL:neer,armR:{houding:'geen'},houding:'lig',los:['zzzLig']}}, // 4b Ligt te slapen
 'ochtend-wakker':{blijvend:true,a:{lijf:'adem',ogen:'ontwaak',armL:neer,armR:{houding:'tas',beweging:'hang',hand:'mok'}}}, // 1b Wakker worden
 'avond-kalm':{duur:4800,a:{lijf:'slaap',ogen:'half',armL:neer,armR:neer}}, // 3a Rustig ademen
 'laat-muts':{blijvend:true,a:{lijf:'slaap',ogen:'toe',houding:'dommel',armL:neer,armR:neer,op:['slaapmuts'],los:['zzz']}}, // 4a Slapen met slaapmuts
 'laat-knikkebol':{blijvend:true,a:{lijf:'knikkebol',ogen:'dommel',armL:neer,armR:neer,los:['zzz']}}, // 4c Knikkebollen
 'ochtend-zon':{blijvend:true,a:{lijf:'strek',ogen:'ontwaak',armL:neer,armR:{houding:'hoog',beweging:'rek'},los:['zon']}}, // de zon komt op, hij rekt zich uit
 'ochtend-ontbijt':{blijvend:true,a:{lijf:'adem',ogen:'nip',houding:'',armL:{houding:'tas',beweging:'nip',hand:'lepel'},armR:{houding:'tas',beweging:'hang',hand:'kom'}}}, // lepelt zijn ontbijt
 'avond-maan':{duur:4400,a:{lijf:'teen',ogen:'omhoog',armL:neer,armR:neer,los:['maan']}}, // kijkt naar de maan
 'avond-tanden':{duur:4200,a:{lijf:'adem',ogen:'half',armL:{houding:'wang',beweging:'poets',hand:'tandenborstel'},armR:neer}}, // poetst zijn tanden
 'laat-kussen':{blijvend:true,a:{lijf:'slaap',ogen:'toe',houding:'dommel',armL:{houding:'tas',beweging:'stil',hand:'kussen'},armR:neer,los:['zzz']}}, // dommelt met een kussen onder de arm
 'laat-maan':{blijvend:true,a:{lijf:'slaap',ogen:'toe',houding:'',armL:stilNeer,armR:stilNeer,los:['maan']}}, // slaapt staand onder de maan
 'laat-deken':{blijvend:true,a:{lijf:'slaap',ogen:'toe',armL:{houding:'geen'},armR:{houding:'geen'},houding:'lig',op:['deken'],los:['zzzLig']}}, // ligt onder een deken
 // Wat je net deed (beginscherm).
 checkin:{duur:2500,a:{lijf:'hup',ogen:'blij',armL:neer,armR:neer,los:['vinkje']}}, // 5a Vinkje
 workout:{duur:4800,a:{lijf:'trots',ogen:'blij',armL:{houding:'flex',beweging:'pomp'},armR:{houding:'flex',beweging:'pomp'}}}, // 6a Spierballen
 record:{duur:4400,a:{lijf:'spring',ogen:'blij',houding:'tol',armL:{houding:'hoog',beweging:'juich'},armR:{houding:'hoog',beweging:'juich'},los:['confetti']}}, // 7a Feest
 voeding:{duur:3600,a:{lijf:'adem',ogen:'open',armL:{houding:'op',beweging:'toon',hand:'vork'},armR:neer}}, // 8a Vork omhoog
 doel:{duur:2500,a:{lijf:'trots',ogen:'blij',armL:{houding:'flex',beweging:'pomp'},armR:neer,los:['vinkje']}}, // 9a Vinkje en spierbal
 reeks:{duur:4500,a:{lijf:'trots',ogen:'omhoog',armL:neer,armR:neer,los:['vlam']}}, // 10a Vlammetje
 terug:{duur:3600,a:{lijf:'hup',ogen:'blij',armL:{houding:'op',beweging:'zwaai'},armR:{houding:'op',beweging:'zwaai'}}}, // 11a Blij zwaaien
 feedback:{duur:4500,a:{lijf:'adem',ogen:'open',armL:{houding:'op',beweging:'toon',hand:'briefje'},armR:neer}}, // 12a Briefje omhoog
 rustdag:{duur:4800,a:{lijf:'plat',ogen:'blij',armL:neer,armR:neer}}, // 21a Ingezakt genieten
 'checkin-knik':{duur:3000,a:{lijf:'knik',ogen:'blij',armL:{houding:'op',beweging:'toon'},armR:neer}}, // 5b Tevreden knikken
 'workout-puf':{duur:3800,a:{lijf:'hijg',ogen:'half',armL:neer,armR:neer,op:['zweet']}}, // 6b Uitpuffen
 'workout-curl':{duur:4500,a:{lijf:'adem',ogen:'open',armL:neer,armR:{houding:'tas',beweging:'curl',hand:'halter'}}}, // 6c Halter curlen
 'record-stang':{duur:4200,a:{lijf:'druk',ogen:'blij',armL:{houding:'hoog',beweging:'stil'},armR:{houding:'hoog',beweging:'stil'},op:['stang'],los:['sterren']}}, // 7b Stang boven het hoofd
 'record-dans':{duur:4400,a:{lijf:'wieg',ogen:'blij',armL:{houding:'op',beweging:'zwaai'},armR:{houding:'op',beweging:'zwaai'},los:['sterren']}}, // 7c Dansje
 'voeding-shaker':{duur:3900,a:{lijf:'adem',ogen:'open',armL:neer,armR:{houding:'op',beweging:'schud',hand:'shaker'}}}, // 8b Shaker schudden
 'doel-sterren':{duur:3500,a:{lijf:'hup',ogen:'blij',armL:{houding:'hoog',beweging:'rek'},armR:{houding:'hoog',beweging:'rek'},los:['sterren']}}, // 9b Sterretjes
 'reeks-vuist':{duur:4000,a:{lijf:'hup',ogen:'blij',armL:{houding:'hoog',beweging:'juich'},armR:neer,los:['vlam']}}, // 10b Vlam en vuist
 'terug-veer':{duur:4400,a:{lijf:'spring',ogen:'groot',armL:{houding:'groet'},armR:neer}}, // 11b Opveren
 'feedback-wapper':{duur:3800,a:{lijf:'hup',ogen:'blij',armL:neer,armR:{houding:'op',beweging:'zwaai',hand:'briefje'}}}, // nieuw: wappert met het briefje
 'rustdag-rek':{duur:3500,a:{lijf:'strek',ogen:'toe',armL:{houding:'hoog',beweging:'rek'},armR:{houding:'hoog',beweging:'rek'}}}, // 21b Rustig rekken
 'checkin-klembord':{duur:3400,a:{lijf:'knik',ogen:'blij',armL:{houding:'op',beweging:'toon',hand:'klembord'},armR:neer}}, // vinkt af op een klembord
 'checkin-ster':{duur:2800,a:{lijf:'hup',ogen:'omhoog',armL:neer,armR:neer,los:['sterplop']}}, // krijgt een ster
 'workout-squat':{duur:4400,a:{lijf:'squat',ogen:'open',houding:'',armL:{houding:'hoog',beweging:'stil'},armR:{houding:'hoog',beweging:'stil'},op:['zweetband','stang'],benen:'squat'}}, // squat met de stang boven het hoofd
 'workout-water':{duur:5200,a:{lijf:'nip',ogen:'nip',houding:'leun',armL:{houding:'tas',beweging:'nip',hand:'bidon'},armR:neer,op:['handdoek']}}, // drinkt water, handdoek om
 'workout-jack':{duur:4400,a:{lijf:'spring',ogen:'blij',houding:'',armL:{houding:'zij',beweging:'jack'},armR:{houding:'zij',beweging:'jack'},op:['zweetband']}}, // jumping jacks
 'record-beker':{duur:4400,a:{lijf:'hup',ogen:'ster',armL:{houding:'hoog',beweging:'til',hand:'beker'},armR:{houding:'flex',beweging:'pomp'},los:['sterren']}}, // steekt een beker omhoog
 'record-medaille':{duur:4200,a:{lijf:'trots',ogen:'blij',armL:{houding:'schuin',beweging:'open'},armR:{houding:'schuin',beweging:'open'},op:['medaille'],los:['confetti']}}, // medaille om
 'record-podium':{duur:4400,a:{lijf:'hup',ogen:'blij',houding:'podium',armL:{houding:'hoog',beweging:'juich'},armR:{houding:'hoog',beweging:'juich'},los:['podium','sterren']}}, // op het podium
 'voeding-banaan':{duur:4200,a:{lijf:'knik',ogen:'blij',armL:{houding:'wang',beweging:'hap',hand:'banaan'},armR:neer}}, // eet een banaan
 'voeding-bord':{duur:3800,a:{lijf:'hup',ogen:'blij',armL:{houding:'tas',beweging:'stil',hand:'bord'},armR:{houding:'op',beweging:'toon',hand:'vork'}}}, // bord in de ene hand, vork in de andere
 'doel-ring':{duur:3500,a:{lijf:'trots',ogen:'omhoog',armL:neer,armR:neer,los:['ring']}}, // de ring loopt vol
 'doel-roos':{duur:3600,a:{lijf:'hup',ogen:'blij',armL:neer,armR:{houding:'hoog',beweging:'juich'},los:['roos']}}, // pijl in de roos
 'reeks-kalender':{duur:4000,a:{lijf:'knik',ogen:'blij',armL:neer,armR:{houding:'op',beweging:'toon',hand:'kalender'}}}, // kalenderblad met vinkjes
 'reeks-vlammen':{duur:4200,a:{lijf:'trots',ogen:'omhoog',armL:{houding:'flex',beweging:'pomp'},armR:{houding:'flex',beweging:'pomp'},los:['vlammen']}}, // drie vlammetjes gaan één voor één aan
 'terug-armen':{duur:3800,a:{lijf:'hup',ogen:'blij',armL:{houding:'breed',beweging:'omhels'},armR:{houding:'breed',beweging:'omhels'}}}, // open armen
 'terug-huppel':{duur:4000,a:{lijf:'schommel',ogen:'blij',houding:'',armL:{houding:'neer',beweging:'zwier'},armR:{houding:'op',beweging:'wuif'},benen:'stap'}}, // huppelt en wuift
 'feedback-envelop':{duur:4200,a:{lijf:'hup',ogen:'groot',armL:neer,armR:{houding:'op',beweging:'toon',hand:'envelop'}}}, // er is post
 'feedback-lees':{duur:4600,a:{lijf:'meeknik',ogen:'lees',houding:'',armL:{houding:'tas',beweging:'stil',hand:'briefje'},armR:neer}}, // leest het briefje en knikt
 'rustdag-lig':{duur:5000,a:{lijf:'slaap',ogen:'blij',armL:neer,armR:{houding:'geen'},houding:'lig'}}, // ligt even languit
 'rustdag-adem':{duur:4800,a:{lijf:'zucht',ogen:'toe',houding:'',armL:{houding:'schuin',beweging:'ademarm'},armR:{houding:'schuin',beweging:'ademarm'}}}, // diep in- en uitademen
 // In het gesprek (chat).
 groet:{duur:3700,a:{lijf:'adem',ogen:'open',armL:{houding:'groet'},armR:neer}}, // 13b Zwaait bij het openen
 typen:{blijvend:true,a:{lijf:'adem',ogen:'volg',armL:neer,armR:neer}}, // 14a Leest mee
 denkt:{blijvend:true,a:{lijf:'adem',ogen:'peins',armL:neer,armR:neer,los:['bolletjes']}}, // 15b Bolletjes
 antwoord:{duur:3200,a:{lijf:'praat',ogen:'open',armL:{houding:'op',beweging:'gebaar'},armR:neer}}, // 16a Praten met gebaar
 voorstel:{duur:2600,a:{lijf:'hup',ogen:'groot',armL:{houding:'hoog',beweging:'stil'},armR:neer,los:['lamp']}}, // 17a Lampje
 toegepast:{duur:2500,a:{lijf:'spring',ogen:'blij',armL:{houding:'hoog',beweging:'juich'},armR:{houding:'hoog',beweging:'juich'},los:['vinkje']}}, // 18a Vinkje en sprong
 storing:{duur:3200,a:{lijf:'adem',ogen:'rond',armL:{houding:'breed',beweging:'ophaal'},armR:{houding:'breed',beweging:'ophaal'}}}, // 19a Schouders ophalen
 'groet-knipoog':{duur:3000,a:{lijf:'knik',ogen:'knipoog',armL:neer,armR:{houding:'op',beweging:'wuif'}}}, // nieuw: knipoog en een korte wuif
 'typen-notitie':{blijvend:true,a:{lijf:'adem',ogen:'volg',armL:neer,armR:{houding:'tas',beweging:'hang',hand:'briefje'}}}, // nieuw: leest mee met een briefje in de hand
 'denkt-wip':{blijvend:true,a:{lijf:'veer',ogen:'denk',armL:neer,armR:neer}}, // 15a Ogen wippen
 'antwoord-beide':{duur:3200,a:{lijf:'praat',ogen:'open',armL:{houding:'op',beweging:'gebaar'},armR:{houding:'op',beweging:'gebaar'}}}, // nieuw: gebaart met beide armen
 'antwoord-knik':{duur:3000,a:{lijf:'knik',ogen:'blij',armL:neer,armR:{houding:'op',beweging:'toon'}}}, // nieuw: knikt met een arm omhoog
 'voorstel-kaart':{duur:3200,a:{lijf:'adem',ogen:'open',armL:neer,armR:{houding:'op',beweging:'toon',hand:'briefje'}}}, // 17b Kaartje tonen
 'voorstel-wijs':{duur:3200,a:{lijf:'adem',ogen:'rechts',armL:neer,armR:{houding:'zij',beweging:'wijs'}}}, // 17c Wijst naar de knop
 'toegepast-buig':{duur:3000,a:{lijf:'buig',ogen:'blij',armL:neer,armR:neer}}, // 18b Buiging
 'storing-signaal':{duur:3600,a:{lijf:'adem',ogen:'omhoog',armL:neer,armR:neer,los:['wifi']}}, // 19b Zoekt signaal
 'groet-hup':{duur:3200,a:{lijf:'hup',ogen:'groot',armL:neer,armR:{houding:'hoog',beweging:'juich'}}}, // springt op en zwaait hoog
 'groet-piep':{duur:3400,a:{lijf:'adem',ogen:'rechts',houding:'piep',armL:{houding:'op',beweging:'wuif'},armR:neer}}, // leunt opzij en wuift
 'typen-pen':{blijvend:true,a:{lijf:'adem',ogen:'volg',armL:neer,armR:{houding:'tas',beweging:'stil',hand:'blok'}}}, // schrijft mee op een blok
 'typen-knik':{blijvend:true,a:{lijf:'meeknik',ogen:'volg',houding:'',armL:neer,armR:neer}}, // leest mee en knikt af en toe
 'denkt-wolk':{blijvend:true,a:{lijf:'adem',ogen:'peins',armL:{houding:'wang',beweging:'tikkin'},armR:neer,los:['wolk']}}, // hand aan de kin, denkwolkje
 'denkt-tik':{blijvend:true,a:{lijf:'adem',ogen:'rol',armL:neer,armR:neer,benen:'snel'}}, // tikt met zijn voet, de ogen draaien
 'antwoord-ballon':{duur:3400,a:{lijf:'praat',ogen:'open',armL:neer,armR:{houding:'op',beweging:'gebaar'},los:['tekstballon']}}, // tekstballon
 'antwoord-open':{duur:3200,a:{lijf:'praat',ogen:'blij',armL:{houding:'schuin',beweging:'open'},armR:{houding:'schuin',beweging:'open'}}}, // legt uit met open handen
 'antwoord-boek':{duur:3600,a:{lijf:'praat',ogen:'omlaag',armL:{houding:'tas',beweging:'stil',hand:'boek'},armR:{houding:'op',beweging:'gebaar'}}}, // leest voor uit een boekje
 'voorstel-uitroep':{duur:2800,a:{lijf:'hup',ogen:'groot',armL:neer,armR:{houding:'hoog',beweging:'stil'},los:['uitroep']}}, // uitroepteken
 'voorstel-tada':{duur:3200,a:{lijf:'hup',ogen:'ster',armL:{houding:'breed',beweging:'omhels'},armR:{houding:'breed',beweging:'omhels'},los:['sterren']}}, // tadaa, met sterren in de ogen
 'voorstel-noteer':{duur:3400,a:{lijf:'knik',ogen:'links',armL:{houding:'op',beweging:'stil',hand:'blok'},armR:neer}}, // schrijft het voorstel op zijn blok
 'toegepast-klap':{duur:2800,a:{lijf:'hup',ogen:'blij',armL:{houding:'klap',beweging:'klap'},armR:{houding:'klap',beweging:'klap'}}}, // klapt boven zijn hoofd
 'toegepast-ok':{duur:2800,a:{lijf:'knik',ogen:'blij',armL:{houding:'boven',beweging:'stil'},armR:{houding:'boven',beweging:'stil'}}}, // armen in een O boven het hoofd
 'storing-stekker':{duur:3600,a:{lijf:'adem',ogen:'links',armL:{houding:'op',beweging:'stil',hand:'stekker'},armR:{houding:'breed',beweging:'ophaal'}}}, // de stekker is eruit
 'storing-sleutel':{duur:3800,a:{lijf:'veer',ogen:'omhoog',armL:neer,armR:{houding:'op',beweging:'schud',hand:'sleutel'},los:['tandwiel']}}, // even sleutelen
 // Feestdagen: één keer per dag op het beginscherm. Rustige dagen (Allerheiligen, Wapenstilstand) zonder sprongen.
 'feest-nieuwjaar':{duur:4400,a:{lijf:'spring',ogen:'blij',armL:{houding:'hoog',beweging:'juich'},armR:{houding:'hoog',beweging:'juich'},los:['vuurwerk']}},
 'feest-driekoningen':{duur:3600,a:{lijf:'trots',ogen:'blij',armL:neer,armR:neer,los:['sterren']}},
 'feest-valentijn':{duur:4200,a:{lijf:'adem',ogen:'blij',armL:{houding:'op',beweging:'toon',hand:'hart'},armR:neer,los:['hartjes']}},
 'feest-carnaval':{duur:4400,a:{lijf:'wieg',ogen:'blij',armL:{houding:'op',beweging:'zwaai'},armR:{houding:'op',beweging:'zwaai'},los:['confetti']}},
 'feest-pasen':{duur:3800,a:{lijf:'hup',ogen:'blij',armL:{houding:'op',beweging:'toon',hand:'ei'},armR:neer}},
 'feest-mei':{duur:3800,a:{lijf:'adem',ogen:'blij',armL:{houding:'op',beweging:'toon',hand:'klokje'},armR:neer}},
 'feest-moederdag':{duur:4000,a:{lijf:'adem',ogen:'blij',armL:{houding:'op',beweging:'toon',hand:'bloem'},armR:neer,los:['hartjes']}},
 'feest-hemelvaart':{duur:3600,a:{lijf:'teen',ogen:'omhoog',armL:{houding:'hoog',beweging:'rek'},armR:neer}},
 'feest-pinksteren':{duur:3400,a:{lijf:'knik',ogen:'open',armL:neer,armR:{houding:'op',beweging:'wuif'}}},
 'feest-vaderdag':{duur:4000,a:{lijf:'hup',ogen:'blij',armL:{houding:'op',beweging:'toon',hand:'cadeau'},armR:neer,los:['hartjes']}},
 'feest-nationaal':{duur:4200,a:{lijf:'hup',ogen:'blij',armL:neer,armR:{houding:'op',beweging:'zwaai'}}},
 'feest-zomer':{duur:5200,a:{lijf:'nip',ogen:'nip',houding:'leun',armL:{houding:'tas',beweging:'nip',hand:'ijsje'},armR:neer}},
 'feest-halloween':{duur:4000,a:{lijf:'veer',ogen:'groot',armL:{houding:'tas',beweging:'hang',hand:'pompoen'},armR:{houding:'hoog',beweging:'juich'}}},
 'feest-stil':{duur:4000,a:{lijf:'adem',ogen:'omlaag',houding:'',armL:stilNeer,armR:stilNeer}},
 'feest-sinterklaas':{duur:3800,a:{lijf:'hup',ogen:'blij',armL:{houding:'op',beweging:'toon',hand:'cadeau'},armR:neer}},
 'feest-kerst':{duur:4400,a:{lijf:'wieg',ogen:'blij',armL:{houding:'op',beweging:'toon',hand:'cadeau'},armR:{houding:'op',beweging:'zwaai'},los:['sterren']}},
 // De tweede animatie per feestdag (26/11); welke van de twee speelt, kiest mdktje-feestdagen.js op de datum.
 'feest-nieuwjaar-sterretje':{duur:4400,a:{lijf:'wieg',ogen:'blij',armL:{houding:'op',beweging:'toon',hand:'sterretje'},armR:{houding:'op',beweging:'wuif'},los:['sterren']}},
 'feest-driekoningen-ster':{duur:4200,a:{lijf:'praat',ogen:'blij',armL:{houding:'op',beweging:'toon',hand:'sterstok'},armR:neer,los:['noten']}},
 'feest-valentijn-armen':{duur:4000,a:{lijf:'hup',ogen:'blij',armL:{houding:'lus',beweging:'stil'},armR:{houding:'lus',beweging:'stil'},los:['hartjes']}},
 'feest-carnaval-toeter':{duur:4400,a:{lijf:'schommel',ogen:'blij',houding:'',armL:{houding:'op',beweging:'toon',hand:'toeter'},armR:{houding:'op',beweging:'zwaai'},los:['slingers']}},
 'feest-pasen-mand':{duur:4000,a:{lijf:'draaf',ogen:'blij',armL:{houding:'neer',beweging:'zwier'},armR:{houding:'tas',beweging:'stil',hand:'mand'},benen:'stap'}},
 'feest-mei-ruik':{duur:5200,a:{lijf:'nip',ogen:'nip',houding:'leun',armL:{houding:'tas',beweging:'nip',hand:'klokje'},armR:neer}},
 'feest-moederdag-boeket':{duur:4000,a:{lijf:'buig',ogen:'blij',armL:{houding:'op',beweging:'toon',hand:'boeket'},armR:neer,los:['hartjes']}},
 'feest-hemelvaart-zweef':{duur:3800,a:{lijf:'zweef',ogen:'omhoog',houding:'',armL:{houding:'zij',beweging:'stil'},armR:neer,benen:'bengel'}},
 'feest-pinksteren-vlieger':{duur:4200,a:{lijf:'adem',ogen:'omhoog',armL:{houding:'op',beweging:'stil'},armR:neer,los:['vlieger']}},
 'feest-vaderdag-das':{duur:4000,a:{lijf:'trots',ogen:'blij',armL:{houding:'flex',beweging:'pomp'},armR:neer,op:['das'],los:['hartjes']}},
 'feest-nationaal-vlaggetje':{duur:4200,a:{lijf:'hup',ogen:'blij',armL:neer,armR:{houding:'op',beweging:'toon',hand:'vlaggetje'}}},
 'feest-zomer-bal':{duur:4400,a:{lijf:'veer',ogen:'omhoog',armL:{houding:'breed',beweging:'stil'},armR:{houding:'breed',beweging:'stil'},los:['strandbal']}},
 'feest-halloween-spook':{duur:4000,a:{lijf:'tril',ogen:'groot',houding:'',armL:{houding:'op',beweging:'stil'},armR:{houding:'op',beweging:'stil'},los:['spook']}},
 'feest-stil-neig':{duur:4000,a:{lijf:'neig',ogen:'toe',houding:'',armL:stilNeer,armR:stilNeer}},
 'feest-sinterklaas-strooi':{duur:4000,a:{lijf:'hup',ogen:'blij',armL:neer,armR:{houding:'op',beweging:'strooi'},los:['pepernoten']}},
 'feest-kerst-bel':{duur:4400,a:{lijf:'wieg',ogen:'blij',armL:{houding:'op',beweging:'schud',hand:'bel'},armR:neer,los:['noten']}},
});
// Per scenario de uitwerkingen die hij afwisselt. De eerste is die van 18/11; een scenario dat hier niet staat,
// heeft er één. Een scenario kan alleen een basis zijn als al zijn uitwerkingen blijvend zijn. De rust heeft er
// twee: welke het is, kiest een figuur één keer en houdt het dan vast zolang het in de pagina staat.
export const VARIANTEN=Object.freeze({
 rust:['rust','rust-kijk'],
 ochtend:['ochtend','ochtend-wakker','ochtend-zon','ochtend-ontbijt'],avond:['avond','avond-kalm','avond-maan','avond-tanden'],
 laat:['laat','laat-muts','laat-knikkebol','laat-kussen','laat-maan','laat-deken'],
 checkin:['checkin','checkin-knik','checkin-klembord','checkin-ster'],workout:['workout','workout-puf','workout-curl','workout-squat','workout-water','workout-jack'],
 record:['record','record-stang','record-dans','record-beker','record-medaille','record-podium'],
 voeding:['voeding','voeding-shaker','voeding-banaan','voeding-bord'],doel:['doel','doel-sterren','doel-ring','doel-roos'],
 reeks:['reeks','reeks-vuist','reeks-kalender','reeks-vlammen'],terug:['terug','terug-veer','terug-armen','terug-huppel'],
 feedback:['feedback','feedback-wapper','feedback-envelop','feedback-lees'],rustdag:['rustdag','rustdag-rek','rustdag-lig','rustdag-adem'],
 groet:['groet','groet-knipoog','groet-hup','groet-piep'],typen:['typen','typen-notitie','typen-pen','typen-knik'],denkt:['denkt','denkt-wip','denkt-wolk','denkt-tik'],
 antwoord:['antwoord','antwoord-beide','antwoord-knik','antwoord-ballon','antwoord-open','antwoord-boek'],
 voorstel:['voorstel','voorstel-kaart','voorstel-wijs','voorstel-uitroep','voorstel-tada','voorstel-noteer'],
 toegepast:['toegepast','toegepast-buig','toegepast-klap','toegepast-ok'],storing:['storing','storing-signaal','storing-stekker','storing-sleutel'],
});
// In rust kiest hij om de paar seconden willekeurig een van deze, en keert dan terug.
export const TUSSENDOOR=Object.freeze(Object.keys(STANDEN).filter(naam=>naam.startsWith('tussen-')));
// Hoe lang hij in rust wacht voor het volgende tussendoortje: tussen 4 en 7,5 seconden.
export const TUSSEN_WACHT=Object.freeze({min:4000,extra:3500});
export const OVERGANG_MS=460;
export const isStand=naam=>typeof naam==='string'&&Object.hasOwn(STANDEN,naam);
// De uitwerkingen van een scenario; voor een gewone stand is dat de stand zelf.
export const variantenVan=naam=>!isStand(naam)?[]:Object.hasOwn(VARIANTEN,naam)?VARIANTEN[naam]:[naam];
// De kleine figuurtjes bij een antwoord wisselen ook af: het hoeveelste antwoord bepaalt welke van de twee.
export const KLEIN=Object.freeze({kalm:['kalm','kalm-kijk'],wipt:['wipt','wipt-stap']});
export const kleinStand=(soort,nr=0)=>{const lijst=KLEIN[soort]||KLEIN.kalm;return lijst[Math.abs(Math.trunc(Number(nr)||0))%lijst.length];};
export const isBasis=naam=>isStand(naam)&&variantenVan(naam).every(v=>STANDEN[v].blijvend===true);
