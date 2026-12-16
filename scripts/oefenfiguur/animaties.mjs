// Eigen figuren in beweging voor de tekeningen van Workout Guide: per tekening een figuur van MDK met dezelfde
// beweging (begin- en eindhouding), zodat ook die oefeningen een animatie krijgen zonder een lijn van Workout Guide.
// De sleutel is de naam van de tekening in data/exercise-art/ (het veld art van een oefening). Het figuur toont de
// beweging, niet elk detail van de tekening: van opzij ('zij') of van voren ('voor'), met eenvoudig materiaal.
//
// Een tekening die dezelfde beweging toont als een andere, krijgt hetzelfde figuur (zie ZELFDE onderaan).
import {samen,staan,kwart,half,diep,diepRechtop,zak,buk,loop,plat,tenen,opTenen,uitval,split,HEUP,ENKEL,NEK,achterNek,voorStaan,voorBreed,voorHurk,TIL,RACK,RACK_LAAG,BOVEN} from './houdingen.mjs';
import {halterVoor,plaatOpKant,trap,schijf,dumbbell,dumbbellKop,kettlebell,plaat,bal,bank,schuineBank,kist,paal,toren,katrolPunt,rekstok,rekstokKop,brug,smith,zitje,kussen,rol,muur,elastiek,draad,vlak,kring,TUSSEN,VOOR,ACHTER} from './spullen.mjs';
import {cirkel,rechthoek,balk,stap} from './meetkunde.mjs';
import {BASIS} from './basis.mjs';

const zij=(a,b,spullen)=>({aanzicht:'zij',poses:[a,b],spullen});
const voor=(a,b,spullen)=>({aanzicht:'voor',poses:[a,b],spullen});
const alles=(...delen)=>(g,i,pose,t)=>delen.flatMap(d=>typeof d==='function'?d(g,i,pose,t):d);
const per=(a,b)=>(g,i,pose,t)=>(i?b:a)(g,i,pose,t);

// --- houdingen ------------------------------------------------------------------------------------------------------
const HANG={r:[-91,-88]};
const BANK_H=44;
const OPBANK={heup:[0,BANK_H+12.5],romp:180,been:{p:[46,ENKEL]}};
const LIG={heup:[0,12.5],romp:180,been:{p:[47,ENKEL]}};               // op de rug, knieën gebogen
const LIG_RECHT={heup:[0,12.5],romp:180,been:{r:[-6,-3],v:78}};        // op de rug, benen gestrekt
const BUIKLIG={heup:[0,12.5],romp:0,nek:8,been:{r:[181,180],v:-172}};
const ZIT_GROND={heup:[0,12.5],romp:92,been:{r:[1,-1],v:80}};
const STOEL={heup:[0,50],romp:90,been:{r:[1,-89]}};
const stoel=(x=-2)=>()=>zitje({zit:[x,46],breed:40,rug:null});
// Steunen op handen en tenen: de polsen en de enkels blijven op hun plaats.
const POLS=[47,3.5],ENKELS={p:[-82.8,23.8],v:-80};
const PLANK={heup:[0,45],romp:14,nek:12,been:ENKELS,arm:{w:POLS,h:0,hand:'open'}};
const PLANK_LAAG={heup:[2,27],romp:4,nek:14,been:ENKELS,arm:{w:POLS,h:0,hand:'open'}};
// Op handen en knieën.
const VIER={heup:[-22,50],romp:4,nek:16,been:{r:[-90,180],v:-172},arm:{w:[28,3.5],h:0,hand:'open'}};
// Knielen met de knie op één plaats (K = [0, 7]): de dij draait rond de knie, het scheenbeen ligt plat naar achter.
const kniel=(dij,extra={})=>samen({heup:[-43*Math.cos(dij*Math.PI/180),7-43*Math.sin(dij*Math.PI/180)],romp:90,been:{r:[dij,180],v:-172}},extra);
// Hangen aan een stang.
const STOK_Y=206,STOK=()=>[vlak([cirkel([2,STOK_Y],3.4)],VOOR)];
const HANGEND={heup:[0,96],romp:90,been:{r:[-86,-92],v:-60},arm:{p:[2,STOK_Y]}};
const OPGETROKKEN=samen(HANGEND,{heup:[-4,142],romp:92,nek:-6,been:{r:[-96,-120],v:-70}});
// Van voren: armen naast het lichaam, en een druk boven het hoofd.
const V_HANG={r:[-80,-84]},V_REK={r:[-12,92]},V_HOOG={r:[76,86]};

// --- materiaal ------------------------------------------------------------------------------------------------------
const db=g=>dumbbellKop(g.GV);
const db2=g=>[...dumbbellKop(g.GA,{diepte:ACHTER}),...dumbbellKop(g.GV)];
const dbVoor=g=>[...dumbbellKop(g.GR),...dumbbellKop(g.GL)];
const stang=g=>schijf(g.GV);
const eenBank=(x=-28,lengte=122)=>()=>bank({x,lengte});
const band=(...punten)=>g=>elastiek(punten.map(p=>typeof p==='function'?p(g):p));
const kabel=(x,y,kant=1)=>g=>[...toren(x,{katrol:y,kant}),...elastiek([g.GV,katrolPunt(x,y,kant)])];
const wiel=(x,y,r)=>()=>[vlak([cirkel([x,y],r)],ACHTER,[kring([x,y],r*0.2)])];

