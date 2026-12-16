// Oefeningen met een of twee kettlebells.
import {samen,staan,kwart,half,diepRechtop,split,uitval,buk,plat,tenen,HEUP,ENKEL,voorStaan,voorBreed,voorHurk,alles,per} from '../houdingen.mjs';
import {kettlebell,kettlebellOpArm,ACHTER,TUSSEN,VOOR} from '../spullen.mjs';

const fig=(aanzicht,a,b,spullen)=>({aanzicht,poses:[a,b],spullen});
// Armen (van opzij).
const HANG={p:[5,78]};                        // langs het lichaam
const KNIE={p:[8,52]};                        // op kniehoogte, bij het voorover buigen
const TUSSENBENEN={p:[-20,50]};               // tussen de benen door naar achteren, voor de zwaai
const REK={r:[-66,102]};                      // tegen de schouder, bol op de onderarm
const HOOG={r:[88,90]};                       // gestrekt boven het hoofd
const kbV=(naar=-90)=>g=>kettlebell(g.GV,naar),kbA=(naar=-90)=>g=>kettlebell(g.GA,naar,{diepte:ACHTER});
// De bol hangt onder de greep, behalve boven het hoofd en tegen de schouder: daar ligt hij tegen de onderarm.
const opArm=h=>h>20&&h<160;
const bij=(G,h,diepte)=>opArm(h)?kettlebellOpArm(G,h,h>96?1:-1,diepte??VOOR):kettlebell(G,-90,diepte===undefined?{}:{diepte});
const kb1=g=>bij(g.GV,g.hV),kb2=g=>[...bij(g.GA,g.hA,ACHTER),...bij(g.GV,g.hV)];
const zij=(a,b,spullen=kb1)=>fig('zij',a,b,spullen);
const zwaai=(extra={})=>buk(42,16,8,samen({arm:TUSSENBENEN},extra));
const hangBuk=(extra={})=>buk(48,13,9,samen({arm:KNIE},extra));
// Liggen op de rug, knieën gebogen, voeten plat.
const LIG={heup:[0,12.5],romp:180,been:{p:[47,ENKEL]}};
const DRUK_LAAG={r:[-28,90],len:[0.62,1]},DRUK_HOOG={r:[90,90]};

// Van voren.
const V_REK={r:[-74,108]},V_HOOG={r:[86,90]},V_HANG={r:[-86,-88]};
const kbR=(naar)=>g=>naar===undefined&&opArm(g.hR)?kettlebellOpArm(g.GR,g.hR,1):kettlebell(g.GR,naar??-90),kbL=(naar)=>g=>naar===undefined&&opArm(g.hL)?kettlebellOpArm(g.GL,g.hL,-1):kettlebell(g.GL,naar??-90);
const voor=(a,b,spullen)=>fig('voor',a,b,spullen);
const molen=(romp,heupX,onder,extra={})=>samen({heup:[heupX,HEUP-4],romp,nek:-(romp-90)*0.5,beenR:{p:[heupX>0?26:24,ENKEL]},beenL:{p:[-24,ENKEL]},armR:{r:[90,90]},armL:onder},extra);

