// Basisfiguren: één eigen figuur per bewegingsfamilie (een stoot, een sprong, een rek voorover, rollen op een
// foam roller ...), voor oefeningen uit openGym waar geen tekening van hun basisbeweging voor bestaat. Het figuur
// toont de familie, niet de precieze oefening: de oefenlijst zet er daarom altijd een notitie bij
// (scripts/oefeningen-opengym-tekening.mjs). Eigen werk van MDK, zoals de andere figuren met mdk- in de naam.
import {samen,staan,kwart,half,zak,buk,loop,plat,tenen,opTenen,uitval,HEUP,ENKEL,TIL,sprong,aanzet,voorStaan,voorBreed} from './houdingen.mjs';
import {schijf,dumbbellKop,bal,kist,muur,rol,bokszak,zitje,paal,draad,vlak,VOOR,rekstokKop,medbal,slee,bank,dumbbell} from './spullen.mjs';
import {cirkel} from './meetkunde.mjs';

const zij=(a,b,spullen)=>({aanzicht:'zij',poses:[a,b],spullen});
const voor=(a,b,spullen)=>({aanzicht:'voor',poses:[a,b],spullen});
const HANG={r:[-88,-86]};
const LIG={heup:[0,12.5],romp:180,been:{p:[47,ENKEL]}};
const LIG_RECHT={heup:[0,12.5],romp:180,been:{r:[-6,-3],v:78}};
const BUIKLIG={heup:[0,12.5],romp:0,nek:8,been:{r:[181,180],v:-172}};
const VIER={heup:[-22,50],romp:4,nek:16,been:{r:[-90,180],v:-172},arm:{w:[28,3.5],h:0,hand:'open'}};
const ZIT_GROND={heup:[0,12.5],romp:92,been:{r:[1,-1],v:80}};
const STOEL={heup:[0,50],romp:90,been:{r:[1,-89]}};
const stoel=()=>zitje({zit:[-2,46],breed:40,rug:null});
const ZIJ={heup:[0,18],romp:0,beenR:{r:[181,180],voet:'punt'},beenL:{r:[0,0],voet:'punt'},armR:{r:[4,150]}};
const STOK_Y=206,STOK=()=>[vlak([cirkel([2,STOK_Y],3.4)],VOOR)];
const HANGEND={heup:[0,96],romp:90,been:{r:[-86,-92],v:-60},arm:{p:[2,STOK_Y]}};