const A={
 'ab-mat-sit-up':zij(samen(LIG,{arm:{r:[176,178]}}),{heup:[0,12.5],romp:104,been:{p:[47,ENKEL]},arm:{r:[24,28]}}),
 'ab-wheel':zij(kniel(-90,{romp:44,nek:22,arm:{p:[26,9]}}),kniel(-150,{romp:8,nek:16,arm:{p:[104,9]}}),g=>schijf([g.GV[0],9],9,VOOR)),
 'active-hang':BASIS.hangen,
 'arm-circles':voor(voorStaan({arm:{r:[-10,-10]}}),voorStaan({arm:{r:[16,16]}})),
 'arnold-press':voor(voorStaan({arm:{r:[-76,104],len:[0.7,1]}}),voorStaan({arm:V_HOOG}),dbVoor),
 'assault-bike':zij(samen(STOEL,{heup:[-4,78],romp:80,beenV:{p:[26,28]},beenA:{p:[6,8]},armV:{p:[44,104]},armA:{p:[30,90]}}),samen(STOEL,{heup:[-4,78],romp:80,beenV:{p:[6,8]},beenA:{p:[26,28]},armV:{p:[30,90]},armA:{p:[44,104]}}),alles(()=>zitje({zit:[-6,74],breed:26,rug:null}),wiel(30,30,30))),
 'assisted-dip':zij(samen(STOEL,{arm:{r:[-122,-6]}}),samen(STOEL,{arm:{r:[-96,-92]}}),alles(stoel(),g=>dumbbellKop(g.GV,{r:4})) ),
 'assisted-pistol-squat':zij(staan({beenA:{r:[-60,-80],v:20},beenV:plat(),arm:{p:[44,96]}}),zak(54,16,62,{beenV:plat(),beenA:{r:[2,-2],v:80},arm:{p:[44,96]}}),()=>paal(48,100)),
 'pull-up':zij(HANGEND,OPGETROKKEN,STOK),
 'back-extension':zij({heup:[0,92],romp:-66,nek:30,been:{r:[-136,-136],v:-60},arm:{p:g=>g.opRomp(40,14),b:-1}},{heup:[0,92],romp:42,nek:4,been:{r:[-136,-136],v:-60},arm:{p:g=>g.opRomp(40,14),b:-1}},()=>[vlak([balk([-66,18],[6,88],9,3)],2)]),
 'band-pull-apart':voor(voorStaan({arm:{r:[2,2],len:[0.36,0.36]}}),voorStaan({arm:{r:[2,2]}}),g=>elastiek([g.GR,g.GL])),
 'banded-clamshell':voor({heup:[0,18],romp:0,beenR:{r:[181,181],len:[0.5,0.9],voet:'punt'},beenL:{r:[181,181],len:[0.5,0.9],voet:'punt'},armR:{r:[4,150]}},{heup:[0,18],romp:0,beenR:{r:[181,181],len:[0.5,0.9],voet:'punt'},beenL:{r:[128,172],len:[0.65,0.9],voet:'punt'},armR:{r:[4,150]}},g=>elastiek([g.KR,g.KL])),
 'banded-dead-bug':zij(samen(LIG,{been:{r:[90,-2],v:80},arm:{r:[90,90]}}),samen(LIG,{beenV:{r:[-4,-2],v:80},beenA:{r:[90,-2],v:80},armV:{r:[174,176]},armA:{r:[90,90]}})),
 'banded-donkey-kick':zij(VIER,samen(VIER,{beenV:{r:[140,-130],v:-150}})),
 'banded-face-pull':zij(staan({arm:{r:[0,0]}}),staan({arm:{r:[10,120],len:[0.8,1]}}),kabel(78,150,-1)),
 'banded-fire-hydrant':zij(VIER,samen(VIER,{beenV:{r:[-40,-150],len:[0.6,1],v:-172}}),g=>elastiek([g.KV,g.KA])),
 'banded-frog-pump':zij(samen(LIG,{been:{p:[34,ENKEL]},arm:{r:[-5,-3]}}),{heup:[4,40],romp:160,been:{p:[34,ENKEL]},arm:{r:[-5,-3]}}),
 'glute-bridge':zij(samen(LIG,{arm:{r:[-5,-3]}}),{heup:[4,42],romp:158,been:{p:[47,ENKEL]},arm:{r:[-5,-3]}}),
 'hip-thrust':zij({heup:[0,22],romp:150,been:{p:[48,ENKEL]},arm:{r:[-150,-40]}},{heup:[0,52],romp:178,been:{p:[48,ENKEL]},arm:{r:[-150,-40]}},alles(()=>bank({x:-80,lengte:60}),g=>schijf(g.H,16))),
 'banded-kickback':zij(staan({romp:84,beenA:{r:[-90,-94],v:-60},beenV:plat(),arm:{p:[40,92]}}),staan({romp:78,beenA:{r:[-130,-130],v:-150},beenV:plat(),arm:{p:[40,92]}}),alles(()=>paal(44,96),band([30,6],g=>g.AA))),
 'lat-pulldown':zij(samen(STOEL,{arm:{p:[6,182]}}),samen(STOEL,{romp:96,arm:{p:g=>[g.S[0]+8,g.S[1]+6],b:-1}}),alles(stoel(),g=>[...rekstokKop(g.GV,VOOR),...elastiek([g.GV,[g.GV[0],220]])])),
 'lateral-walk':voor(voorHurk(14,14,{arm:{r:[-70,40]}}),voorHurk(14,32,{arm:{r:[-70,40]}}),g=>elastiek([g.AR,g.AL])),
 'monster-walk':zij(kwart({beenV:plat(20),beenA:plat(-6),arm:{r:[-70,40]}}),kwart({beenV:plat(-6),beenA:plat(20),arm:{r:[-70,40]}})),
 'pallof-press':voor(voorBreed(20,{arm:{r:[-60,110],len:[0.6,0.6]}}),voorBreed(20,{arm:{r:[-10,-10],len:[0.4,0.4]}}),g=>elastiek([[(g.GR[0]+g.GL[0])/2,g.GR[1]],[90,g.GR[1]]])),
 'banded-row':zij(kwart({arm:{r:[-10,-6]}}),kwart({arm:{r:[-150,20]}}),g=>[...paal(96,90),...elastiek([g.GV,[94,60]])]),
 'banded-seated-hip-abduction':voor({heup:[0,52],been:{p:[11,ENKEL],len:[0.3,1]},arm:{r:[-80,-84]}},{heup:[0,52],been:{p:[30,ENKEL],len:[0.3,1]},arm:{r:[-80,-84]}},()=>zitje({zit:[0,46],breed:46,rug:null,diepte:1})),
 'banded-squat':zij(staan({arm:{r:[-14,150]}}),half({arm:{r:[-14,150]}}),g=>elastiek([[4,2],g.GV])),
 'standing-hip-abduction':voor(voorStaan({arm:{r:[-60,-120]}}),voorStaan({romp:86,beenR:{r:[-56,-56]},arm:{r:[-60,-120]}})),
 'woodchop':voor(voorBreed(22,{romp:96,armR:{p:[34,150]},armL:{p:[34,150]}}),voorHurk(16,24,{romp:84,armR:{p:[-28,42]},armL:{p:[-28,42]}}),g=>rekstokKop(g.GR,VOOR)),
 'barbell-glute-bridge':zij(samen(LIG,{arm:{p:g=>[g.H[0],g.H[1]+16]}}),{heup:[4,42],romp:158,been:{p:[47,ENKEL]},arm:{p:g=>[g.H[0],g.H[1]+16]}},g=>schijf([g.H[0],g.H[1]+16],20)),
 'barbell-row':zij(buk(28,16,12,{arm:{p:[14,44]}}),buk(28,16,12,{arm:{p:g=>g.opRomp(20,17)}}),stang),
 'battle-ropes':zij(half({romp:76,armV:{r:[-30,10]},armA:{r:[-70,-30]}}),half({romp:76,armV:{r:[-70,-30]},armA:{r:[-30,10]}}),g=>[...elastiek([g.GV,[g.GV[0]+40,10],[180,4]]),...elastiek([g.GA,[g.GA[0]+50,18],[180,4]])]),
 'bear-crawl':zij({heup:[-22,58],romp:8,nek:16,beenV:{p:[-4,ENKEL],v:-40},beenA:{p:[-30,ENKEL],v:-40},armV:{w:[52,3.5],h:0,hand:'open'},armA:{w:[30,3.5],h:0,hand:'open'}},{heup:[-12,58],romp:8,nek:16,beenV:{p:[-30,ENKEL],v:-40},beenA:{p:[-4,ENKEL],v:-40},armV:{w:[30,3.5],h:0,hand:'open'},armA:{w:[52,3.5],h:0,hand:'open'}}),
 'bear-plank':zij({heup:[-22,50],romp:4,nek:16,been:{r:[-90,180],v:-60},arm:{w:[28,3.5],h:0,hand:'open'}},{heup:[-22,58],romp:8,nek:16,been:{p:[-30,ENKEL],v:-40},arm:{w:[28,3.5],h:0,hand:'open'}}),
 'push-up':zij(PLANK,PLANK_LAAG),
 squat:zij(staan({arm:NEK}),diep({arm:NEK}),g=>schijf(achterNek(g))),
 'bench-press':zij(samen(OPBANK,{arm:{p:g=>g.opRomp(44,60)}}),samen(OPBANK,{arm:{p:g=>g.opRomp(40,21)}}),alles(eenBank(),stang)),
 'bicep-curl':zij(staan({arm:HANG}),staan({arm:{r:[-84,40]}}),g=>dumbbell(g.GV,g.hV+90,{diepte:VOOR})),
};

