// Strongman, slee, touw en grip: stenen, vaten, een juk, een band, een slee die je duwt of trekt.
import {samen,staan,kwart,zak,buk,loop,plat,tenen,HEUP,ENKEL,RACK_LAAG,BOVEN,achterNek,alles,per,voorStaan,voorHurk} from '../houdingen.mjs';
import {steen,plaat,vat,zandzak,stam,bandLiggend,slee,kist,trap,touw,moker,bokszak,elastiek,dumbbell,dumbbellKop,vlak,draad,schijf,plaatOpKant,kring,ACHTER,TUSSEN,VOOR} from '../spullen.mjs';
import {rechthoek,cirkel,stap} from '../meetkunde.mjs';

const zij=(a,b,spullen)=>({aanzicht:'zij',poses:[a,b],spullen});
const voor=(a,b,spullen)=>({aanzicht:'voor',poses:[a,b],spullen});
// Bukken bij iets dat op de grond ligt, en ermee rechtop staan tegen de borst.
const bijGrond=(doel,extra={})=>samen({heup:[-24,62],romp:24,nek:22,been:plat(),arm:{p:doel}},extra);
const tegenBorst=(doel,extra={})=>staan(samen({romp:97,arm:{p:doel}},extra));
const lijn=(a,b,diepte=3)=>[draad([[a,b]],diepte)];
// Een slee met een hoge duwstang.
const duwslee=x=>[vlak([rechthoek([x+18,3.4],78,6.8,0,3),rechthoek([x,52],4.6,98,0,1.5),rechthoek([x+28,14],34,5.4,0,2),rechthoek([x+28,20.4],28,5.4,0,2)],2)];
const auto=(x,y)=>[vlak([rechthoek([x,y+26],150,40,0,14),rechthoek([x-10,y+56],80,26,0,10)],2,[[[x-44,y+46],[x+24,y+46]]]),vlak([cirkel([x-48,y+6],15),cirkel([x+48,y+6],15)],2.2,[kring([x-48,y+6],6),kring([x+48,y+6],6)])];
const raam=(y,x=4)=>[draad([[[x-78,y],[x+78,y]],[[x-70,y],[x-70,y-30]],[[x+70,y],[x+70,y-30]]],TUSSEN),vlak([rechthoek([x-84,y+2],5,34,0,2),rechthoek([x+84,y+2],5,34,0,2)],TUSSEN+0.1)];
const juk=g=>{const p=achterNek(g);return [vlak([rechthoek([p[0],(p[1]+16)/2],5.4,p[1]-16,0,1.5),rechthoek([p[0],15],64,5,0,2),rechthoek([p[0],26],30,13,0,2)],ACHTER),vlak([cirkel(p,4)],TUSSEN)];};
const HARNAS=g=>g.opRomp(14,-9.5);