export const BASIS=Object.freeze({
 // --- rekken en losmaken ---
 'rek-voorover':zij(staan({arm:HANG}),buk(-20,14,4,{arm:{r:[-96,-92]},nek:20})),
 'rek-zijwaarts':voor(voorStaan({armR:{r:[86,90]},armL:{r:[-80,-84]}}),voorStaan({romp:112,armR:{r:[118,128]},armL:{r:[-80,-84]}})),
 'rek-arm':voor(voorStaan({arm:{r:[-80,-84]}}),voorStaan({armR:{r:[176,178]},armL:{r:[-52,40]}})),
 'rek-nek':voor(voorStaan({arm:{r:[-80,-84]}}),voorStaan({nek:-22,armL:{r:[-80,-84]},armR:{p:g=>[g.C[0]+9,g.C[1]+4]}})),
 'rek-zittend':zij(samen(ZIT_GROND,{arm:{r:[-70,-30]}}),samen(ZIT_GROND,{romp:42,nek:14,arm:{r:[-10,-8]}})),
 'rek-liggend':zij(samen(LIG_RECHT,{arm:{r:[-5,-3]}}),samen(LIG_RECHT,{beenV:{r:[112,-30],v:40},arm:{p:[-20,44]}})),
 'rek-knielend':zij({heup:[-4,58],romp:90,beenV:plat(30),beenA:{r:[-100,180],v:-172},arm:HANG},{heup:[8,48],romp:96,beenV:plat(38),beenA:{r:[-124,176],v:-172},arm:{r:[-70,-80]}}),
 'rek-kuit':zij(staan({arm:{p:[52,118]}}),{heup:[14,HEUP-3],romp:74,beenV:plat(34),beenA:plat(-34),arm:{p:[62,118]}},()=>muur(66)),
 'rollen':zij({heup:[0,24],romp:176,been:{r:[-12,-10],v:78},arm:{r:[-60,-20]}},{heup:[14,24],romp:176,been:{r:[-12,-10],v:78},arm:{r:[-60,-20]}},per2(()=>rol([-34,7.5],7.5,VOOR),()=>rol([-12,7.5],7.5,VOOR))),
 'rollen-been':zij({heup:[0,22],romp:118,been:{r:[-4,-2],v:78},arm:{w:[-36,3.5],h:180,hand:'open'}},{heup:[12,22],romp:118,been:{r:[-4,-2],v:78},arm:{w:[-24,3.5],h:180,hand:'open'}},per2(()=>rol([34,7.5],7.5),()=>rol([28,7.5],7.5))),
 'yoga':zij({heup:[0,40],romp:14,nek:12,been:{r:[194,188],v:-80},arm:{w:[47,3.5],h:0,hand:'open'}},{heup:[-14,84],romp:-42,nek:30,been:tenen(-62,-70),arm:{w:[58,3.5],h:0,hand:'open'}}),
 // --- staand, zonder of met licht materiaal ---
 'stoot':zij(kwart({beenV:plat(20),beenA:tenen(-22,-40),arm:{r:[-60,80]}}),kwart({heup:[2,HEUP-13],beenV:plat(20),beenA:tenen(-22,-40),armV:{r:[4,2]},armA:{r:[-60,80]}})),
 'trap':zij(staan({arm:{r:[-60,60]}}),staan({romp:102,beenV:{r:[4,2],v:70},beenA:plat(),arm:{r:[-60,60]}})),
 'sprong':zij(aanzet(),sprong(26)),
 'schouder-rotatie':voor(voorStaan({armR:{r:[-84,2]},armL:{r:[-80,-84]}}),voorStaan({armR:{r:[-84,-176]},armL:{r:[-80,-84]}})),
 'romp-draai':voor(voorBreed(22,{arm:{r:[-30,40]}}),voorBreed(22,{romp:104,armR:{r:[30,60]},armL:{r:[-70,20]}})),
 'been-heffen':zij(staan({arm:{r:[-88,20]}}),staan({beenV:{r:[-28,-36],v:20},beenA:plat(),arm:{r:[-88,20]}})),
 'been-zijwaarts':voor(voorStaan({arm:{r:[-60,-120]}}),voorStaan({romp:86,beenR:{r:[-50,-50]},arm:{r:[-60,-120]}})),
 'druk-vooruit':zij(staan({beenV:plat(18),beenA:tenen(-20,-40),arm:{r:[-150,20]}}),staan({beenV:plat(18),beenA:tenen(-20,-40),arm:{r:[2,0]}})),
 'druk-omhoog':zij(staan({arm:{r:[-62,118]}}),staan({arm:{r:[87,92]}}),g=>dumbbellKop(g.GV)),
 'heffen-voor':zij(staan({arm:HANG}),staan({arm:{r:[2,4]}}),g=>dumbbellKop(g.GV)),
 'heffen-zij':voor(voorStaan({arm:{r:[-80,-84]}}),voorStaan({arm:{r:[2,2]}}),g=>[...dumbbellKop(g.GR),...dumbbellKop(g.GL)]),
 'trekken':zij(kwart({arm:{r:[-10,-6]}}),kwart({arm:{r:[-150,20]}})),
 'buigen-arm':zij(staan({arm:HANG}),staan({arm:{r:[-86,60]}}),g=>dumbbellKop(g.GV)),
 'strekken-arm':zij(staan({arm:{r:[86,-120]}}),staan({arm:{r:[86,88]}}),g=>dumbbellKop(g.GV)),
 'pols':zij(samen(STOEL,{arm:{r:[-40,0]}}),samen(STOEL,{arm:{r:[-40,34]}}),g=>[...stoel(),...dumbbellKop(g.GV)]),
 'tillen':zij(TIL.vloer(),staan({arm:{p:[6,80]}}),g=>schijf(g.GV,16)),
 'dragen':zij(loop(0,{arm:HANG}),loop(1,{arm:HANG}),g=>dumbbellKop(g.GV)),
 'door-de-knieen':zij(staan({arm:{r:[-20,10]}}),half({arm:{r:[-20,10]}})),
 'uitval':zij(staan({arm:HANG}),uitval({arm:HANG})),
 'kuiten':zij(staan({arm:HANG}),opTenen({arm:HANG})),
 'nek':zij(staan({arm:{p:g=>[g.C[0]+10,g.C[1]+2]}}),staan({nek:42,arm:{p:g=>[g.C[0]+10,g.C[1]+2]}})),
 // --- op de grond, zittend ---
 'buik-liggend':zij(samen(LIG,{arm:{p:g=>g.C,b:-1}}),samen(LIG,{krom:36,nek:-6,arm:{p:g=>g.C,b:-1}})),
 'benen-liggend':zij(samen(LIG_RECHT,{arm:{r:[-5,-3]}}),samen(LIG_RECHT,{been:{r:[84,86],v:170},arm:{r:[-5,-3]}})),
 'heup-liggend':zij(samen(LIG,{arm:{r:[-5,-3]}}),{heup:[4,42],romp:158,been:{p:[47,ENKEL]},arm:{r:[-5,-3]}}),
 'rug-op-de-buik':zij(samen(BUIKLIG,{arm:{r:[4,2]}}),samen(BUIKLIG,{romp:20,nek:4,been:{r:[172,170],v:-172},arm:{r:[24,22]}})),
 'zijlig':voor({heup:[0,18],romp:0,beenR:{r:[181,180],voet:'punt'},beenL:{r:[0,0],voet:'punt'},armR:{r:[4,150]}},{heup:[0,18],romp:0,beenR:{r:[181,180],voet:'punt'},beenL:{r:[34,34],voet:'punt'},armR:{r:[4,150]}}),
 'handen-en-knieen':zij(VIER,samen(VIER,{beenV:{r:[176,174],v:-172},armV:{r:[6,4]}})),
 'steunen':zij({heup:[0,40],romp:14,nek:12,been:{r:[194,188],v:-80},arm:{w:[47,3.5],h:0,hand:'open'}},{heup:[0,40],romp:14,nek:12,been:{r:[194,188],v:-80},beenV:{r:[-40,-150],v:-60},arm:{w:[47,3.5],h:0,hand:'open'}}),
 'zittend':zij(samen(STOEL,{arm:HANG}),samen(STOEL,{arm:{r:[2,4]}}),stoel),
 'lopen':zij(loop(0,{armV:{r:[-120,-40]},armA:{r:[-50,30]}}),loop(1,{armA:{r:[-120,-40]},armV:{r:[-50,30]}})),
 // --- aanvulling 27/11/2026: hangen, steunen op de handen, losse gewrichtsbewegingen, houdingen ---
 'hangen':zij(HANGEND,samen(HANGEND,{heup:[0,101]}),STOK),
 'hangen-benen':zij(HANGEND,samen(HANGEND,{heup:[-8,98],romp:96,been:{r:[4,6],v:80}}),STOK),
 'hefboom':zij(HANGEND,{heup:[51,148],romp:180,been:{r:[1,0],v:78},arm:{p:[2,STOK_Y]}},STOK),
 'opzwaai':zij(HANGEND,{heup:[-6,STOK_Y+8],romp:84,been:{r:[-84,-88],v:-60},arm:{p:[2,STOK_Y]}},STOK),
 'planche':zij({heup:[0,40],romp:14,nek:12,been:{r:[194,188],v:-80},arm:{w:[58,3.5],h:0,hand:'open'}},{heup:[0,60],romp:2,nek:14,been:{r:[181,180],v:-172},arm:{w:[38,3.5],h:0,hand:'open'}}),
 'heup-strekken':zij(staan({arm:{r:[-88,20]}}),staan({romp:80,beenA:{r:[-122,-126],v:-150},beenV:plat(),arm:{r:[-88,20]}})),
 'evenwicht':zij(staan({arm:HANG}),staan({beenV:{r:[-38,-112],v:-30},beenA:plat(),arm:{r:[-70,-40]}})),
 'staan':zij(staan({arm:HANG}),staan({romp:92,arm:{r:[-84,-80]}})),
 'armen-omhoog':zij(staan({arm:HANG}),staan({arm:{r:[86,88]}})),
 'armen-achter':zij(staan({romp:82,arm:{r:[-42,-38]}}),staan({romp:82,arm:{r:[-128,-124]}})),
 'armen-spreiden':voor(voorStaan({arm:{p:[4,112]}}),voorStaan({arm:{r:[2,2]}})),
 'armen-w':voor(voorStaan({arm:{r:[62,64]}}),voorStaan({arm:{r:[-28,84]}})),
 'rek-achterover':zij(staan({arm:{p:g=>g.opRomp(6,-11),b:1}}),{heup:[6,HEUP],romp:98,krom:-18,nek:6,been:plat(),arm:{p:g=>g.opRomp(6,-11),b:1}}),
 'rek-spreid':voor(voorBreed(36,{arm:{r:[-60,-120]}}),{heup:[-20,70],romp:84,beenR:{p:[36,ENKEL]},beenL:{p:[-36,ENKEL]},arm:{r:[-60,-120]}}),
 'zittend-been':zij(samen(STOEL,{arm:HANG}),samen(STOEL,{beenV:{r:[1,2],v:80},arm:HANG}),stoel),
 'zittend-voet':zij(samen(STOEL,{arm:HANG}),samen(STOEL,{been:tenen(44,-42),arm:HANG}),stoel),
 'zittend-heup':voor({heup:[0,52],been:{p:[11,ENKEL],len:[0.3,1]},arm:{r:[-80,-84]}},{heup:[0,52],beenL:{p:[11,ENKEL],len:[0.3,1]},beenR:{p:[36,16],len:[0.3,1]},arm:{r:[-80,-84]}},()=>zitje({zit:[0,46],breed:46,rug:null,diepte:1})),
 'zit-grond':zij({heup:[0,12.5],romp:92,been:{r:[42,-62],v:0},arm:{r:[-50,10]}},{heup:[0,12.5],romp:90,been:{r:[42,-62],v:0},arm:{r:[-44,14]}}),
 'rugligging':zij(samen(LIG_RECHT,{arm:{r:[-5,-3]}}),samen(LIG,{arm:{r:[-5,-3]}})),
 'cobra':zij(samen(BUIKLIG,{arm:{w:[46,3.5],h:0,hand:'open'}}),{heup:[0,12.5],romp:6,krom:-52,nek:-8,been:{r:[181,180],v:-172},arm:{w:[40,3.5],h:0,hand:'open'}}),
 'buiklig-been':zij(samen(BUIKLIG,{arm:{r:[4,2]}}),samen(BUIKLIG,{beenV:{r:[181,96],v:176},arm:{r:[4,2]}})),
 'v-zit':zij(samen(LIG_RECHT,{arm:{r:[176,178]}}),{heup:[0,12.5],romp:132,been:{r:[42,42],v:128},arm:{r:[36,38]}}),
 'rug-rol':zij({heup:[0,12.5],romp:112,krom:34,nek:10,been:{r:[62,-78],v:10},arm:{r:[-20,10]}},{heup:[-26,44],romp:212,krom:34,nek:10,been:{r:[152,10],v:100},arm:{r:[120,150]}}),
 'opstaan-liggend':zij(samen(LIG,{armV:{r:[90,90]},armA:{r:[-5,-3]}}),{heup:[0,12.5],romp:122,been:{p:[47,ENKEL]},armV:{r:[90,90]},armA:{w:[-46,3.5],h:180,hand:'open'}},g=>dumbbellKop(g.GV)),
 'tenen-heffen':zij(samen(ZIT_GROND,{been:{r:[1,-1],v:38},arm:{w:[-30,3.5],h:180,hand:'open'}}),samen(ZIT_GROND,{been:{r:[1,-1],v:104},arm:{w:[-30,3.5],h:180,hand:'open'}})),
 'werpen':zij(staan({arm:{r:[98,94]}}),kwart({romp:70,arm:{r:[-52,-48]}}),(g,i)=>medbal(i?[g.GV[0]+10,14]:[g.GV[0],g.GV[1]+12])),
 'slee-duwen':zij({heup:[0,70],romp:28,nek:26,beenV:plat(22),beenA:tenen(-44,-50),arm:{p:[72,47]}},{heup:[0,70],romp:28,nek:26,beenA:plat(22),beenV:tenen(-44,-50),arm:{p:[72,47]}},()=>slee(74)),
 // --- aanvulling na de nalezing: figuren voor de twijfelgevallen ---
 'pullover':zij({heup:[0,52],romp:180,been:{p:[44,ENKEL]},arm:{r:[92,90]}},{heup:[0,52],romp:180,been:{p:[44,ENKEL]},arm:{r:[168,172]}},g=>[...bank({x:-26,lengte:96,hoogte:46}),...dumbbellKop(g.GV)]),
 'zijlig-arm-heffen':voor(samen(ZIJ,{armL:{r:[-50,-60]}}),samen(ZIJ,{armL:{r:[92,90]}})),
 'zijlig-arm-boven':voor(samen(ZIJ,{armL:{r:[4,2]}}),samen(ZIJ,{armL:{r:[172,176]}})),
 'zijlig-arm-buigen':voor(samen(ZIJ,{armL:{r:[4,-80]}}),samen(ZIJ,{armL:{r:[4,150]}})),
 'zijlig-knie':voor(samen(ZIJ,{armL:{r:[4,2]}}),samen(ZIJ,{beenL:{r:[-8,150],voet:'punt'},armL:{r:[10,20]}})),
 'zijlig-romp':voor(samen(ZIJ,{armL:{r:[4,2]}}),samen(ZIJ,{romp:24,armL:{r:[4,2]}})),
 'zijlig-hoofd':voor(samen(ZIJ,{nek:-26,armR:{r:[-60,-20]},armL:{r:[4,2]}}),samen(ZIJ,{nek:30,armR:{r:[-60,-20]},armL:{r:[4,2]}})),
 'ruitenwisser':voor({heup:[0,60],romp:0,beenR:{r:[104,100],voet:'punt'},beenL:{r:[76,80],voet:'punt'},armR:{r:[88,88]},armL:{r:[-92,-92]}},{heup:[0,60],romp:0,beenR:{r:[-76,-80],voet:'punt'},beenL:{r:[-104,-100],voet:'punt'},armR:{r:[88,88]},armL:{r:[-92,-92]}}),
 'rek-triceps':voor(voorStaan({arm:{r:[-80,-84]}}),voorStaan({armR:{r:[80,-70]},armL:{p:g=>[g.SR[0]+5,g.SR[1]+30]}})),
 'rek-steun':zij(staan({arm:{p:[52,100]}}),{heup:[-30,HEUP-4],romp:8,nek:10,been:plat(-22),arm:{p:[52,100]}},()=>paal(56,104)),
 'muur-leunen':zij(staan({arm:{p:[58,142]}}),{heup:[10,HEUP],romp:78,been:plat(-6),arm:{p:[58,142]}},()=>muur(63)),
 'rug-bol':zij(staan({arm:{r:[-30,-20]}}),staan({krom:34,nek:26,arm:{r:[-6,-2]}})),
 'rek-handen-achter':zij(samen(ZIT_GROND,{arm:{r:[-70,-30]}}),samen(ZIT_GROND,{romp:118,krom:-16,arm:{w:[-56,3.5],h:180,hand:'open'}})),
 'bal-achterover':zij(samen(STOEL,{heup:[0,62],arm:HANG}),{heup:[10,50],romp:168,krom:-44,nek:-10,been:{p:[58,ENKEL]},arm:{r:[176,186]}},()=>bal([-12,31],31)),
 'nek-liggend':zij(samen(LIG,{arm:{p:g=>g.C,b:-1}}),samen(LIG,{nek:-34,arm:{p:g=>g.C,b:-1}})),
 'nek-buiklig':zij(samen(BUIKLIG,{nek:-6,arm:{r:[178,180]}}),samen(BUIKLIG,{nek:28,arm:{r:[178,180]}})),
 'hoofd-op-grond':zij({heup:[-30,44],romp:-34,nek:-40,been:{r:[-88,180],v:-172},arm:{w:[44,3.5],h:0,hand:'open'}},{heup:[-34,78],romp:-58,nek:-20,been:tenen(-78,-70),arm:{w:[44,3.5],h:0,hand:'open'}}),
 'hoofdstand':zij({heup:[-34,78],romp:-58,nek:-20,been:tenen(-78,-70),arm:{w:[22,3.5],h:0,hand:'open'}},{heup:[0,76],romp:-90,nek:0,been:{r:[90,90],v:90},arm:{w:[22,3.5],h:0,hand:'open'}}),
 'kraai':zij(zak(60,10,50,{been:tenen(0,-40),arm:{w:[34,3.5],h:0,hand:'open'}}),{heup:[-8,62],romp:14,nek:20,been:{r:[-18,170],v:-170},arm:{w:[34,3.5],h:0,hand:'open'}}),
 'schouder-rotatie-hoog':voor(voorStaan({arm:{r:[2,-88]}}),voorStaan({arm:{r:[2,88]}}),g=>[...dumbbellKop(g.GR),...dumbbellKop(g.GL)]),
 'hand-achter-rug':zij(staan({armV:HANG,armA:{p:[-13,96],b:1}}),staan({armV:HANG,armA:{p:[-13,124],b:1}})),
 'druk-schuin':zij(staan({beenV:plat(18),beenA:tenen(-20,-40),arm:{r:[-150,30]}}),staan({beenV:plat(18),beenA:tenen(-20,-40),arm:{r:[42,40]}})),
 'lig-armen-boven':zij(samen(LIG_RECHT,{arm:{r:[-5,-3]}}),samen(LIG_RECHT,{arm:{r:[176,178]}})),
 'lig-armen-heffen':zij(samen(LIG,{arm:{r:[-5,-3]}}),samen(LIG,{arm:{r:[90,90]}})),
 'lig-trekken':zij(samen(LIG_RECHT,{arm:{r:[-5,-3]}}),samen(LIG_RECHT,{arm:{r:[60,-130],len:[0.7,0.9]}})),
 'knielen-op':zij({heup:[0,20],romp:84,been:{r:[4,180],v:-172},arm:HANG},{heup:[14,49],romp:90,been:{r:[-88,180],v:-172},arm:HANG}),
 'bal-muur':zij(staan({arm:HANG}),kwart({heup:[0,HEUP-16],romp:90,arm:HANG}),(g,i)=>[...muur(-17),...rol([-11,i?124:140],5)]),
 'zit-zijbuiging':voor({heup:[0,16],been:{p:[-12,7],len:[0.8,0.8]},armR:{r:[-70,-110]},armL:{r:[-70,-110]}},{heup:[0,16],romp:114,been:{p:[-12,7],len:[0.8,0.8]},armR:{r:[120,130]},armL:{r:[-70,-100]}}),
 'stoel-rug':zij(samen(STOEL,{arm:{r:[-60,-20]}}),samen(STOEL,{romp:74,krom:48,nek:24,arm:{r:[-70,-40]}}),stoel),
 'heup-cirkel':voor({heup:[-9,HEUP-2],romp:84,been:{p:[16,ENKEL]},arm:{r:[-60,-120]}},{heup:[9,HEUP-2],romp:96,been:{p:[16,ENKEL]},arm:{r:[-60,-120]}}),
 'handen-samen':voor(voorStaan({arm:{r:[-80,-84]}}),voorStaan({arm:{r:[-72,138]}})),
 'halo':voor(voorStaan({arm:{p:[2,124]}}),voorStaan({armR:{r:[64,150]},armL:{r:[64,150]}}),(g,i)=>[...schijfVoor(i?[g.C[0],g.C[1]+16]:[0,124])]),
 'onderarm-draaien':zij(staan({arm:{r:[-86,2]}}),staan({arm:{r:[-86,6]}}),(g,i)=>i?dumbbell(g.GV,90):dumbbellKop(g.GV)),
 'duif':zij({heup:[0,16],romp:82,beenV:{r:[8,-176],v:-178},beenA:{r:[180,180],v:-172},arm:{w:[34,3.5],h:0,hand:'open'}},{heup:[0,16],romp:26,nek:6,beenV:{r:[8,-176],v:-178},beenA:{r:[180,180],v:-172},arm:{r:[14,10]}}),
 'billenloop':zij(samen(ZIT_GROND,{arm:{r:[-40,100]}}),samen(ZIT_GROND,{heup:[12,12.5],romp:98,beenV:{r:[5,-3],v:80},arm:{r:[-40,100]}})),
 // Seal jack (oefening van Workout Guide, waar de overgenomen tekening iets anders toont): benen en armen wijd, dan
 // voeten bij elkaar en de handen voor de borst tegen elkaar.
 'seal-jack':voor(voorBreed(30,{arm:{r:[2,2]}}),voorStaan({arm:{r:[-72,138]}})),
 'rek-pols':zij(staan({arm:{r:[2,4]}}),staan({armV:{w:g=>[g.S[0]+52,g.S[1]+2],h:-80,hand:'open'},armA:{p:g=>[g.S[0]+56,g.S[1]-8]}})),
});
const schijfVoor=c=>[vlak([cirkel(c,9)],VOOR)];
function per2(a,b){return (g,i)=>(i?b:a)();}