const DIP={heup:[0,108],romp:86,nek:4,been:{r:[-104,-150],v:-80},arm:{p:[4,104]}};
const BUIK_SCHUIN={heup:[0,62],romp:40,nek:22,beenV:tenen(-44,-58),beenA:tenen(-56,-58)};
const buikBank=()=>schuineBank({scharnier:[1.6,44.5],richting:40,lang:82,zitting:false});
const kabelNaar=(x,y,kant=1,hand='GV')=>g=>[...toren(x,{katrol:y,kant}),...elastiek([g[hand],katrolPunt(x,y,kant)])];
const B={
 'belt-squat':zij(staan({arm:{p:[34,98]}}),half({arm:{p:[34,98]}}),alles(g=>schijf([g.H[0]+4,g.H[1]-40],16,VOOR),g=>elastiek([g.H,[g.H[0]+4,g.H[1]-24]]),()=>paal(38,100))),
 'bench-dip':zij({heup:[-16,52],romp:94,been:{p:[64,ENKEL],v:80},arm:{w:[-34,47],h:180,hand:'open',b:1}},{heup:[-12,26],romp:96,been:{p:[64,ENKEL],v:80},arm:{w:[-34,47],h:180,hand:'open',b:1}},()=>bank({x:-70,lengte:48})),
 'bent-over-rear-delt-raise':zij(buk(16,14,8,{arm:{r:[-90,-88]}}),buk(16,14,8,{arm:{r:[-90,-88],len:[0.2,0.2]}}),db),
 'bicycle-crunch':zij({heup:[0,12.5],romp:150,nek:-10,arm:{p:g=>g.C,b:-1},beenV:{r:[44,-24],v:60},beenA:{r:[6,-2],v:80}},{heup:[0,12.5],romp:150,nek:-10,arm:{p:g=>g.C,b:-1},beenV:{r:[6,-2],v:80},beenA:{r:[44,-24],v:60}}),
 'bird-dog':zij(VIER,samen(VIER,{beenA:{r:[176,174],v:-172},armV:{r:[6,4]}})),
 'bodyweight-squat':zij(staan({arm:HANG}),diep({romp:66,arm:{r:[-2,0]}})),
 'bulgarian-split-squat':zij({heup:[6,HEUP-8],romp:90,beenV:plat(32),beenA:{p:[-46,50],v:-40},arm:HANG},{heup:[4,52],romp:84,beenV:plat(32),beenA:{p:[-46,50],v:-40},arm:HANG},alles(()=>bank({x:-80,lengte:44}),db2)),
 burpee:zij(zak(62,8,44,{been:plat(),arm:{w:[38,3.5],h:0,hand:'open'}}),samen(staan({arm:{r:[86,88]}}),{heup:[0,HEUP+16],been:{r:[-87,-93],v:-55}})),
 'butterfly-stretch':voor({heup:[0,14],romp:90,been:{p:[4,6]},arm:{p:[4,14]}},{heup:[0,14],romp:90,been:{p:[10,3],len:[1.05,1]},arm:{p:[6,10]}}),
 'cable-crunch':zij(kniel(-90,{arm:{p:g=>g.C,b:-1}}),kniel(-100,{romp:28,krom:36,nek:24,arm:{p:g=>g.C,b:-1}}),g=>elastiek([g.GV,[30,210]])),
 'cable-curl':zij(staan({arm:HANG}),staan({arm:{r:[-84,40]}}),kabelNaar(44,10,-1)),
 'cable-fly':voor(voorBreed(18,{arm:{r:[30,14]}}),voorBreed(18,{armR:{p:[4,98]},armL:{p:[-4,98]}}),g=>[...toren(84,{katrol:190,kant:-1}),...toren(-84,{katrol:190,kant:1}),...elastiek([g.GR,katrolPunt(84,190,-1)]),...elastiek([g.GL,katrolPunt(-84,190,1)])]),
 'cable-front-raise':zij(staan({arm:HANG}),staan({arm:{r:[2,4]}}),kabelNaar(-44,10,1)),
 'cable-lateral-raise':voor(voorStaan({armR:{r:[-80,-84]},armL:V_HANG}),voorStaan({armR:{r:[2,2]},armL:V_HANG}),g=>[...toren(-80,{katrol:10,kant:1}),...elastiek([g.GR,katrolPunt(-80,10,1)])]),
 'cable-pull-through':zij(buk(18,24,12,{arm:{p:[-8,40]}}),staan({arm:{p:[2,82]}}),kabelNaar(-100,12,1)),
 'cable-rear-delt-fly':voor(voorStaan({armR:{p:[-12,140]},armL:{p:[12,140]}}),voorStaan({arm:{r:[6,6]}}),g=>[...toren(84,{katrol:150,kant:-1}),...toren(-84,{katrol:150,kant:1}),...elastiek([g.GR,katrolPunt(-84,150,1)]),...elastiek([g.GL,katrolPunt(84,150,-1)])]),
 'cable-standing-hip-adduction':voor(voorStaan({romp:94,beenR:{r:[-58,-58]},arm:{r:[-60,-120]}}),voorStaan({romp:92,beenR:{r:[-100,-98]},arm:{r:[-60,-120]}}),g=>[...toren(90,{katrol:12,kant:-1}),...elastiek([g.AR,katrolPunt(90,12,-1)])]),
 'captains-chair-knee-raise':zij({heup:[0,112],romp:90,been:{r:[-86,-92],v:-60},arm:{r:[-92,4],hand:'open'}},{heup:[0,112],romp:96,been:{r:[14,-84],v:-20},arm:{r:[-92,4],hand:'open'}},()=>[vlak([rechthoek([-16,140],6,100,0,2),rechthoek([10,111],40,6,0,2),rechthoek([-16,4],40,6,0,2),rechthoek([-30,50],5,96,0,1.5)],ACHTER)]),
 'cat-cow-stretch':zij(samen(VIER,{krom:-24,nek:-14}),samen(VIER,{krom:34,nek:34})),
 'dip':zij(DIP,samen(DIP,{heup:[2,80],romp:74,nek:14}),()=>brug(-34,40,100)),
 'chest-supported-row':zij(samen(BUIK_SCHUIN,{arm:{r:[-90,-88]}}),samen(BUIK_SCHUIN,{arm:{r:[-168,-78]}}),alles(buikBank,db)),
 'childs-pose':zij(VIER,{heup:[-54,22],romp:6,krom:22,nek:6,been:{r:[-27,180],v:-172},arm:{w:[44,3.5],h:0,hand:'open'}}),
 'concentration-curl':zij(samen(STOEL,{romp:58,nek:20,armV:{r:[-84,-92]},armA:{r:[-60,-40]}}),samen(STOEL,{romp:58,nek:20,armV:{r:[-84,64]},armA:{r:[-60,-40]}}),alles(stoel(-6),db)),
};