export default {
 // windmolens: de arm met de kettlebell blijft loodrecht, de romp buigt opzij naar de andere voet
 Kettlebell_Windmill:voor(molen(90,0,{r:[-88,-90]}),molen(140,9,{p:[-22,46]}),kbR()),
 Advanced_Kettlebell_Windmill:voor(molen(90,0,{r:[-88,-90]}),molen(158,12,{p:[-27,10],hand:'open'}),kbR()),
 Double_Kettlebell_Windmill:voor(molen(90,0,{r:[-88,-90]}),molen(146,10,{p:[-23,36]}),alles(kbR(),kbL(-90))),
 Bent_Press:voor(samen(voorBreed(22),{armR:V_REK,armL:{r:[-80,-86]}}),samen(voorHurk(16,26),{heup:[10,HEUP-16],romp:148,nek:-28,armR:{r:[90,90]},armL:{p:[-24,44]}}),kbR()),
 // drukken van voren
 Alternating_Kettlebell_Press:voor(voorStaan({armR:V_REK,armL:V_REK}),voorStaan({armR:V_HOOG,armL:V_REK}),alles(kbR(),kbL())),
 Kettlebell_Seesaw_Press:voor(voorStaan({armR:V_HOOG,armL:V_REK}),voorStaan({armR:V_REK,armL:V_HOOG}),alles(kbR(),kbL())),
 'Two-Arm_Kettlebell_Military_Press':voor(voorStaan({arm:V_REK}),voorStaan({arm:V_HOOG}),alles(kbR(),kbL())),
 'One-Arm_Kettlebell_Military_Press_To_The_Side':voor(voorStaan({armR:V_REK,armL:V_HANG}),voorStaan({armR:{r:[62,64]},armL:V_HANG,romp:96}),kbR()),
 'One-Arm_Kettlebell_Para_Press':voor(voorStaan({armR:{r:[-8,92]},armL:V_HANG}),voorStaan({armR:V_HOOG,armL:V_HANG}),kbR()),
 Kettlebell_Sumo_High_Pull:voor(samen(voorHurk(34,34),{arm:{p:[3,26]}}),samen(voorBreed(34),{arm:{r:[14,-150]}}),g=>kettlebell([0,(g.GR[1]+g.GL[1])/2],-90)),
 Kettlebell_Pirate_Ships:voor(samen(voorBreed(30),{armR:{r:[30,34]},armL:{r:[158,150]},romp:84}),samen(voorBreed(30),{armL:{r:[30,34]},armR:{r:[158,150]},romp:96}),per(g=>kettlebell(g.GR,g.hR+180),g=>kettlebell(g.GL,g.hL+180))),
 Kettlebell_Halo:voor(voorStaan({arm:{r:[-70,150]}}),voorStaan({armR:{r:[40,150]},armL:{r:[-30,112]},nek:8}),per(g=>kettlebell([0,g.GR[1]-3],90,{diepte:VOOR}),g=>kettlebell([g.C[0]+13,g.C[1]+4],60,{diepte:25}))),
 // tillen en vangen, van opzij
 Alternating_Hang_Clean:zij(hangBuk(),staan({armV:REK,armA:HANG}),kb2),
 Double_Kettlebell_Alternating_Hang_Clean:zij(buk(64,7,4,{arm:{p:[7,66]}}),staan({armV:REK,armA:HANG}),kb2),
 Kettlebell_Hang_Clean:zij(hangBuk({armA:{r:[-80,-84]}}),staan({armV:REK}),kb1),
 Kettlebell_Dead_Clean:zij(buk(34,22,22,{arm:{p:[10,25]},been:plat()}),staan({armV:REK}),kb1),
 'One-Arm_Kettlebell_Clean':zij(zwaai({armA:{r:[-60,-70]}}),staan({armV:REK}),kb1),
 'Two-Arm_Kettlebell_Clean':zij(zwaai(),staan({arm:REK}),kb2),
 'Bottoms-Up_Clean_From_The_Hang_Position':zij(hangBuk({armA:{r:[-80,-84]}}),staan({armV:{r:[-58,84]}}),per(kbV(-90),g=>kettlebell(g.GV,90))),
 'One-Arm_Open_Palm_Kettlebell_Clean':zij(zwaai({armA:{r:[-60,-70]}}),staan({armV:{r:[-62,80],hand:'open',h:10}}),per(kbV(-90),g=>kettlebell([g.GV[0]+3,g.GV[1]+3],90))),
 Open_Palm_Kettlebell_Clean:zij(buk(34,22,22,{arm:{p:[10,25]}}),staan({armV:{r:[-62,80],hand:'open',h:10}}),per(kbV(-90),g=>kettlebell([g.GV[0]+3,g.GV[1]+3],90))),
 'One-Arm_Kettlebell_Snatch':zij(zwaai({armA:{r:[-60,-70]}}),staan({armV:HOOG}),kb1),
 Double_Kettlebell_Snatch:zij(zwaai(),staan({arm:HOOG}),kb2),
 'One-Arm_Kettlebell_Split_Snatch':zij(zwaai({armA:{r:[-60,-70]}}),split({armV:HOOG}),kb1),
 'One-Arm_Kettlebell_Clean_and_Jerk':zij(zwaai({armA:{r:[-60,-70]}}),kwart({armV:HOOG,romp:88}),kb1),
 'One-Arm_Kettlebell_Jerk':zij(kwart({armV:REK}),staan({armV:HOOG}),kb1),
 'One-Arm_Kettlebell_Split_Jerk':zij(kwart({armV:REK}),split({armV:HOOG}),kb1),
 'One-Arm_Kettlebell_Push_Press':zij(kwart({armV:REK}),staan({armV:HOOG}),kb1),
 Double_Kettlebell_Jerk:zij(kwart({arm:REK}),kwart({arm:HOOG,romp:88}),kb2),
 'Two-Arm_Kettlebell_Jerk':zij(staan({arm:REK}),kwart({arm:HOOG,romp:88}),kb2),
 Double_Kettlebell_Push_Press:zij(kwart({arm:REK}),staan({arm:HOOG}),kb2),
 Kettlebell_Thruster:zij(diepRechtop({arm:REK}),staan({arm:HOOG}),kb2),
 Front_Squats_With_Two_Kettlebells:zij(staan({arm:REK}),diepRechtop({arm:REK}),kb2),
 'One-Arm_Overhead_Kettlebell_Squats':zij(staan({armV:HOOG}),diepRechtop({armV:{r:[90,90]},armA:{r:[-20,10]}}),kb1),
 // doorgeven
 Kettlebell_Figure_8:zij(buk(30,20,16,{armV:{p:[16,34]},armA:{p:[-6,40]}}),buk(30,20,16,{armV:{p:[2,42]},armA:{p:[-24,36]}}),per(kbV(),kbA())),
 Kettlebell_Pass_Between_The_Legs:zij(half({armV:{p:[14,46]},armA:{r:[-80,-60]}}),half({armV:{r:[-70,-40]},armA:{p:[-26,44]}}),per(kbV(),kbA())),
 Lunge_Pass_Through:zij(staan({armV:HANG}),uitval({armV:{p:[26,30]},armA:{p:[4,34]}}),per(kbV(),g=>kettlebell([16,22],-90))),
 // op de grond
 Alternating_Floor_Press:zij(samen(LIG,{armV:DRUK_HOOG,armA:DRUK_LAAG}),samen(LIG,{armV:DRUK_LAAG,armA:DRUK_HOOG}),kb2),
 'One-Arm_Kettlebell_Floor_Press':zij(samen(LIG,{been:{p:[84,ENKEL+2]},armV:DRUK_LAAG,armA:{r:[-10,-4]}}),samen(LIG,{been:{p:[84,ENKEL+2]},armV:DRUK_HOOG,armA:{r:[-10,-4]}}),kb1),
 'Leg-Over_Floor_Press':zij(samen(LIG,{beenA:{p:[84,ENKEL+2]},beenV:{p:[52,ENKEL+6]},armV:DRUK_LAAG,armA:{r:[-10,-4]}}),samen(LIG,{beenA:{p:[84,ENKEL+2]},beenV:{p:[52,ENKEL+6]},armV:DRUK_HOOG,armA:{r:[-10,-4]}}),kb1),
 'Extended_Range_One-Arm_Kettlebell_Floor_Press':zij(samen(LIG,{armV:{r:[-34,90],len:[0.75,1]},armA:{r:[-10,-4]}}),samen(LIG,{romp:180,krom:-14,armV:{r:[96,92]},armA:{r:[-10,-4]}}),kb1),
 'Kettlebell_Turkish_Get-Up_Lunge_style':zij(samen(LIG,{beenA:{p:[84,ENKEL+2]},armV:DRUK_HOOG,armA:{r:[-10,-4]}}),samen({heup:[0,50],romp:90,beenV:plat(34),beenA:{r:[-92,172],v:-90},armV:HOOG,armA:{r:[-80,-70]}}),kb1),
 'Kettlebell_Turkish_Get-Up_Squat_style':zij(samen(LIG,{beenA:{p:[84,ENKEL+2]},armV:DRUK_HOOG,armA:{r:[-10,-4]}}),diepRechtop({armV:{r:[90,90]},armA:{r:[-30,4]}}),kb1),
 Plyo_Kettlebell_Pushups:zij({heup:[0,40],romp:14,nek:12,been:{r:[194,188],v:-80},armV:{p:[46,25]},armA:{w:[50,3.5],h:0,hand:'open'}},{heup:[2,24],romp:6,nek:16,been:{r:[188,184],v:-80},armV:{p:[46,25],b:1},armA:{w:[50,3.5],h:0,hand:'open',b:1}},()=>kettlebell([46,25],-90,{diepte:ACHTER})),
 Alternating_Renegade_Row:zij({heup:[0,48],romp:14,nek:12,been:{r:[196,190],v:-80},arm:{p:[47,25]}},{heup:[0,48],romp:14,nek:12,been:{r:[196,190],v:-80},armA:{p:[47,25]},armV:{r:[-150,-40]}},per(()=>kettlebell([47,25],-90,{diepte:ACHTER}),g=>[...kettlebell([47,25],-90,{diepte:ACHTER}),...kettlebell(g.GV,-90)])),
 Alternating_Kettlebell_Row:zij(buk(24,16,10,{arm:{p:[14,40]}}),buk(24,16,10,{armA:{p:[14,40]},armV:{r:[-150,-62]}}),kb2),
 // boven het hoofd strekken
 Kettlebell_Overhead_Triceps_Extension:zij(staan({arm:{r:[84,88]}}),staan({arm:{r:[78,-112]}}),per(g=>kettlebell(g.GV,90),g=>kettlebell(g.GV,-90,{diepte:ACHTER}))),
 Kettlebell_Halo_With_Overhead_Extension:zij(staan({arm:{r:[76,-116]}}),staan({arm:{r:[84,88]}}),per(g=>kettlebell(g.GV,-90,{diepte:ACHTER}),g=>kettlebell(g.GV,90))),
};
