// Sprongen, loopdrills en worpen met een medicijnbal. Een dunne lijn toont de grond, zodat je ziet wie in de lucht hangt.
import {samen,staan,kwart,half,uitval,loop,buk,opTenen,plat,tenen,hoger,sprong,sprongKnie,sprongHiel,aanzet,landing,ARMEN_TERUG,ARMEN_VOOR,ARMEN_OP,HEUP,ENKEL,voorStaan,voorBreed,voorHurk,alles,per} from '../houdingen.mjs';
import {kist,kegel,horde,grond,medbal,muur,dumbbell,dumbbellKop,draad,vlak,TUSSEN,VOOR} from '../spullen.mjs';

const vloer=(x0=-70,x1=150)=>()=>grond(x0,x1);
const zij=(a,b,spullen=vloer())=>({aanzicht:'zij',poses:[a,b],spullen});
const voor=(a,b,spullen=vloer(-90,110))=>({aanzicht:'voor',poses:[a,b],spullen});
const met=(...dingen)=>alles(vloer(-90,190),...dingen.map(d=>()=>d));
// Lopen: een knie hoog, het andere been duwt af.
const KNIE_OP={r:[-16,-98],v:-22},AFZET=tenen(-16,-42),HIEL_OP={r:[-112,150],v:-160};
const ren=(fase,extra={})=>samen({heup:[0,HEUP+1],romp:82},fase?{beenA:KNIE_OP,beenV:AFZET,armA:{r:[-140,-70]},armV:{r:[-30,62]}}:{beenV:KNIE_OP,beenA:AFZET,armV:{r:[-140,-70]},armA:{r:[-30,62]}},extra);
const KNIEL={heup:[0,50],romp:90,beenV:plat(34),beenA:{r:[-92,172],v:-168}};
const KNIEL2={heup:[0,49.5],romp:90,been:{r:[-90,180],v:-170}};
const LIG={heup:[0,12.5],romp:180,been:{p:[47,ENKEL]}};
const bij=(dx=0,dy=0)=>g=>medbal([g.GV[0]+dx,g.GV[1]+dy]);
const los=(x,y)=>()=>medbal([x,y]);
const worp=(a,b,spullen)=>zij(a,b,alles(vloer(-70,190),spullen));
const hek=x=>[draad([[[x-18,0],[x-18,24],[x+18,24],[x+18,0]]],2)];