const DECLINE={heup:[0,80],romp:197,been:{r:[-8,-92],v:0}};
const declineBank=()=>[vlak([rechthoek([6,32],4.2,60,0,0.5),rechthoek([-74,17],4.2,32,0,0.5),rechthoek([-34,1.6],112,3.2,0,1.2)],2),vlak([balk([14,67],[-84,37.5],7,2.6)],2.2),vlak([cirkel([35,29],5)],2.3)];
// Zijplank van voren: op de onderarm (rechts = de onderkant), het lijf schuin omhoog naar rechts.
const ZIJPLANK={heup:[0,26],romp:12,nek:-4,beenR:{r:[190,190],voet:'punt'},beenL:{r:[-10,-10],voet:'punt'},armR:{r:[-92,2],hand:'open'},armL:{r:[-30,-80]}};
const ZIJPLANK_LAAG=samen(ZIJPLANK,{heup:[0,14],romp:20,beenR:{r:[184,184],voet:'punt'},beenL:{r:[-4,-4],voet:'punt'}});
const C={
 'side-plank':voor(ZIJPLANK_LAAG,ZIJPLANK),
 'copenhagen-plank':voor(samen(ZIJPLANK,{beenR:{r:[200,170],voet:'punt'},beenL:{r:[-14,-14],voet:'punt'}}),samen(ZIJPLANK,{beenR:{r:[194,194],voet:'punt'},beenL:{r:[-14,-14],voet:'punt'}}),()=>kist(-98,-68,34,1)),
 'cossack-squat':voor(voorBreed(40,{arm:{p:g=>[g.H[0]+3,g.H[1]+24]}}),{heup:[-26,48],romp:90,beenL:{p:[-42,ENKEL],len:[0.55,1]},beenR:{p:[44,ENKEL]},arm:{p:g=>[g.H[0]+3,g.H[1]+24]}}),
 'crab-walk':zij({heup:[0,40],romp:150,nek:-20,beenV:{p:[40,ENKEL]},beenA:{p:[26,ENKEL]},armV:{w:[-36,3.5],h:180,hand:'open'},armA:{w:[-24,3.5],h:180,hand:'open'}},{heup:[0,40],romp:150,nek:-20,beenV:{p:[26,ENKEL]},beenA:{p:[40,ENKEL]},armV:{w:[-24,3.5],h:180,hand:'open'},armA:{w:[-36,3.5],h:180,hand:'open'}}),
 'cross-body-shoulder-stretch':voor(voorStaan({arm:V_HANG}),voorStaan({armR:{p:[-30,136],b:1},armL:{p:[-6,128]}})),
 crunch:zij(samen(LIG,{arm:{p:g=>g.C,b:-1}}),samen(LIG,{romp:146,nek:-14,arm:{p:g=>g.C,b:-1}})),
 'curtsy-lunge':voor(voorStaan({arm:V_HANG}),{heup:[-2,64],romp:90,beenR:{p:[10,ENKEL]},beenL:{p:[24,ENKEL+6],len:[0.75,1],voet:'tenen'},arm:V_HANG},dbVoor),
 deadlift:zij(TIL.vloer(),staan({arm:{p:[6,80]}}),stang),
 'decline-bench-press':zij(samen(DECLINE,{arm:{p:g=>g.opRomp(44,60)}}),samen(DECLINE,{arm:{p:g=>g.opRomp(40,21)}}),alles(declineBank,stang)),
 'decline-dumbbell-press':zij(samen(DECLINE,{arm:{p:g=>g.opRomp(44,60)}}),samen(DECLINE,{arm:{p:g=>g.opRomp(40,24)}}),alles(declineBank,db)),
 'decline-push-up':zij({heup:[0,60],romp:2,nek:12,been:{p:[-80,50],v:-80},arm:{w:POLS,h:0,hand:'open'}},{heup:[2,44],romp:-10,nek:16,been:{p:[-80,50],v:-80},arm:{w:POLS,h:0,hand:'open'}},()=>kist(-96,-64,44)),
 'decline-sit-up':zij(samen(DECLINE,{arm:{p:g=>g.C,b:-1}}),samen(DECLINE,{romp:100,nek:-10,arm:{p:g=>g.C,b:-1}}),declineBank),
 'forward-lunge':zij(staan({arm:HANG}),uitval({arm:HANG}),db2),
 'donkey-calf-raise':zij(buk(6,22,6,{arm:{p:[46,92]},been:plat()}),samen(buk(6,22,6,{arm:{p:[46,92]}}),{heup:[-22,HEUP+2],been:tenen(0,-36)}),()=>paal(50,96)),
 'doorway-chest-stretch':zij(staan({arm:{r:[-6,84],len:[0.5,1]}}),{heup:[10,HEUP],romp:80,been:plat(-4),arm:{r:[-176,84],len:[0.5,1]}},()=>[...paal(2,200,4)]),
 'doorway-row':zij({heup:[-34,78],romp:116,nek:-10,been:plat(8),arm:{p:[44,112]}},{heup:[-12,84],romp:100,nek:-4,been:plat(8),arm:{p:[44,112]}},()=>paal(48,200,4)),
 'drag-curl':zij(staan({arm:{p:[8,82],b:1}}),staan({arm:{p:g=>g.opRomp(34,14),b:1}}),g=>schijf(g.GV,16)),
 'dragon-flag':zij({heup:[0,56.5],romp:180,been:{r:[-6,-3],v:78},arm:{p:[-86,62]}},{heup:[-33,103],romp:250,been:{r:[70,70],v:160},arm:{p:[-86,62]}},()=>bank({x:-96,lengte:122})),
 'dumbbell-bench-press':zij(samen(OPBANK,{arm:{p:g=>g.opRomp(44,60)}}),samen(OPBANK,{arm:{p:g=>g.opRomp(40,24)}}),alles(eenBank(),db)),
 'dumbbell-bent-over-row':zij(buk(28,16,12,{arm:{p:[14,44]}}),buk(28,16,12,{arm:{p:g=>g.opRomp(22,16)}}),db2),
 'dumbbell-fly':zij(samen(OPBANK,{arm:{r:[92,90]}}),samen(OPBANK,{arm:{r:[100,100],len:[0.25,0.25]}}),alles(eenBank(),db)),
 'lateral-lunge':voor(voorStaan({arm:V_HANG}),{heup:[22,58],romp:90,beenR:{p:[46,ENKEL],len:[0.6,1]},beenL:{p:[-22,ENKEL]},arm:V_HANG},dbVoor),
 'dumbbell-overhead-tricep-extension':zij(samen(STOEL,{arm:{r:[86,-120]}}),samen(STOEL,{arm:{r:[86,88]}}),alles(stoel(),db)),
 'romanian-deadlift':zij(staan({arm:{p:[6,80]}}),buk(22,20,6,{arm:{p:[18,40]}}),stang),
 shrug:zij(staan({arm:{p:[4,74]}}),staan({nek:-6,arm:{p:[4,79]}}),stang),
 'dumbbell-side-bend':voor(voorStaan({armR:V_HANG,armL:{p:g=>[g.C[0]-6,g.C[1]+6],b:1}}),voorStaan({romp:76,armR:V_HANG,armL:{p:g=>[g.C[0]-6,g.C[1]+6],b:1}}),g=>dumbbellKop(g.GR)),
 'sumo-squat':voor(voorBreed(34,{arm:{p:[3,70]}}),voorHurk(34,34,{arm:{p:[3,34]}}),g=>dumbbell([0,(g.GR[1]+g.GL[1])/2-6],90,{diepte:VOOR})),
 elliptical:zij(loop(0,{armV:{p:[34,112]},armA:{p:[22,100]}}),loop(1,{armV:{p:[22,100]},armA:{p:[34,112]}})),
 'ez-bar-curl':zij(staan({arm:HANG}),staan({arm:{r:[-84,40]}}),g=>schijf(g.GV,16)),
};