export default {
 Atlas_Stones:zij(bijGrond([32,14]),tegenBorst([32,112]),per(()=>steen([14,24],24,TUSSEN),()=>steen([19,122],24,TUSSEN))),
 Atlas_Stone_Trainer:zij(bijGrond([30,16]),tegenBorst([30,114]),per(()=>plaat([14,22],22),()=>plaat([18,122],22))),
 Keg_Load:zij(bijGrond([36,30],{heup:[-22,66],romp:28}),tegenBorst([34,110]),per(()=>[...vat([18,29],{b:40,h:58,diepte:TUSSEN}),...kist(70,140,112)],()=>[...vat([19,120],{b:40,h:58,draai:14,diepte:TUSSEN}),...kist(70,140,112)])),
 Sandbag_Load:zij(bijGrond([36,13]),tegenBorst([34,108]),per(()=>[...zandzak([18,17],{diepte:TUSSEN}),...kist(70,140,112)],()=>[...zandzak([19,118],{draai:12,diepte:TUSSEN}),...kist(70,140,112)])),
 Log_Lift:zij(kwart(RACK_LAAG),staan(BOVEN),g=>stam(g.GV,15,TUSSEN)),
 Circus_Bell:zij(kwart({armV:{r:[-66,102]},armA:{r:[-70,-30]}}),staan({armV:{r:[88,90]},armA:{r:[-60,-20]},romp:93}),g=>dumbbell(g.GV,0,{kop:[13,25],uit:16.5,diepte:VOOR})),
 Conans_Wheel:zij(loop(0,{arm:{r:[-72,58]}}),loop(1,{arm:{r:[-72,58]}}),g=>[...schijf([g.EV[0]+3,g.EV[1]+3],17),vlak([cirkel([g.EV[0]+3,g.EV[1]+3],3.8)],VOOR)]),
 Crucifix:voor(voorStaan(),voorStaan({arm:{r:[1,2]}}),g=>[...dumbbellKop(g.GR),...dumbbellKop(g.GL)]),
 Rickshaw_Carry:zij(loop(0,{arm:{p:[4,80]}}),loop(1,{arm:{p:[4,80]}}),g=>raam(g.GV[1])),
 Rickshaw_Deadlift:zij(zak(36,15,60,{arm:{p:[4,44]},nek:14}),staan({arm:{p:[4,80]}}),g=>raam(g.GV[1])),
 Car_Deadlift:zij({heup:[-22,58],romp:40,nek:24,been:plat(),arm:{p:[6,38]}},staan({arm:{p:[6,80]}}),g=>[...lijn(g.GV,[g.GV[0]-150,g.GV[1]-8],TUSSEN),...auto(-250,g.GV[1]-36)]),
 Power_Stairs:zij({heup:[-20,60],romp:36,nek:22,been:plat(),arm:{p:[12,36]}},staan({romp:102,arm:{p:[28,74]}}),per(()=>[...trap(48,{treden:3,b:38,h:22}),...kist(-4,28,26,TUSSEN)],()=>[...trap(48,{treden:3,b:38,h:22}),...kist(14,46,26,TUSSEN,36)])),
 Tire_Flip:zij({heup:[-14,46],romp:50,nek:16,been:plat(),arm:{p:[30,7]}},{heup:[26,80],romp:60,nek:14,beenV:plat(42),beenA:tenen(2,-50),arm:{p:[70,98]}},per(()=>bandLiggend([88,17]),()=>[vlak([rechthoek([127,58],118,34,125,15)],2)])),
 Yoke_Walk:zij(loop(0,{arm:{p:g=>[achterNek(g)[0]+3,112],b:1}}),loop(1,{arm:{p:g=>[achterNek(g)[0]+3,112],b:1}}),juk),
 // slee
 Sled_Push:zij({heup:[-6,74],romp:40,nek:22,beenV:plat(8),beenA:tenen(-62,-56),arm:{p:[84,92]}},{heup:[-6,74],romp:40,nek:22,beenA:plat(8),beenV:tenen(-62,-56),arm:{p:[84,92]}},()=>duwslee(88)),
 'Sled_Drag_-_Harness':zij(loop(0,{romp:64,heup:[0,HEUP-7],nek:14,armV:{r:[-50,20]},armA:{r:[-130,-80]}}),loop(1,{romp:64,heup:[0,HEUP-7],nek:14,armA:{r:[-50,20]},armV:{r:[-130,-80]}}),g=>[...slee(-190),...lijn(HARNAS(g),[-190,34])]),
 Bear_Crawl_Sled_Drags:zij({heup:[0,64],romp:-10,nek:30,armV:{w:[62,3.5],h:0,hand:'open'},armA:{w:[44,3.5],h:0,hand:'open'},beenV:tenen(-26,-70),beenA:tenen(-58,-70)},{heup:[0,64],romp:-10,nek:30,armA:{w:[62,3.5],h:0,hand:'open'},armV:{w:[44,3.5],h:0,hand:'open'},beenA:tenen(-26,-70),beenV:tenen(-58,-70)},g=>[...slee(-200),...lijn(g.opRomp(8,-10),[-200,34])]),
 Backward_Drag:zij(loop(0,{romp:106,heup:[0,HEUP-8],arm:{p:[34,96]}}),loop(1,{romp:106,heup:[0,HEUP-8],arm:{p:[34,96]}}),g=>[...slee(175),...lijn(g.GV,[175,34])]),
 Sled_Overhead_Backward_Walk:zij(loop(0,{romp:100,arm:{r:[78,82]}}),loop(1,{romp:100,arm:{r:[78,82]}}),g=>[...slee(190),...lijn(g.GV,[190,34])]),
 Sled_Overhead_Triceps_Extension:zij(samen(loop(0),{romp:72,arm:{r:[62,196]}}),samen(loop(0),{romp:72,arm:{r:[60,58]}}),g=>[...slee(-190),...lijn(g.GV,[-190,34])]),
 Sled_Reverse_Flye:zij(kwart({romp:92,arm:{p:[44,92]}}),kwart({romp:96,arm:{r:[176,172],len:[0.36,0.36]}}),g=>[...slee(175),...lijn(g.GV,[175,34])]),
 Sled_Row:zij(kwart({romp:94,arm:{p:[50,100]}}),kwart({romp:100,arm:{r:[-152,-8]}}),g=>[...slee(175),...lijn(g.GV,[175,34])]),
 Forward_Drag_with_Press:zij(samen(loop(0),{romp:64,heup:[0,HEUP-7],nek:14,arm:{r:[-128,24]}}),samen(loop(0),{romp:64,heup:[0,HEUP-7],nek:14,arm:{r:[-8,-2]}}),g=>[...slee(-190),...lijn(g.GV,[-190,34])]),
 // hamer, zak, touw
 Sledgehammer_Swings:zij(staan({romp:96,arm:{r:[104,128]}}),buk(58,6,10,{arm:{p:[46,52]}}),per(g=>[...bandLiggend([92,17]),...moker(g.GV,stap(g.GV,128,62),VOOR)],g=>[...bandLiggend([92,17]),...moker(g.GV,[74,37],VOOR)])),
 Heavy_Bag_Thrust:zij(samen(loop(0),{armV:{p:[42,124]},armA:{r:[-110,-30]}}),samen(loop(0),{romp:80,armV:{p:[72,128]},armA:{r:[-130,-60]}}),per(()=>bokszak([62,116]),()=>[...lijn([62,236],[94,170]),vlak([rechthoek([104,122],36,100,-12,13)],2.1)])),
 Rope_Climb:zij({arm:{r:[86,90]},anker:['GV',[6,224]],been:{r:[-62,-124],v:-70}},{arm:{r:[70,-118]},anker:['GV',[6,224]],been:{r:[-40,-128],v:-70}},()=>touw(6,-4,262,TUSSEN)),
 London_Bridges:zij({heup:[0,HEUP+40],been:plat(0),arm:{p:[10,186]}},{heup:[-52,HEUP+14],romp:148,nek:-10,been:{p:[0,48]},arm:{p:[6,196]}},()=>[...kist(-16,22,40),...touw(8,150,268,TUSSEN)]),
 // grip en polsen
 Plate_Pinch:voor(samen(voorHurk(34,20),{arm:{p:[26,34]}}),voorStaan(),g=>[...plaatOpKant([g.GR[0],g.GR[1]-14],16,90),...plaatOpKant([g.GL[0],g.GL[1]-14],16,90)]),
 Standing_Olympic_Plate_Hand_Squeeze:zij(staan({armV:{r:[-90,-90],hand:'open'}}),staan(),per(g=>plaat([g.GV[0],g.GV[1]-24],21,VOOR),g=>plaat([g.GV[0],g.GV[1]-19],21,VOOR))),
 Wrist_Roller:zij(staan({arm:{r:[-4,2]}}),staan({arm:{r:[-4,2]}}),per(g=>[...lijn(g.GV,[g.GV[0],g.GV[1]-72],VOOR),...plaat([g.GV[0],g.GV[1]-80],9,VOOR),vlak([cirkel(g.GV,3)],VOOR)],g=>[...lijn(g.GV,[g.GV[0],g.GV[1]-24],VOOR),...plaat([g.GV[0],g.GV[1]-32],9,VOOR),vlak([cirkel(g.GV,3)],VOOR)])),
 Wrist_Rotations_with_Straight_Bar:zij(staan({arm:{r:[-84,-72]}}),staan({arm:{r:[-84,-72],h:-18}}),g=>schijf(g.GV,12)),
};