export default {
 // springen
 Rocket_Jump:zij(aanzet(),sprong(30)),
 Knee_Tuck_Jump:zij(aanzet(),sprongKnie(36)),
 Double_Leg_Butt_Kick:zij(kwart({arm:ARMEN_TERUG}),sprongHiel(28)),
 Single_Leg_Butt_Kick:zij(kwart({beenA:{r:[-76,-118],v:-40},arm:ARMEN_TERUG}),samen(sprongHiel(24),{beenA:{r:[-72,-112],v:-50}})),
 Standing_Long_Jump:zij(aanzet(),{heup:[72,HEUP+20],romp:68,nek:10,been:{r:[-38,-102],v:-18},arm:{r:[38,44]}},vloer(-70,190)),
 Scissors_Jump:zij(uitval({arm:ARMEN_TERUG}),{heup:[0,HEUP+16],romp:90,beenV:{r:[-108,-118],v:-100},beenA:{r:[-64,-96],v:-30},arm:ARMEN_OP}),
 Split_Jump:zij(uitval({armV:{r:[-130,-80]},armA:{r:[-40,50]}}),{heup:[0,HEUP+18],romp:90,beenV:{r:[-52,-82],v:-25},beenA:{r:[-126,-142],v:-120},armA:{r:[-130,-80]},armV:{r:[-40,50]}}),
 Front_Box_Jump:zij(aanzet(),hoger(landing(),50,82),met(kist(52,112,50))),
 Box_Jump_Multiple_Response:zij(aanzet(),hoger(sprongKnie(44),0,48),met(kist(60,120,50))),
 Quick_Leap:zij(hoger(landing(),45,62),hoger(sprong(72),0,128),met(kist(32,92,45))),
 Bench_Jump:zij(aanzet(),hoger(sprongKnie(40),0,64),met(kist(46,82,44))),
 Front_Cone_Hops_or_hurdle_hops:zij(aanzet(),hoger(sprongKnie(30),0,52),met(kegel(50))),
 Hurdle_Hops:zij(aanzet(),hoger(sprongKnie(44),0,54),met(horde(52,50))),
 Depth_Jump_Leap:zij(hoger(staan(),36,-34),hoger(sprong(34,{romp:78,arm:{r:[58,64]}}),0,44),met(kist(-56,-14,36),kist(120,170,62))),
 Linear_Depth_Jump:zij(hoger(staan(),40,-44),hoger(sprongKnie(40),0,58),met(kist(-64,-24,40),kist(110,160,40))),
 Box_Skip:zij(ren(0),hoger(samen(ren(1),{beenV:plat(0)}),40,78),met(kist(50,106,40))),
 Bench_Sprint:zij({heup:[0,HEUP+3],romp:86,beenV:{p:[30,48]},beenA:tenen(-8,-30),armV:{r:[-130,-70]},armA:{r:[-30,60]}},{heup:[0,HEUP+3],romp:86,beenA:{p:[30,48]},beenV:tenen(-8,-30),armA:{r:[-130,-70]},armV:{r:[-30,60]}},met(kist(18,62,40))),
 'Single_Leg_Push-off':zij({heup:[-2,HEUP+2],romp:84,beenV:{p:[24,44]},beenA:plat(-12),arm:ARMEN_TERUG},{heup:[14,HEUP+50],romp:90,beenV:tenen(24,-48,36),beenA:{r:[-84,-94],v:-55},arm:ARMEN_OP},met(kist(8,52,36))),
 'Single-Leg_Stride_Jump':zij({heup:[-2,HEUP+2],romp:84,beenV:{p:[24,44]},beenA:plat(-12),arm:ARMEN_TERUG},{heup:[14,HEUP+50],romp:90,beenV:tenen(24,-48,36),beenA:KNIE_OP,arm:ARMEN_OP},met(kist(8,52,36))),
 Stride_Jump_Crossover:zij({heup:[-2,HEUP+2],romp:84,beenV:{p:[24,44]},beenA:plat(-12),arm:ARMEN_TERUG},hoger(sprongKnie(54),0,30),met(kist(8,52,36))),
 'Single-Leg_Hop_Progression':zij(zak1(),hoger(samen(zak1(),{beenV:{r:[-70,-100],v:-40},arm:ARMEN_OP}),30,52),met(kegel(48))),
 Dumbbell_Seated_Box_Jump:zij({heup:[-20,53],romp:82,been:{p:[20,ENKEL]},arm:{r:[-66,64]}},hoger(landing({arm:{r:[-66,64]}}),50,108),alles(vloer(-90,190),()=>[...kist(-46,-4,44),...kist(80,140,50)],g=>dumbbellKop(g.GV))),
 'Incline_Push-Up_Depth_Jump':zij({heup:[0,37],romp:-4,nek:22,been:{r:[176,174],v:-82},arm:{w:[50,3.5],h:0,hand:'open'}},{heup:[0,52],romp:6,nek:16,been:{r:[186,183],v:-82},arm:{w:[52,15.5],h:0,hand:'open'}},met(kist(-112,-68,31),kist(32,70,12))),
 Drop_Push:zij({heup:[0,56],romp:14,nek:14,been:{r:[203,198],v:-80},arm:{w:[47,25.5],h:0,hand:'open'}},{heup:[0,27],romp:5,nek:18,been:{r:[189,186],v:-80},arm:{w:[47,3.5],h:0,hand:'open'}},met(kist(30,64,22))),
 Vertical_Swing:zij(buk(46,14,8,{arm:{p:[-12,48]}}),sprong(8,{arm:{r:[84,88]}}),alles(vloer(),g=>dumbbell(g.GV,g.hV+90))),
 // zijwaarts, van voren gezien
 Star_Jump:voor(samen(voorHurk(28,14),{arm:{r:[-70,-95]}}),{heup:[0,HEUP+28],arm:{r:[48,50]},been:{r:[-62,-64],voet:'hang'}}),
 Lateral_Box_Jump:voor(samen(voorHurk(24,13),{arm:{r:[-110,-95]}}),hoger(samen(voorHurk(20,13),{arm:{r:[-40,-30]}}),45,66),alles(vloer(-60,130),()=>kist(36,98,45))),
 Lateral_Cone_Hops:voor(samen(voorHurk(24,12),{arm:{r:[-110,-95]}}),{heup:[44,HEUP+28],romp:86,arm:{r:[-30,20]},been:{r:[-84,-96],len:[0.62,1],voet:'hang'}},alles(vloer(-60,120),()=>kegel(44))),
 'Side_Hop-Sprint':voor(samen(voorHurk(24,12),{arm:{r:[-110,-95]}}),{heup:[46,HEUP+32],romp:84,arm:{r:[-30,20]},been:{r:[-84,-96],len:[0.55,1],voet:'hang'}},alles(vloer(-60,120),()=>hek(46))),
 Side_Standing_Long_Jump:voor(samen(voorHurk(26,12),{arm:{r:[-110,-95]}}),{heup:[62,HEUP+16],romp:82,arm:{r:[20,30]},been:{r:[-80,-98],len:[0.6,1],voet:'hang'}},vloer(-60,140)),
 Side_to_Side_Box_Shuffle:voor({heup:[-20,HEUP+8],romp:94,beenL:{p:[-46,ENKEL]},beenR:{p:[0,34]},arm:{r:[-60,-20]}},{heup:[20,HEUP+8],romp:86,beenR:{p:[46,ENKEL]},beenL:{p:[0,34]},arm:{r:[-60,-20]}},alles(vloer(-80,80),()=>kist(-24,24,26))),
 'Single-Leg_Lateral_Hop':voor({heup:[-34,HEUP-10],beenL:{p:[-38,ENKEL]},beenR:{r:[-70,-100],len:[0.7,1],voet:'hang'},arm:{r:[-70,-40]}},{heup:[6,HEUP+26],beenL:{r:[-96,-88],voet:'hang'},beenR:{r:[-70,-100],len:[0.7,1],voet:'hang'},arm:{r:[-20,30]}},alles(vloer(-80,80),()=>kegel(0))),
 Carioca_Quick_Step:voor(samen(voorHurk(14,16),{arm:{r:[-60,-10]}}),{heup:[-8,HEUP-6],beenL:{p:[-14,ENKEL]},beenR:{r:[-48,-92],len:[0.7,1],voet:'hang'},armR:{r:[-100,-80]},armL:{r:[-40,40]}},vloer(-70,70)),
 // lopen
 Alternate_Leg_Diagonal_Bound:zij(ren(0,{romp:76}),hoger(ren(1,{romp:78,beenV:{r:[-128,-150],v:-130}}),12,60),vloer(-70,160)),
 Fast_Skipping:zij(ren(0,{beenA:tenen(0,-40,3)}),ren(1,{beenV:tenen(0,-40,3)})),
 Moving_Claw_Series:zij(ren(0),ren(0,{beenV:plat(16),beenA:HIEL_OP,heup:[0,HEUP-3]})),
 'Single-Cone_Sprint_Drill':zij(ren(0),ren(1),met(kegel(48))),
 Kneeling_Arm_Drill:zij(samen(KNIEL,{armV:{r:[-150,-64]},armA:{r:[-24,66]}}),samen(KNIEL,{armA:{r:[-150,-64]},armV:{r:[-24,66]}})),
 'Linear_3-Part_Start_Technique':zij({heup:[-12,80],romp:10,nek:32,beenV:plat(8),beenA:tenen(-34,-62),armV:{p:[50,5]},armA:{r:[168,150]}},{heup:[18,84],romp:48,nek:16,beenV:KNIE_OP,beenA:tenen(-30,-56),armV:{r:[-150,-70]},armA:{r:[-10,70]}},vloer(-80,120)),
 Linear_Acceleration_Wall_Drill:zij({heup:[-5,88],romp:58,nek:14,beenV:{r:[-14,-100],v:-20},beenA:tenen(-52,-52),arm:{p:[72,136]}},{heup:[-5,88],romp:58,nek:14,beenA:{r:[-14,-100],v:-20},beenV:tenen(-52,-52),arm:{p:[72,136]}},alles(vloer(-90,80),()=>muur(78,0,190))),
 // medicijnbal
 Medicine_Ball_Chest_Pass:worp(staan({arm:{r:[-62,72]}}),staan({romp:84,arm:{r:[-2,2]}}),per(bij(),los(104,140))),
 Chest_Push_single_response:worp(half({arm:{r:[-62,72]}}),samen(loop(0),{romp:70,arm:{r:[8,10]}}),per(bij(),los(116,150))),
 Chest_Push_multiple_response:worp(samen(KNIEL2,{arm:{r:[-62,72]}}),samen(KNIEL2,{heup:[6,46],romp:52,nek:14,arm:{r:[6,8]}}),per(bij(),los(124,110))),
 Chest_Push_with_Run_Release:worp(half({arm:{p:[20,48]}}),samen(loop(1),{romp:64,arm:{r:[14,16]}}),per(bij(),los(120,152))),
 Chest_Push_from_3_point_stance:worp({heup:[-12,80],romp:12,nek:30,beenV:plat(8),beenA:tenen(-34,-62),armV:{p:[48,5]},armA:{r:[-110,-60]}},samen(loop(0),{romp:58,nek:12,arm:{r:[12,14]}}),per(los(74,11.5),los(122,140))),
 Return_Push_from_Stance:worp(half({arm:{r:[-50,40]}}),half({romp:72,arm:{r:[4,6]}}),per(los(96,128),los(118,134))),
 Catch_and_Overhead_Throw:worp(staan({romp:97,arm:{r:[84,150]}}),samen(loop(0),{romp:76,arm:{r:[24,26]}}),per(bij(),alles(los(112,166),()=>muur(176)))),
 'Standing_Two-Arm_Overhead_Throw':worp(opTenen({romp:99,arm:{r:[92,118]}}),samen(loop(0),{romp:74,arm:{r:[-10,-6]}}),per(bij(),los(104,150))),
 Backward_Medicine_Ball_Throw:worp(half({arm:{p:[14,42]}}),opTenen({romp:99,arm:{r:[98,102]}}),per(bij(),los(-44,236))),
 Medicine_Ball_Scoop_Throw:worp(half({arm:{p:[14,42]}}),opTenen({arm:{r:[52,56]}}),per(bij(),los(74,224))),
 Overhead_Slam:worp(opTenen({arm:{r:[86,90]}}),half({romp:60,arm:{p:[24,52]}}),per(bij(),los(30,13))),
 'One-Arm_Medicine_Ball_Slam':worp(opTenen({armV:{r:[86,90]},armA:{r:[-80,-50]}}),half({romp:60,armV:{p:[24,52]},armA:{r:[-120,-80]}}),per(bij(),los(30,13))),
 Supine_Chest_Throw:worp(samen(LIG,{arm:{r:[-24,96],len:[0.6,1]}}),samen(LIG,{arm:{r:[90,90]}}),per(bij(0,2),g=>medbal([g.GV[0],g.GV[1]+34]))),
 'Supine_Two-Arm_Overhead_Throw':worp(samen(LIG,{arm:{r:[176,178]}}),samen(LIG,{arm:{r:[58,60]}}),per(bij(),g=>medbal([g.GV[0]+34,g.GV[1]+30]))),
 'Supine_One-Arm_Overhead_Throw':worp(samen(LIG,{armV:{r:[176,178]},armA:{r:[-10,-4]}}),samen(LIG,{armV:{r:[58,60]},armA:{r:[-10,-4]}}),per(bij(),g=>medbal([g.GV[0]+34,g.GV[1]+30]))),
 Medicine_Ball_Full_Twist:voor(samen(voorBreed(20),{armR:{r:[6,8]},armL:{r:[168,172]},romp:88}),samen(voorBreed(20),{armL:{r:[6,8]},armR:{r:[168,172]},romp:92}),per(g=>medbal(g.GR),g=>medbal(g.GL))),
};
function zak1(){return {heup:[0,HEUP-8],romp:82,beenV:plat(0),beenA:{r:[-34,-112],v:-30},arm:ARMEN_TERUG};}