const SCHUIN={heup:[0,47],romp:130,been:{p:[44,ENKEL]}};
const schuin=()=>schuineBank({scharnier:[-3.5,31.5],richting:130,lang:96});
const HAND_W=(x,y=3.5)=>({w:[x,y],h:0,hand:'open'});
const SNOEK={heup:[-20,96],romp:-62,nek:30,been:{p:[-62,ENKEL],v:-40},arm:HAND_W(30)};
const KANTEL=(h)=>({heup:[0,h],romp:-90,nek:-6,been:{r:[90,90],v:90},arm:HAND_W(6)});
const D={
 'fast-feet':zij(kwart({beenV:{r:[-70,-110],v:-40},beenA:tenen(-6,-40),armV:{r:[-110,-40]},armA:{r:[-60,40]}}),kwart({beenA:{r:[-70,-110],v:-40},beenV:tenen(-6,-40),armA:{r:[-110,-40]},armV:{r:[-60,40]}})),
 'pike-push-up':zij(SNOEK,samen(SNOEK,{heup:[-18,84],romp:-76,nek:34})),
 'feet-elevated-pike-push-up':zij({heup:[-12,110],romp:-74,nek:30,been:{p:[-56,50],v:-40},arm:HAND_W(24)},{heup:[-10,96],romp:-86,nek:34,been:{p:[-56,50],v:-40},arm:HAND_W(24)},()=>kist(-74,-40,44)),
 'flutter-kick':zij({heup:[0,12.5],romp:166,nek:-10,beenV:{r:[16,14],v:80},beenA:{r:[4,2],v:80},arm:{r:[-5,-3]}},{heup:[0,12.5],romp:166,nek:-10,beenV:{r:[4,2],v:80},beenA:{r:[16,14],v:80},arm:{r:[-5,-3]}}),
 'front-foot-elevated-split-squat':zij({heup:[2,HEUP+8],romp:90,beenV:{p:[30,ENKEL+16]},beenA:tenen(-42,-50),arm:HANG},{heup:[0,66],romp:86,beenV:{p:[30,ENKEL+16]},beenA:tenen(-42,-62),arm:HANG},alles(()=>kist(16,50,16),db2)),
 'front-squat':zij(staan(RACK),diepRechtop(RACK),stang),
 'glute-bridge-march':zij({heup:[4,42],romp:158,been:{p:[47,ENKEL]},arm:{r:[-5,-3]}},{heup:[4,42],romp:158,beenA:{p:[47,ENKEL]},beenV:{r:[60,-30],v:60},arm:{r:[-5,-3]}}),
 'goblet-squat':zij(staan({arm:{p:g=>g.opRomp(36,18)}}),diep({romp:68,arm:{p:g=>g.opRomp(36,18)}}),g=>dumbbell(g.GV,90,{diepte:VOOR})),
 'good-morning':zij(staan({arm:NEK}),buk(10,22,8,{arm:NEK}),g=>schijf(achterNek(g))),
 'hack-squat':zij({heup:[-10,86],romp:108,been:{p:[18,ENKEL]},arm:{r:[-70,-60]}},{heup:[-34,46],romp:112,been:{p:[18,ENKEL]},arm:{r:[-70,-60]}},g=>kussen(g.opRomp(-8,-13),g.opRomp(58,-13),8)),
 'half-burpee':zij(zak(62,8,44,{been:plat(),arm:HAND_W(38)}),{heup:[-36,45],romp:14,nek:12,been:{p:[-118,23.8],v:-80},arm:HAND_W(11)}),
 'hamstring-stretch':zij(staan({beenV:{p:[66,92],v:80},beenA:plat(),arm:HANG}),{heup:[0,HEUP],romp:42,nek:16,beenV:{p:[66,92],v:80},beenA:plat(),arm:{p:[58,92]}},()=>[...paal(72,88,4),...rekstokKop([72,88],ACHTER)]),
 'handstand-push-up':zij(KANTEL(107),KANTEL(86)),
 'wall-handstand-push-up':zij(samen(KANTEL(107),{been:{r:[96,90],v:90}}),samen(KANTEL(86),{been:{r:[96,90],v:90}}),()=>muur(-14)),
 'hanging-knee-raise':zij(HANGEND,samen(HANGEND,{heup:[-6,98],romp:96,been:{r:[14,-84],v:-30}}),STOK),
 'heel-tap':zij({heup:[0,12.5],romp:156,nek:-12,been:{p:[44,ENKEL]},arm:{r:[-6,-4]}},{heup:[0,12.5],romp:148,nek:-16,been:{p:[44,ENKEL]},arm:{r:[-16,-12]}}),
 'high-knees':zij({heup:[0,HEUP+4],romp:90,beenV:{r:[4,-92],v:-30},beenA:tenen(0,-36),armV:{r:[-120,-40]},armA:{r:[-50,60]}},{heup:[0,HEUP+4],romp:90,beenA:{r:[4,-92],v:-30},beenV:tenen(0,-36),armA:{r:[-120,-40]},armV:{r:[-50,60]}}),
 'hindu-push-up':zij({heup:[-14,84],romp:-42,nek:30,been:tenen(-62,-70),arm:HAND_W(58)},{heup:[4,26],romp:16,krom:-46,nek:-10,been:{r:[190,186],v:-80},arm:HAND_W(58)}),
 'hip-adduction-machine':voor({heup:[0,52],been:{p:[30,ENKEL],len:[0.3,1]},arm:{r:[-80,-84]}},{heup:[0,52],been:{p:[11,ENKEL],len:[0.3,1]},arm:{r:[-80,-84]}},()=>zitje({zit:[0,46],breed:46,rug:null,diepte:1})),
 'single-leg-romanian-deadlift':zij(staan({arm:HANG}),{heup:[-4,HEUP-4],romp:6,nek:24,beenV:plat(),beenA:{r:[176,176],v:-150},arm:{r:[-90,-88]}},db),
 'hip-airplane':zij(staan({arm:{p:[46,102]}}),{heup:[-4,HEUP-4],romp:8,nek:24,beenV:plat(),beenA:{r:[176,176],v:-150},arm:{p:[46,102]}},()=>paal(50,180,4)),
 'hollow-body-hold':zij(samen(LIG_RECHT,{arm:{r:[176,178]}}),{heup:[0,12.5],romp:162,been:{r:[14,14],v:80},arm:{r:[170,174]}}),
 'hollow-rock':zij({heup:[0,12.5],romp:152,been:{r:[6,6],v:80},arm:{r:[164,168]}},{heup:[0,12.5],romp:170,been:{r:[24,24],v:80},arm:{r:[176,178]}}),
 inchworm:zij({heup:[-14,HEUP-2],romp:-64,nek:30,been:plat(),arm:HAND_W(30)},{heup:[83,45],romp:14,nek:12,been:{p:[0,23.8],v:-80},arm:HAND_W(130)}),
 'incline-bench-press':zij(samen(SCHUIN,{arm:{p:g=>g.opRomp(46,58)}}),samen(SCHUIN,{arm:{p:g=>g.opRomp(42,20)}}),alles(schuin,stang)),
 'incline-dumbbell-press':zij(samen(SCHUIN,{arm:{p:g=>g.opRomp(46,58)}}),samen(SCHUIN,{arm:{p:g=>g.opRomp(42,24)}}),alles(schuin,db)),
 'incline-cable-fly':zij(samen(SCHUIN,{arm:{r:[130,130]}}),samen(SCHUIN,{arm:{r:[140,140],len:[0.25,0.25]}}),alles(schuin,g=>[...toren(80,{katrol:12,kant:-1}),...elastiek([g.GV,katrolPunt(80,12,-1)])])),
 'incline-dumbbell-curl':zij(samen(SCHUIN,{arm:{r:[-96,-94]}}),samen(SCHUIN,{arm:{r:[-96,50]}}),alles(schuin,db)),
 'incline-push-up':zij({heup:[0,70],romp:30,nek:10,been:{p:[-72,12],v:-60},arm:HAND_W(44,44)},{heup:[4,58],romp:22,nek:14,been:{p:[-72,12],v:-60},arm:HAND_W(44,44)},()=>kist(30,64,40)),
 'inverted-row':zij({heup:[0,32],romp:165,nek:-8,been:{r:[-14,-14],v:76},arm:{p:[-44,108]}},{heup:[0,50],romp:170,nek:-12,been:{r:[-27,-27],v:76},arm:{p:[-44,108]}},()=>[...rekstokKop([-44,108],VOOR),...paal(-80,112,4)]),
 'jump-rope':zij(opTenen({arm:{r:[-70,-20]}}),samen(opTenen({arm:{r:[-70,-20]}}),{heup:[2,HEUP+18],been:{r:[-87,-93],v:-55}})),
 'jumping-jack':voor(voorStaan({arm:V_HANG}),voorBreed(30,{arm:{r:[64,72]}})),
};

const leuning=(x=-2)=>()=>zitje({zit:[x,46],breed:40,rug:94});
const PLANK_ONDERARM={heup:[0,28],romp:8,nek:14,been:{r:[189,186],v:-80},arm:{r:[-88,2],hand:'open'}};
const BUIK_OP_BANK={heup:[0,BANK_H+12.5],romp:0,nek:8,been:{r:[181,180],v:-172},arm:{r:[-70,-80]}};
const ROEIZIT={heup:[0,13],romp:94,been:{r:[6,-2],v:80}};
const lijnNaar=(x,y)=>g=>[draad([[g.GV,[x,y]]],ACHTER)];
const E={
 'kettlebell-swing':zij(buk(30,22,14,{arm:{p:[-4,46]}}),staan({arm:{r:[0,2]}}),g=>kettlebell(g.GV,g.hV)),
 'knee-push-up':zij({heup:[0,38],romp:18,nek:12,been:{r:[-128,165],v:-150},arm:HAND_W(47)},{heup:[2,30],romp:4,nek:14,been:{r:[-138,165],v:-150},arm:HAND_W(47)}),
 'l-sit-hold':zij({heup:[0,45],romp:90,been:{r:[24,-80],v:-20},arm:HAND_W(4,40)},{heup:[0,45],romp:92,been:{r:[2,0],v:80},arm:HAND_W(4,40)},()=>[vlak([rechthoek([4,20],4,40,0,1),rechthoek([4,1.6],26,3.2,0,1)],ACHTER)]),
 'l-sit-pull-up':zij(samen(HANGEND,{been:{r:[2,0],v:80}}),samen(OPGETROKKEN,{been:{r:[2,0],v:80}}),STOK),
 'landmine-press':zij(staan({beenV:plat(18),beenA:tenen(-20,-40),arm:{p:g=>g.opRomp(46,14)}}),staan({romp:84,beenV:plat(18),beenA:tenen(-20,-40),arm:{r:[40,42]}}),lijnNaar(-110,4)),
 'landmine-romanian-deadlift':zij(staan({arm:{p:[6,80]}}),buk(22,20,6,{arm:{p:[18,40]}}),alles(lijnNaar(120,4),g=>schijf(g.GV,12))),
 'landmine-squat':zij(staan({arm:{p:g=>g.opRomp(36,18)}}),diep({romp:68,arm:{p:g=>g.opRomp(36,18)}}),lijnNaar(120,4)),
 'leg-curl':zij(samen(BUIK_OP_BANK,{}),samen(BUIK_OP_BANK,{been:{r:[181,96],v:176}}),alles(()=>bank({x:-4,lengte:110}),g=>rol(g.AV,5))),
 'leg-extension':zij(samen(STOEL,{arm:{r:[-96,-60]}}),samen(STOEL,{been:{r:[1,4],v:80},arm:{r:[-96,-60]}}),alles(leuning(),g=>rol(g.AV,5))),
 'leg-press':zij({heup:[0,40],romp:140,been:{p:[36,74]},arm:{r:[-100,-60]}},{heup:[0,40],romp:140,been:{p:[58,98]},arm:{r:[-100,-60]}},g=>[...kussen(g.opRomp(-6,-13),g.opRomp(56,-13),8),vlak([balk(stap(g.AV,135,24),stap(g.AV,-45,20),6,2)],VOOR)]),
 'leg-press-calf-raise':zij({heup:[0,40],romp:140,been:{r:[45,45],v:60},arm:{r:[-100,-60]}},{heup:[0,40],romp:140,been:{r:[45,45],v:20},arm:{r:[-100,-60]}},g=>[...kussen(g.opRomp(-6,-13),g.opRomp(56,-13),8)]),
 'lying-hamstring-walkout':zij({heup:[4,42],romp:158,been:{p:[47,ENKEL]},arm:{r:[-5,-3]}},{heup:[4,26],romp:170,been:{p:[74,ENKEL]},arm:{r:[-5,-3]}}),
 'machine-chest-press':zij(samen(STOEL,{arm:{r:[-150,40]}}),samen(STOEL,{arm:{r:[-2,0]}}),alles(leuning(),g=>dumbbellKop(g.GV,{r:4}))),
 'seated-row':zij(samen(ROEIZIT,{arm:{r:[0,0]}}),samen(ROEIZIT,{romp:98,arm:{r:[-150,8]}}),g=>[...elastiek([g.GV,[110,14]]),...kist(80,96,26)]),
 'machine-row':zij(samen(STOEL,{arm:{r:[0,0]}}),samen(STOEL,{arm:{r:[-150,10]}}),alles(stoel(),g=>dumbbellKop(g.GV,{r:4}))),
 'machine-shoulder-press':zij(samen(STOEL,{arm:{r:[-62,118]}}),samen(STOEL,{arm:{r:[87,92]}}),alles(leuning(),db)),
 'mountain-climber':zij(samen(PLANK,{beenV:{r:[-36,-150],v:-60}}),samen(PLANK,{beenA:{r:[-36,-150],v:-60}})),
 'nordic-hamstring-curl':zij(kniel(-90,{arm:{p:g=>g.opRomp(36,14),b:-1}}),kniel(-148,{romp:32,nek:10,arm:{p:g=>g.opRomp(36,14),b:-1}}),()=>[...kussen([-50,12],[-30,12],6)]),
 'one-arm-dumbbell-row':zij(buk(14,20,10,{armA:HAND_W(40,47),armV:{p:[14,52]}}),buk(14,20,10,{armA:HAND_W(40,47),armV:{p:g=>g.opRomp(22,14)}}),alles(()=>bank({x:30,lengte:70}),db)),
 'overhead-press':zij(staan(RACK_LAAG),staan(BOVEN),stang),
 'pec-deck':voor({heup:[0,52],been:{p:[11,ENKEL],len:[0.3,1]},arm:{r:[4,90]}},{heup:[0,52],been:{p:[11,ENKEL],len:[0.3,1]},arm:{r:[-6,92],len:[0.3,1]}},()=>zitje({zit:[0,46],breed:46,rug:null,diepte:1})),
 'pistol-squat':zij(staan({beenA:{r:[-60,-80],v:20},beenV:plat(),arm:{r:[0,0]}}),zak(54,16,62,{beenV:plat(),beenA:{r:[2,-2],v:80},arm:{r:[2,0]}})),
 plank:zij(PLANK_ONDERARM,samen(PLANK_ONDERARM,{heup:[0,31],romp:9})),
 'plank-jack':zij(PLANK,samen(PLANK,{heup:[0,47],been:{p:[-80,27],v:-80}})),
 'plank-shoulder-tap':zij(PLANK,samen(PLANK,{armV:{p:g=>g.opRomp(44,14),b:-1}})),
};

const kabelBoven=(x=30,y=200)=>g=>[...elastiek([g.GV,katrolPunt(x+18,y,-1)]),...toren(x+18,{katrol:y,kant:-1})];
const F={
 'plate-front-raise':zij(staan({arm:HANG}),staan({arm:{r:[4,4]}}),g=>schijf(g.GV,14,VOOR)),
 'preacher-curl':zij(samen(STOEL,{romp:84,arm:{r:[-42,-48]}}),samen(STOEL,{romp:84,arm:{r:[-42,74]}}),alles(stoel(),g=>kussen(stap(g.S,-42,6),stap(g.S,-42,34),7),g=>schijf(g.GV,14))),
 'prone-t-raise':zij(samen(BUIK_SCHUIN,{arm:{r:[-92,-90]}}),samen(BUIK_SCHUIN,{arm:{r:[-40,-40],len:[0.3,0.3]}}),alles(buikBank,db)),
 'prone-y-raise':zij(samen(BUIKLIG,{arm:{r:[10,8]}}),samen(BUIKLIG,{romp:14,nek:4,arm:{r:[34,32]}})),
 'push-press':zij(kwart(RACK_LAAG),opTenen(BOVEN),stang),
 'rack-pull':zij(TIL.bovenKnie(),staan({arm:{p:[6,80]}}),stang),
 'reverse-crunch':zij({heup:[0,12.5],romp:180,been:{r:[60,-24],v:60},arm:{r:[-5,-3]}},{heup:[-8,22],romp:198,been:{r:[104,8],v:100},arm:{r:[-5,-3]}}),
 'reverse-pec-deck':voor({heup:[0,52],been:{p:[11,ENKEL],len:[0.3,1]},arm:{r:[2,2],len:[0.3,0.3]}},{heup:[0,52],been:{p:[11,ENKEL],len:[0.3,1]},arm:{r:[2,2]}},()=>zitje({zit:[0,46],breed:46,rug:null,diepte:1})),
 'reverse-snow-angel':zij(samen(BUIKLIG,{romp:8,arm:{r:[176,178]}}),samen(BUIKLIG,{romp:8,arm:{r:[16,14]}})),
 'tricep-pushdown':zij(staan({romp:86,arm:{r:[-96,40]}}),staan({romp:86,arm:{r:[-96,-92]}}),kabelBoven()),
 rowing:zij({heup:[-20,20],romp:70,nek:6,been:{p:[40,24]},arm:{r:[2,0]}},{heup:[-58,20],romp:110,nek:-4,been:{p:[40,24]},arm:{r:[-150,8]}},g=>[...elastiek([g.GV,[66,30]]),vlak([rechthoek([-20,10],140,4,0,1.5),cirkel([66,30],12)],2)]),
 running:zij({heup:[0,HEUP],romp:82,beenV:{r:[-48,-118],v:-30},beenA:{r:[-118,-160],v:-140},armV:{r:[-130,-40]},armA:{r:[-60,60]}},{heup:[0,HEUP],romp:82,beenA:{r:[-48,-118],v:-30},beenV:{r:[-118,-160],v:-140},armA:{r:[-130,-40]},armV:{r:[-60,60]}}),
 'scapular-push-up':zij(PLANK,samen(PLANK,{heup:[0,42],romp:12})),
 'seated-calf-raise':zij({heup:[0,50],romp:90,been:{r:[1,-89],v:0},arm:{p:[36,62]}},{heup:[0,56],romp:90,been:{r:[1,-89],v:-34},arm:{p:[36,62]}},alles(stoel(-6),g=>kussen([g.KV[0]-14,g.KV[1]+8],[g.KV[0]+8,g.KV[1]+8],6))),
 'seated-knee-tuck':zij({heup:[0,14],romp:122,nek:-8,been:{r:[14,8],v:80},arm:HAND_W(-26)},{heup:[0,14],romp:104,nek:-8,been:{r:[52,-62],v:20},arm:HAND_W(-26)}),
 'seated-leg-curl':zij(samen(STOEL,{been:{r:[1,4],v:80},arm:{r:[-96,-60]}}),samen(STOEL,{been:{r:[1,-104],v:-14},arm:{r:[-96,-60]}}),alles(leuning(),g=>rol(g.AV,5))),
 'shrimp-squat':zij(staan({beenA:{r:[-100,150],v:-150},beenV:plat(),arm:{r:[-20,0]}}),zak(50,12,74,{beenV:plat(),beenA:{r:[-124,174],v:-170},arm:{r:[0,0]}})),
 'single-dumbbell-skullcrusher':zij(samen(OPBANK,{arm:{r:[92,90]}}),samen(OPBANK,{arm:{r:[100,186]}}),alles(eenBank(),db)),
 'single-leg-box-squat':zij(staan({beenA:{r:[-60,-80],v:20},beenV:plat(),arm:{r:[0,0]}}),zak(42,22,64,{beenV:plat(),beenA:{r:[6,0],v:80},arm:{r:[2,0]}}),()=>kist(-48,-14,46)),
 'single-leg-calf-raise':zij(staan({beenA:{r:[-100,160],v:-150},beenV:plat(),arm:{p:[40,100]}}),opTenen({beenA:{r:[-100,160],v:-150},beenV:tenen(0,-36),arm:{p:[42,102]}}),()=>paal(46,104,4)),
 'single-leg-glute-bridge':zij(samen(LIG,{beenA:{p:[47,ENKEL]},beenV:{r:[30,30],v:80},arm:{r:[-5,-3]}}),{heup:[4,42],romp:158,beenA:{p:[47,ENKEL]},beenV:{r:[-20,-20],v:60},arm:{r:[-5,-3]}}),
};

// De smith machine: twee rails waar de stang langs loopt.
const metSmith=(figuur,x)=>({...figuur,spullen:alles(figuur.spullen||(()=>[]),g=>smith(x(g)))});
const V_ZIT={heup:[0,13],romp:124,nek:-10,been:{r:[34,-24],v:40}};
const RUSSISCH=()=>zij(samen(V_ZIT,{arm:{r:[-20,10]}}),samen(V_ZIT,{arm:{r:[-20,10],len:[0.45,0.6]}}),g=>dumbbellKop(g.GV,{r:6}));
const G={
 'sissy-squat':zij(staan({arm:{p:g=>g.opRomp(40,14),b:-1}}),{heup:[10,58],romp:118,nek:-14,been:tenen(0,-40),arm:{p:g=>g.opRomp(40,14),b:-1}}),
 'skater-hop':voor({heup:[20,HEUP-18],romp:98,beenR:{p:[30,ENKEL]},beenL:{p:[8,24],voet:'tenen'},arm:{r:[-40,-110]}},{heup:[-20,HEUP-18],romp:82,beenL:{p:[-30,ENKEL]},beenR:{p:[-8,24],voet:'tenen'},arm:{r:[-110,-40]}}),
 skierg:zij(staan({arm:{r:[80,86]}}),buk(30,14,20,{arm:{r:[-100,-90]}}),g=>[...elastiek([g.GV,[44,200]]),...paal(52,204,6)]),
 'skull-crusher':zij(samen(OPBANK,{arm:{r:[92,90]}}),samen(OPBANK,{arm:{r:[100,186]}}),alles(eenBank(),g=>schijf(g.GV,16))),
 'spider-curl':zij(samen(BUIK_SCHUIN,{arm:{r:[-90,-90]}}),samen(BUIK_SCHUIN,{arm:{r:[-90,40]}}),alles(buikBank,g=>schijf(g.GV,14))),
 'split-squat':zij(split({arm:HANG}),uitval({arm:HANG}),db2),
 'split-squat-stang':zij(split({arm:NEK}),uitval({arm:NEK}),g=>schijf(achterNek(g))),
 sprawl:zij(zak(60,8,44,{been:plat(),arm:HAND_W(38)}),{heup:[-34,24],romp:10,krom:-30,nek:-10,been:{p:[-118,23.8],v:-80},arm:HAND_W(11)}),
 'stability-ball-hamstring-curl':zij({heup:[0,30],romp:172,been:{r:[12,10],v:78},arm:{r:[-5,-3]}},{heup:[0,44],romp:160,been:{p:[50,48]},arm:{r:[-5,-3]}},g=>bal([g.AV[0]+4,24],24)),
 'stair-climber':zij({heup:[0,HEUP+12],romp:84,beenV:{p:[18,34]},beenA:{p:[-8,ENKEL]},arm:{p:[40,104]}},{heup:[0,HEUP+12],romp:84,beenA:{p:[18,34]},beenV:{p:[-8,ENKEL]},arm:{p:[40,104]}},()=>[...trap(-20,{treden:3,b:24,h:24}),...paal(46,108,4)]),
 'standing-calf-raise':zij(staan({arm:NEK}),opTenen({arm:NEK}),g=>schijf(achterNek(g))),
 'standing-dumbbell-press':voor(voorStaan({arm:V_REK}),voorStaan({arm:V_HOOG}),dbVoor),
 'standing-quad-stretch':zij(staan({arm:HANG}),staan({beenA:{r:[-94,100],v:-170},beenV:plat(),armA:{p:[-10,88]},armV:HANG})),
 'step-up':zij({heup:[8,HEUP],romp:88,beenV:{p:[32,ENKEL+40]},beenA:plat(-8),arm:HANG},{heup:[30,HEUP+40],romp:90,beenV:{p:[32,ENKEL+40]},beenA:{r:[-84,-104],v:-40},arm:HANG},alles(()=>kist(16,52,40),db2)),
 'straight-arm-pulldown':zij(staan({romp:76,arm:{r:[40,40]}}),staan({romp:76,arm:{r:[-80,-80]}}),g=>[...elastiek([g.GV,katrolPunt(66,190,-1)]),...toren(66,{katrol:190,kant:-1})]),
 'sumo-deadlift':voor(voorHurk(40,38,{arm:{p:[12,26]}}),voorBreed(38,{arm:{p:[12,72]}}),g=>halterVoor([0,(g.GR[1]+g.GL[1])/2])),
 'svend-press':zij(staan({arm:{p:g=>g.opRomp(40,16),b:-1}}),staan({arm:{r:[2,0]}}),g=>plaatOpKant(g.GV,13,90)),
 swimming:zij(samen(BUIKLIG,{armV:{r:[6,4]},armA:{r:[176,178]}}),samen(BUIKLIG,{armA:{r:[6,4]},armV:{r:[176,178]}})),
 'toe-touch':zij(staan({arm:{r:[86,88]}}),buk(-60,14,4,{nek:30,arm:{r:[-92,-90]}})),
 'weighted-russian-twist':RUSSISCH(),
 'tricep-kickback':zij(buk(22,16,10,{armV:{r:[-176,-90]},armA:HAND_W(40,47)}),buk(22,16,10,{armV:{r:[-176,-178]},armA:HAND_W(40,47)}),alles(()=>bank({x:30,lengte:70}),db)),
 'upright-row':zij(staan({arm:{p:[6,80]}}),staan({arm:{r:[24,-96],len:[0.45,1]}}),stang),
 'wall-push-up':zij({heup:[0,HEUP],romp:76,been:plat(-14),arm:{w:[56,140],h:90,hand:'open'}},{heup:[8,HEUP],romp:68,been:plat(-14),arm:{w:[56,140],h:90,hand:'open'}},()=>muur(62)),
 'wall-sit':zij(staan({arm:HANG}),{heup:[0,50],romp:90,been:{r:[1,-89]},arm:HANG},()=>muur(-14)),
 'wall-walk':zij(samen(PLANK,{been:{p:[-82.8,23.8],v:-80}}),{heup:[-34,107],romp:-88,nek:-6,been:{r:[112,112],v:110},arm:HAND_W(-30)},()=>muur(-96)),
 'weighted-crunch':zij(samen(LIG,{arm:{p:g=>g.opRomp(40,14),b:-1}}),samen(LIG,{romp:146,nek:-14,arm:{p:g=>g.opRomp(40,14),b:-1}}),g=>plaatOpKant(g.GV,13,g.romp)),
 'worlds-greatest-stretch':zij({heup:[0,48],romp:30,nek:20,beenV:plat(36),beenA:tenen(-82,-60),armA:HAND_W(32),armV:{r:[-90,-90]}},{heup:[0,48],romp:34,nek:0,beenV:plat(36),beenA:tenen(-82,-60),armA:HAND_W(32),armV:{r:[90,90]}}),
};
G['smith-machine-bench-press']=metSmith(A['bench-press'],g=>g.GV[0]);
G['smith-machine-squat']=metSmith(A.squat,g=>achterNek(g)[0]);
G['smith-machine-hip-thrust']=metSmith(A['hip-thrust'],g=>g.H[0]);
G['smith-machine-romanian-deadlift']=metSmith(C['romanian-deadlift'],g=>g.GV[0]);
G['smith-machine-split-squat']=metSmith(G['split-squat-stang'],g=>achterNek(g)[0]);
G['smith-machine-bulgarian-split-squat']=metSmith(zij({heup:[6,HEUP-8],romp:90,beenV:plat(32),beenA:{p:[-46,50],v:-40},arm:NEK},{heup:[4,52],romp:84,beenV:plat(32),beenA:{p:[-46,50],v:-40},arm:NEK},alles(()=>bank({x:-80,lengte:44}),g=>schijf(achterNek(g)))),g=>achterNek(g)[0]);
delete G['split-squat-stang'];

// Tekeningen met dezelfde beweging als een andere: [tekening, figuur van].
const ZELFDE={
 'archer-push-up':'push-up','assisted-chin-up':'pull-up','assisted-pull-up':'pull-up',
 'banded-glute-bridge':'glute-bridge','banded-hip-thrust':'hip-thrust','banded-lat-pulldown':'lat-pulldown',
 'banded-lateral-walk':'lateral-walk','banded-monster-walk':'monster-walk','banded-pallof-press':'pallof-press',
 'banded-standing-hip-abduction':'standing-hip-abduction','banded-woodchop':'woodchop',
 'cable-kickback':'banded-kickback','cable-pallof-hold':'pallof-press','cable-standing-hip-abduction':'standing-hip-abduction','cable-woodchop':'woodchop',
 'chair-dip':'bench-dip','chest-dip':'dip','chin-up':'pull-up','clamshell':'banded-clamshell','close-grip-bench-press':'bench-press','close-grip-lat-pulldown':'lat-pulldown','commando-pull-up':'pull-up',
 'cycling':'assault-bike','dead-bug':'banded-dead-bug','deficit-reverse-lunge':'forward-lunge','diamond-push-up':'push-up','donkey-kick':'banded-donkey-kick',
 'dumbbell-curtsy-lunge':'curtsy-lunge','dumbbell-glute-bridge':'glute-bridge','dumbbell-hip-thrust':'hip-thrust','dumbbell-lateral-lunge':'lateral-lunge','dumbbell-romanian-deadlift':'romanian-deadlift',
 'dumbbell-shrug':'shrug','dumbbell-sumo-deadlift':'sumo-squat','dumbbell-sumo-squat':'sumo-squat','explosive-push-up':'push-up','face-pull':'banded-face-pull',
 'fire-hydrant':'banded-fire-hydrant','frog-pump':'banded-frog-pump','glute-focused-back-extension':'back-extension','half-kneeling-pallof-press':'pallof-press','hammer-curl':'bicep-curl',
 'heel-elevated-goblet-squat':'goblet-squat','hip-abduction-machine':'banded-seated-hip-abduction',
 'kettlebell-romanian-deadlift':'romanian-deadlift','lateral-shuffle':'lateral-walk','leg-swings-stretch':'standing-hip-abduction','lying-leg-curl':'leg-curl','machine-glute-kickback':'banded-kickback',
 'meadows-row':'one-arm-dumbbell-row','negative-pull-up':'pull-up','neutral-grip-pull-up':'pull-up','pendlay-row':'barbell-row',
 'push-up-shoulder-tap':'plank-shoulder-tap','rear-delt-fly':'bent-over-rear-delt-raise','reverse-curl':'ez-bar-curl','reverse-hyperextension':'back-extension','reverse-lunge':'forward-lunge',
 'rope-hammer-curl':'cable-curl','rope-tricep-pushdown':'tricep-pushdown','seated-dumbbell-press':'machine-shoulder-press','side-plank-hip-dip':'side-plank','single-arm-cable-row':'banded-row',
 'skater-squat':'shrimp-squat','squat-thrust':'half-burpee','step-down':'step-up','t-bar-row':'barbell-row','torso-twist-stretch':'weighted-russian-twist','towel-hamstring-curl':'lying-hamstring-walkout',
 'towel-pull-up':'pull-up','towel-row':'banded-row','trap-bar-deadlift':'deadlift','typewriter-push-up':'push-up','walking-lunge':'forward-lunge','weighted-chin-up':'pull-up',
 'weighted-dip':'dip','weighted-pull-up':'pull-up','weighted-push-up':'push-up','wide-grip-lat-pulldown':'lat-pulldown','wide-push-up':'push-up','smith-machine-reverse-lunge':'smith-machine-split-squat',
};

const EIGEN={...A,...B,...C,...D,'front-raise':BASIS['heffen-voor'],'hanging-leg-raise':BASIS['hangen-benen'],'jump-squat':BASIS.sprong,...E,'kneeling-hip-flexor-stretch':BASIS['rek-knielend'],'lateral-raise':BASIS['heffen-zij'],'machine-lateral-raise':BASIS['heffen-zij'],'lying-leg-raise':BASIS['benen-liggend'],'overhead-tricep-extension':BASIS['strekken-arm'],...F,'scapular-pull-up':BASIS.hangen,'seated-forward-fold-stretch':BASIS['rek-zittend'],'side-lying-hip-abduction':BASIS.zijlig,'side-lying-leg-raise':BASIS.zijlig,'single-arm-dumbbell-tricep-extension':BASIS['strekken-arm'],...G,'calf-raise':BASIS.kuiten,superman:BASIS['rug-op-de-buik'],'superman-hold':BASIS['rug-op-de-buik'],'treadmill-incline-walk':BASIS.lopen,walking:BASIS.lopen,'v-up':BASIS['v-zit'],'wall-calf-stretch':BASIS['rek-kuit'],'wrist-curl':BASIS.pols,'wrist-extension':BASIS.pols,'dead-hang':BASIS.hangen,'dumbbell-skull-crusher':BASIS.pullover,'farmer-carry':BASIS.dragen};
export const ANIMATIES=Object.freeze({...EIGEN,...Object.fromEntries(Object.entries(ZELFDE).map(([naam,van])=>{if(!EIGEN[van])throw new Error(`${naam}: geen figuur ${van}`);return [naam,EIGEN[van]];}))});
