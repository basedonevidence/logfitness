// Krachtoefeningen waar Workout Guide geen tekening voor heeft: op een bank, op de grond, aan een kabel, staand.
import {samen,staan,kwart,half,diep,diepRechtop,zak,buk,loop,plat,tenen,opTenen,HEUP,ENKEL,RACK,BOVEN,NEK,achterNek,alles,per,voorStaan,voorBreed,voorHurk} from '../houdingen.mjs';
import {schijf,halterVoor,dumbbell,dumbbellKop,plaat,plaatOpKant,bal,bank,schuineBank,kist,paal,toren,katrolPunt,elastiek,rekstokKop,smith,rol,kussen,zitje,vlak,draad,ACHTER,TUSSEN,VOOR} from '../spullen.mjs';
import {rechthoek,cirkel,balk,stap,boogLijn} from '../meetkunde.mjs';

const zij=(a,b,spullen)=>({aanzicht:'zij',poses:[a,b],spullen});
const voor=(a,b,spullen)=>({aanzicht:'voor',poses:[a,b],spullen});
const lijn=(a,b,diepte=3,dun=true)=>[draad([[a,b]],diepte,dun)];
const BANK_H=44;
// Liggen: op de rug op de grond (knieën gebogen of benen gestrekt), op de rug op een bank, op de buik.
const LIG={heup:[0,12.5],romp:180,been:{p:[47,ENKEL]}};
const LIG_RECHT={heup:[0,12.5],romp:180,been:{r:[-6,-3],v:78}};
const OPBANK={heup:[0,BANK_H+12.5],romp:180,been:{p:[46,ENKEL]}};
const eenBank=(x=-28,lengte=122)=>()=>bank({x,lengte});
const BUIK_BANK=(h=BANK_H)=>({heup:[0,h+12.5],romp:0,nek:8,been:{r:[181,180],v:-172}});
// Schuin: op de rug tegen een schuine leuning, of met de borst tegen een schuine bank.
const SCHUIN={heup:[0,47],romp:130,been:{p:[44,ENKEL]}};
const schuin=()=>schuineBank({scharnier:[-3.5,31.5],richting:130,lang:96});
const BUIK_SCHUIN={heup:[0,62],romp:40,nek:22,beenV:tenen(-44,-58),beenA:tenen(-56,-58)};
const buikBank=()=>schuineBank({scharnier:[1.6,44.5],richting:40,lang:82,zitting:false});
// Decline: het hoofd ligt lager dan de heup, de knieën haken over het hoge eind.
const DECLINE={heup:[0,80],romp:197,been:{r:[-8,-92],v:0}};
const declineBank=()=>[vlak([rechthoek([6,32],4.2,60,0,0.5),rechthoek([-74,17],4.2,32,0,0.5),rechthoek([-34,1.6],112,3.2,0,1.2)],2),vlak([balk([14,67],[-84,37.5],7,2.6)],2.2),vlak([cirkel([35,29],5)],2.3)];
const ZIT={heup:[0,50],romp:90,been:{r:[1,-89]}};
const kruk=()=>kist(-20,16,40);
const HOOFD={p:g=>g.C,b:-1};                     // handen achter het hoofd
const BORST=g=>g.opRomp(40,15);                   // voor de borst
const PLANK_ONDERARM={heup:[0,28],romp:8,nek:14,been:{r:[189,186],v:-80},arm:{r:[-88,2],hand:'open'}};
const PLANK={heup:[0,40],romp:14,nek:12,been:{r:[194,188],v:-80},arm:{w:[47,3.5],h:0,hand:'open'}};
const dbV=g=>dumbbellKop(g.GV),db2=g=>[...dumbbellKop(g.GA,{diepte:ACHTER}),...dumbbellKop(g.GV)];
const dbLangs=g=>dumbbell(g.GV,g.hV+90);
const kleineHalter=g=>schijf(g.GV,13);
const greep=g=>[vlak([cirkel(g.GV,2.8)],VOOR)];
// Op de zij, van voren gezien: het hoofd ligt rechts, de bovenste arm en het bovenste been zijn de linkse.
const ZIJLIG=(hoogte=18,extra={})=>samen({heup:[0,hoogte],romp:0,beenR:{r:[181,180],voet:'punt'},beenL:{r:[0,0],voet:'punt'},armR:{r:[4,150]}},extra);
const halveBol=(x,r=30)=>[vlak([[...boogLijn([x,0],r,0,180,6)]],2)];

export default {
 // --- buik, op de grond ---
 '3_4_Sit-Up':zij(samen(LIG,{arm:HOOFD}),samen(LIG,{romp:120,krom:14,arm:HOOFD})),
 'Crunch_-_Hands_Overhead':zij(samen(LIG,{arm:{r:[184,182]}}),samen(LIG,{krom:38,nek:-6,arm:{r:[142,142]}})),
 Cocoons:zij(samen(LIG_RECHT,{arm:{r:[184,182]}}),{heup:[0,13],romp:180,krom:36,nek:-10,been:{r:[112,-28],v:40},arm:{p:[-10,52]}}),
 'Frog_Sit-Ups':zij(samen(LIG,{been:{r:[36,-72],len:[0.62,0.8],v:10},arm:{r:[110,104]}}),samen(LIG,{romp:104,krom:10,been:{r:[36,-72],len:[0.62,0.8],v:10},arm:{r:[-12,-8]}})),
 'Otis-Up':zij(samen(LIG,{arm:{p:BORST}}),samen(LIG,{romp:102,arm:{r:[88,90]}}),g=>plaat(g.GV,13,VOOR)),
 'Leg_Pull-In':zij(samen(LIG_RECHT,{been:{r:[7,5],v:70},arm:{r:[-5,-3]}}),samen(LIG_RECHT,{been:{r:[72,-32],v:40},arm:{r:[-5,-3]}})),
 Platform_Hamstring_Slides:zij(samen(LIG_RECHT,{arm:{r:[-5,-3]}}),samen(LIG_RECHT,{beenV:{p:[40,ENKEL],v:20},arm:{r:[-5,-3]}})),
 'Butt-Ups':zij(PLANK_ONDERARM,{heup:[-12,62],romp:-32,nek:30,been:{p:[-78,18],v:-70},arm:{r:[-88,2],hand:'open'}}),
 'Body-Up':zij(PLANK_ONDERARM,PLANK),
 Bodyweight_Flyes:zij(samen(PLANK,{heup:[0,44],arm:{p:[47,12]}}),samen(PLANK,{heup:[0,27],romp:6,been:{r:[188,184],v:-80},arm:{p:[47,12],len:[0.56,0.56]}}),()=>schijf([47,12],10)),
 One_Arm_Floor_Press:zij(samen(LIG,{armV:{r:[-28,90],len:[0.62,1]},armA:{r:[-10,-4]}}),samen(LIG,{armV:{r:[90,90]},armA:{r:[-10,-4]}}),g=>schijf(g.GV,16)),
 Lying_Cable_Curl:zij(samen(LIG_RECHT,{arm:{r:[-6,-4]}}),samen(LIG_RECHT,{arm:{r:[-8,150]}}),g=>[...toren(150,{hoog:120,katrol:18}),...lijn(g.GV,katrolPunt(150,18)),...greep(g)]),
 Smith_Machine_Leg_Press:zij({heup:[0,12.5],romp:180,been:{r:[135,40],v:172},arm:{r:[-5,-3]}},{heup:[0,12.5],romp:180,been:{r:[92,90],v:172},arm:{r:[-5,-3]}},per(()=>[...smith(5),...schijf([5,79],16)],()=>[...smith(5),...schijf([2,106],16)])),
 // --- buik, op een bank, een bal of aan een toestel ---
 'Flat_Bench_Leg_Pull-In':zij(samen(OPBANK,{been:{r:[2,0],v:64},arm:{p:[-6,BANK_H+2]}}),samen(OPBANK,{been:{r:[62,-40],v:30},arm:{p:[-6,BANK_H+2]}}),eenBank(-40,100)),
 Smith_Machine_Hip_Raise:zij(samen(OPBANK,{been:{r:[90,90],v:175},arm:{r:[-10,-30]}}),samen(OPBANK,{heup:[-6,BANK_H+27],romp:171,been:{r:[92,90],v:175},arm:{r:[-10,-30]}}),per(()=>[...bank({x:-28,lengte:122}),...smith(4),...schijf([4,152],16)],()=>[...bank({x:-28,lengte:122}),...smith(4),...schijf([-3,165],16)])),
 'Press_Sit-Up':zij(samen(DECLINE,{arm:{p:g=>g.opRomp(42,17)}}),samen(DECLINE,{romp:104,arm:{r:[88,90]}}),alles(declineBank,g=>schijf(g.GV,14))),
 Exercise_Ball_Crunch:zij({heup:[16,46],romp:162,krom:-18,nek:6,been:{p:[58,ENKEL]},arm:HOOFD},{heup:[16,46],romp:150,krom:32,nek:-6,been:{p:[58,ENKEL]},arm:HOOFD},()=>bal([-14,31],31)),
 'Exercise_Ball_Pull-In':zij({heup:[0,65],romp:-8,nek:18,been:{r:[176,174],v:-170},arm:{w:[51,3.5],h:0,hand:'open'}},{heup:[-4,96],romp:-50,nek:34,been:{r:[-64,172],v:-170},arm:{w:[30,3.5],h:0,hand:'open'}},per(()=>bal([-62,32],32),()=>bal([-14,32],32))),
 Downward_Facing_Balance:zij({heup:[-6,64],romp:-22,nek:26,been:tenen(-52,-62),arm:{w:[46,3.5],h:0,hand:'open'}},{heup:[-2,66],romp:-12,nek:22,been:{r:[176,178],v:-172},arm:{w:[50,3.5],h:0,hand:'open'}},()=>bal([0,30],30)),
 Weighted_Ball_Hyperextension:zij({heup:[0,64],romp:-42,nek:20,been:{p:[-72,18],v:-52},arm:{p:BORST}},{heup:[0,64],romp:18,nek:6,been:{p:[-72,18],v:-52},arm:{p:BORST}},g=>[...bal([4,30],30),...plaat(g.GV,12,VOOR)]),
 Physioball_Hip_Bridge:zij({heup:[4,40],romp:156,been:{p:[46,ENKEL]},arm:{r:[-150,-100]}},{heup:[8,60],romp:178,been:{p:[48,ENKEL]},arm:{r:[-150,-100]}},()=>bal([-46,30],30)),
 Cable_Russian_Twists:zij({heup:[10,58],romp:177,been:{p:[54,ENKEL]},arm:{r:[90,90]}},{heup:[10,58],romp:177,been:{p:[54,ENKEL]},arm:{r:[58,58],len:[0.8,0.8]}},g=>[...bal([-42,30],30),...toren(-150,{hoog:150,katrol:96,kant:1}),...lijn(g.GV,katrolPunt(-150,96,1)),...greep(g)]),
 Bosu_Ball_Cable_Crunch_With_Side_Bends:zij({heup:[14,15],romp:158,krom:-16,been:{p:[58,ENKEL]},arm:{r:[60,58]}},{heup:[14,15],romp:138,krom:34,nek:-6,been:{p:[58,ENKEL]},arm:{r:[14,12]}},g=>[...halveBol(-20,30),...toren(-150,{hoog:120,katrol:14,kant:1}),...lijn(g.GV,katrolPunt(-150,14,1)),...greep(g)]),
 Ab_Crunch_Machine:zij({heup:[0,52],romp:96,been:{r:[4,-86]},arm:{p:g=>[g.C[0]+8,g.C[1]+4]}},{heup:[0,52],romp:86,krom:38,nek:-8,been:{r:[4,-86]},arm:{p:g=>[g.C[0]+8,g.C[1]+4]}},g=>[...zitje({zit:[2,42],breed:44,rug:98}),...lijn([-20,112],[-6,136],2,false),...lijn([-6,136],g.GV,2,false),...rol([40,18])]),
 Barbell_Rollout_from_Bench:zij({heup:[-11,91],romp:-60,nek:30,been:{r:[-75,180],v:-170},arm:{p:[30,13]}},{heup:[14.7,89.9],romp:-38,nek:30,been:{r:[-110,180],v:-170},arm:{p:[88,13]}},g=>[...kist(-48,8,43),...schijf(g.GV,13)]),
 Suspended_Fallout:zij({heup:[-21.5,85.2],romp:55,nek:14,been:{r:[235,235],v:-70},arm:{r:[-35,-35]}},{heup:[-0.8,64.5],romp:35,nek:10,been:{r:[215,215],v:-60},arm:{r:[35,35]}},g=>[...lijn(g.GV,[52,262],3,false),...greep(g)]),
 Suspended_Reverse_Crunch:zij({heup:[0,52],romp:4,nek:16,been:{r:[184,183],v:-170},arm:{w:[50,3.5],h:0,hand:'open'}},{heup:[-6,74],romp:-22,nek:26,been:{r:[-58,176],v:-170},arm:{w:[41,3.5],h:0,hand:'open'}},g=>lijn(g.AV,[-84,250],3,false)),
 // --- armen ---
 One_Arm_Pronated_Dumbbell_Triceps_Extension:zij(samen(OPBANK,{armV:{r:[92,90]},armA:{r:[-4,-6]}}),samen(OPBANK,{armV:{r:[100,186]},armA:{r:[-4,-6]}}),alles(eenBank(),dbLangs)),
 One_Arm_Supinated_Dumbbell_Triceps_Extension:zij(samen(OPBANK,{armV:{r:[92,90]},armA:{r:[-4,-6]}}),samen(OPBANK,{armV:{r:[100,186]},armA:{r:[-4,-6]}}),alles(eenBank(),dbV)),
 Decline_Dumbbell_Triceps_Extension:zij(samen(DECLINE,{arm:{r:[94,92]}}),samen(DECLINE,{arm:{r:[100,200]}}),alles(declineBank,dbLangs)),
 Tate_Press:zij(samen(OPBANK,{arm:{r:[90,90]}}),samen(OPBANK,{arm:{r:[90,-96],len:[0.42,0.9]}}),alles(eenBank(),per(g=>dumbbell(g.GV,0),g=>dumbbell(g.GV,90,{diepte:VOOR})))),
 Lying_Supine_Dumbbell_Curl:zij(samen(OPBANK,{arm:{r:[-88,-90]}}),samen(OPBANK,{arm:{r:[-88,84]}}),alles(eenBank(),dbV)),
 'Lying_Close-Grip_Bar_Curl_On_High_Pulley':zij(samen(OPBANK,{arm:{r:[90,90]}}),samen(OPBANK,{arm:{r:[92,196]}}),g=>[...bank({x:-28,lengte:122}),...toren(-140,{katrol:190,kant:1}),...lijn(g.GV,katrolPunt(-140,190,1)),...greep(g)]),
 Cable_Incline_Triceps_Extension:zij(samen(SCHUIN,{arm:{r:[-25,118]}}),samen(SCHUIN,{arm:{r:[-25,-28]}}),g=>[...schuin(),...toren(-130,{katrol:200,kant:1}),...lijn(g.GV,katrolPunt(-130,200,1)),...greep(g)]),
 Machine_Triceps_Extension:zij(samen(ZIT,{heup:[0,52],romp:86,arm:{r:[-25,112]}}),samen(ZIT,{heup:[0,52],romp:86,arm:{r:[-25,-36]}}),g=>[...zitje({zit:[0,42],breed:40}),...kussen([14,98],[44,84],8),...greep(g)]),
 Standing_Overhead_Barbell_Triceps_Extension:zij(staan(BOVEN),staan({arm:{r:[82,-112]}}),kleineHalter),
 Standing_Towel_Triceps_Extension:zij(staan({arm:{r:[82,-112]}}),staan({arm:{r:[86,90]}}),g=>lijn(g.GV,[g.GV[0]-5,g.GV[1]-42],TUSSEN,false)),
 Dumbbell_Lying_Pronation:zij(samen(BUIK_BANK(),{armV:{r:[-90,-90],len:[0.3,1]},armA:{r:[20,150]}}),samen(BUIK_BANK(),{armV:{r:[-90,6],len:[0.3,1]},armA:{r:[20,150]}}),alles(eenBank(-10,130),dbLangs)),
 // --- schouders, borst, rug: op een bank ---
 Around_The_Worlds:zij(samen(OPBANK,{arm:{r:[-3,-3]}}),samen(OPBANK,{arm:{r:[182,180]}}),alles(eenBank(),dbV)),
 Front_Raise_And_Pullover:zij(samen(OPBANK,{arm:{r:[-8,-4]}}),samen(OPBANK,{arm:{r:[182,180]}}),alles(eenBank(),kleineHalter)),
 'Wide-Grip_Decline_Barbell_Pullover':zij(samen(DECLINE,{arm:{r:[92,90]}}),samen(DECLINE,{arm:{r:[196,194]}}),alles(declineBank,kleineHalter)),
 Cable_Incline_Pushdown:zij(samen(SCHUIN,{arm:{r:[128,128]}}),samen(SCHUIN,{arm:{r:[-22,-22]}}),g=>[...schuin(),...toren(-130,{katrol:205,kant:1}),...lijn(g.GV,katrolPunt(-130,205,1)),...greep(g)]),
 'Anti-Gravity_Press':zij(samen(BUIK_SCHUIN,{arm:{r:[-78,34]}}),samen(BUIK_SCHUIN,{arm:{r:[2,2]}}),alles(buikBank,kleineHalter)),
 Straight_Raises_on_Incline_Bench:zij(samen(BUIK_SCHUIN,{arm:{r:[-90,-90]}}),samen(BUIK_SCHUIN,{arm:{r:[22,22]}}),alles(buikBank,kleineHalter)),
 Lying_Cambered_Barbell_Row:zij(samen(BUIK_BANK(76),{arm:{r:[-90,-90]}}),samen(BUIK_BANK(76),{arm:{r:[162,-82]}}),alles(()=>bank({x:-22,lengte:140,hoogte:76}),g=>schijf(g.GV,16))),
 Lying_Face_Down_Plate_Neck_Resistance:zij(samen(BUIK_BANK(),{nek:-26,arm:{p:g=>[g.C[0]-2,g.C[1]+12]}}),samen(BUIK_BANK(),{nek:24,arm:{p:g=>[g.C[0]-2,g.C[1]+12]}}),g=>[...bank({x:-26,lengte:110}),...plaatOpKant([g.C[0],g.C[1]+13],13,g.hoofdHoek,VOOR)]),
 Lying_Face_Up_Plate_Neck_Resistance:zij(samen(OPBANK,{nek:30,arm:{p:g=>[g.C[0]+2,g.C[1]+12],b:-1}}),samen(OPBANK,{nek:-24,arm:{p:g=>[g.C[0]+2,g.C[1]+12],b:-1}}),g=>[...bank({x:-8,lengte:104}),...plaatOpKant(stap(g.C,g.hoofdHoek-90,12.5),13,g.hoofdHoek,VOOR)]),
 // --- nek en hoofd ---
 'Isometric_Neck_Exercise_-_Front_And_Back':zij(staan({armV:{p:g=>[g.C[0]+10,g.C[1]+3],hand:'open'},armA:{r:[-90,-86]}}),staan({arm:{p:g=>[g.C[0]-9,g.C[1]+2],b:-1}})),
 'Isometric_Neck_Exercise_-_Sides':voor(voorStaan({armR:{p:g=>[g.C[0]+9,g.C[1]+2]},nek:-6}),voorStaan({armL:{p:g=>[g.C[0]-9,g.C[1]+2]},nek:6})),
 Seated_Head_Harness_Neck_Resistance:zij(samen(ZIT,{nek:-30,arm:{p:[30,54]}}),samen(ZIT,{nek:16,arm:{p:[30,54]}}),g=>{const p=stap(g.C,g.hoofdHoek-90,9);return [...kruk(),...lijn(p,[p[0],p[1]-44],VOOR,false),...plaat([p[0],p[1]-53],9,VOOR)];}),
 // --- benen ---
 Barbell_Hack_Squat:zij(staan({arm:{p:[-12,80]}}),diepRechtop({arm:{p:[-12,36]}}),g=>schijf(g.GV)),
 Jefferson_Squats:zij({heup:[0,HEUP-7],romp:90,beenV:plat(27),beenA:plat(-27),armV:{p:[13,60]},armA:{p:[-13,60]}},{heup:[0,54],romp:86,beenV:plat(27),beenA:plat(-27),armV:{p:[13,26]},armA:{p:[-13,26]}},g=>schijf([0,g.GV[1]])),
 Zercher_Squats:zij(staan({arm:{r:[-72,58]}}),diepRechtop({arm:{r:[-58,64]}}),g=>schijf([g.EV[0]+3,g.EV[1]+3])),
 Kneeling_Squat:zij({heup:[0,49.5],romp:90,been:{r:[-90,180],v:-170},arm:NEK},{heup:[-39,25.2],romp:62,nek:14,been:{r:[-25,180],v:-170},arm:NEK},g=>schijf(achterNek(g))),
 Kneeling_Jump_Squat:zij({heup:[-39,25.2],romp:62,nek:14,been:{r:[-25,180],v:-170},arm:NEK},diep({arm:NEK}),g=>schijf(achterNek(g))),
 'One-Arm_Side_Deadlift':zij({heup:[-22,58],romp:42,nek:22,been:plat(),armV:{p:[2,22]},armA:{p:g=>[g.H[0]+30,g.H[1]-14]}},staan({armV:{p:[2,80]}}),g=>schijf(g.GV)),
 Dumbbell_Squat_To_A_Bench:zij(staan({arm:{p:[3,79]}}),zak(40,24,62,{arm:{p:[-8,40]}}),alles(()=>kist(-50,-6,43),db2)),
 Standing_Leg_Curl:zij({heup:[0,HEUP],romp:76,nek:10,been:plat(),arm:{p:[36,116]}},{heup:[0,HEUP],romp:76,nek:10,beenA:plat(),beenV:{r:[-88,172],v:118},arm:{p:[36,116]}},g=>[...kussen([15,66],[22,110],8),...paal(40,128,5),...rol([g.AV[0]-4,g.AV[1]+9],5.2,VOOR)]),
 Leg_Lift:zij(staan({arm:{p:[44,112]}}),staan({beenA:plat(),beenV:{r:[-88,172],v:118},arm:{p:[44,112]}}),()=>paal(48,125,5)),
 Hip_Flexion_with_Band:zij(staan(),staan({beenA:plat(),beenV:{r:[0,-90],v:-10}}),g=>[...paal(-72,120,5),...elastiek([g.AV,[-70,12]])]),
 Calf_Raise_On_A_Dumbbell:zij({heup:[-2,HEUP+4],been:{p:[-2,12],v:22},arm:{p:[44,112]}},{heup:[-2,HEUP+14],been:tenen(-2,-30,9),arm:{p:[44,118]}},()=>[...paal(48,130,5),...dumbbellKop([12,6.6],{r:6.6,diepte:ACHTER})]),
 Smith_Machine_Reverse_Calf_Raises:zij({heup:[0,HEUP+8],been:{p:[0,16],v:-10},arm:NEK},{heup:[0,HEUP+8],been:{p:[0,16],v:22},arm:NEK},g=>[...kist(-14,3,8),...smith(achterNek(g)[0]),...schijf(achterNek(g),16)]),
 // --- optrekken ---
 Muscle_Up:zij({arm:{r:[88,90]},anker:['GV',[0,236]],been:{r:[-88,-92],v:-60}},{romp:84,arm:{r:[-86,-92]},anker:['GV',[0,236]],been:{r:[-80,-86],v:-60}},()=>[...paal(-46,250,5),...lijn([-44,236],[0,236],2,false),...rekstokKop([0,236],VOOR)]),
 Kipping_Muscle_Up:zij({romp:100,krom:-12,arm:{r:[80,82]},anker:['GV',[0,236]],been:{r:[-104,-112],v:-70}},{romp:84,arm:{r:[-86,-92]},anker:['GV',[0,236]],been:{r:[-80,-86],v:-60}},()=>[...paal(-46,250,5),...lijn([-44,236],[0,236],2,false),...rekstokKop([0,236],VOOR)]),
 // --- van voren: schouders, borst, romp ---
 Cuban_Press:voor(voorStaan({arm:{r:[0,-90]}}),voorStaan({arm:{r:[0,90]}}),g=>[...dumbbell(g.GR,0,{diepte:VOOR}),...dumbbell(g.GL,0,{diepte:VOOR})]),
 'See-Saw_Press_Alternating_Side_Press':voor(voorStaan({romp:97,armR:{r:[86,90]},armL:{r:[-74,108]}}),voorStaan({romp:83,armL:{r:[86,90]},armR:{r:[-74,108]}}),g=>[...dumbbell(g.GR,0,{diepte:VOOR}),...dumbbell(g.GL,0,{diepte:VOOR})]),
 Alternating_Cable_Shoulder_Press:voor(voorStaan({armR:{r:[86,90]},armL:{r:[-74,108]}}),voorStaan({armL:{r:[86,90]},armR:{r:[-74,108]}}),g=>[...lijn(g.GR,[66,6],VOOR),...lijn(g.GL,[-66,6],VOOR),vlak([cirkel([66,5],4),cirkel([-66,5],4)],2)]),
 Cable_Iron_Cross:voor(voorStaan({arm:{r:[2,2]}}),voorStaan({arm:{r:[-70,-74]}}),g=>[...paal(112,205),...paal(-112,205),...lijn(g.GR,[108,196]),...lijn(g.GL,[-108,196])]),
 Overhead_Cable_Curl:voor(voorStaan({arm:{r:[8,10]}}),voorStaan({arm:{r:[8,150]}}),g=>[...paal(116,190),...paal(-116,190),...lijn(g.GR,[112,170]),...lijn(g.GL,[-112,170])]),
 Iron_Cross:voor(voorStaan({arm:{r:[1,2]}}),samen(voorHurk(26,18),{arm:{p:[9,104],len:[0.6,0.6]}}),g=>[...dumbbellKop(g.GR),...dumbbellKop(g.GL)]),
 Isometric_Chest_Squeezes:voor(voorStaan({arm:{r:[-66,142]}}),voorStaan({arm:{r:[-56,157]}})),
 Spell_Caster:voor(samen(voorBreed(24),{romp:86,armR:{p:[32,84]},armL:{p:[22,86]}}),samen(voorBreed(24),{romp:94,armL:{p:[-32,84]},armR:{p:[-22,86]}}),g=>[...dumbbellKop(g.GR),...dumbbellKop(g.GL)]),
 Landmine_180s:voor(samen(voorBreed(26),{romp:86,armR:{p:[36,98]},armL:{p:[30,100]}}),samen(voorBreed(26),{romp:94,armL:{p:[-36,98]},armR:{p:[-30,100]}}),per(g=>lijn(g.GR,[0,3],VOOR,false),g=>lijn(g.GL,[0,3],VOOR,false))),
 Seated_Barbell_Twist:voor({heup:[0,52],been:{p:[13,ENKEL],len:[0.32,1]},arm:{p:[54,101]}},{heup:[0,52],been:{p:[13,ENKEL],len:[0.32,1]},armR:{p:[34,104]},armL:{p:[-30,98]}},per(()=>[...kist(-32,32,42),...halterVoor([0,101],{lengte:176,r:14,diepte:25})],()=>[...kist(-32,32,42),...halterVoor([2,101],{lengte:104,r:14,diepte:25})])),
 Balance_Board:voor({heup:[-3,HEUP+12],romp:93,beenR:{p:[20,27]},beenL:{p:[-20,20]},arm:{r:[-18,-6]}},{heup:[3,HEUP+12],romp:87,beenL:{p:[-20,27]},beenR:{p:[20,20]},arm:{r:[-18,-6]}},per(()=>[vlak([cirkel([0,7],7)],2),vlak([rechthoek([0,16],72,4,10,1.5)],2.1)],()=>[vlak([cirkel([0,7],7)],2),vlak([rechthoek([0,16],72,4,-10,1.5)],2.1)])),
 // draaien van de schouder: de elleboog blijft tegen het lichaam
 Cable_Internal_Rotation:voor(voorStaan({armR:{r:[-88,2]}}),voorStaan({armR:{r:[-88,176]}}),g=>[...paal(86,150),...lijn(g.GR,[82,g.GR[1]],VOOR)]),
 Internal_Rotation_with_Band:voor(voorStaan({armR:{r:[-88,2]}}),voorStaan({armR:{r:[-88,176]}}),g=>[...paal(86,150),...elastiek([g.GR,[84,g.GR[1]]],VOOR)]),
 External_Rotation_with_Cable:voor(voorStaan({armR:{r:[-88,176]}}),voorStaan({armR:{r:[-88,8]}}),g=>[...paal(-86,150),...lijn(g.GR,[-82,g.GR[1]],VOOR)]),
 External_Rotation_with_Band:voor(voorStaan({armR:{r:[-88,176]}}),voorStaan({armR:{r:[-88,8]}}),g=>[...paal(-86,150),...elastiek([g.GR,[-84,g.GR[1]]],VOOR)]),
 // --- op de zij ---
 External_Rotation:voor(ZIJLIG(BANK_H+18,{armL:{r:[0,-90]}}),ZIJLIG(BANK_H+18,{armL:{r:[0,90]}}),g=>[...bank({x:-10,lengte:150}),...dumbbellKop(g.GL)]),
 Dumbbell_Lying_Supination:voor(ZIJLIG(BANK_H+18,{armL:{r:[0,-70]}}),ZIJLIG(BANK_H+18,{armL:{r:[0,60]}}),g=>[...bank({x:-10,lengte:150}),...dumbbell(g.GL,g.hL+90,{diepte:VOOR})]),
 'Lying_One-Arm_Lateral_Raise':voor(ZIJLIG(18,{armL:{r:[4,2]}}),ZIJLIG(18,{armL:{r:[90,90]}}),g=>dumbbellKop(g.GL)),
 'One-Arm_Incline_Lateral_Raise':voor(samen(ZIJLIG(50),{romp:35,beenR:{p:[-54,ENKEL]},beenL:{p:[-40,ENKEL]},armL:{r:[-90,-90]}}),samen(ZIJLIG(50),{romp:35,beenR:{p:[-54,ENKEL]},beenL:{p:[-40,ENKEL]},armL:{r:[55,55]}}),g=>[...schuineBank({scharnier:[2.5,25.5],richting:35,lang:92,zitting:false}),...dumbbellKop(g.GL)]),
 Side_Jackknife:voor(ZIJLIG(18,{armL:{p:g=>g.C},armR:{r:[-4,-2]}}),ZIJLIG(18,{krom:-26,nek:6,beenL:{r:[42,44],voet:'punt'},armL:{p:g=>g.C},armR:{r:[-4,-2]}})),
 Weighted_Ball_Side_Bend:voor({heup:[0,62],romp:-22,beenR:{p:[-76,ENKEL],voet:'punt'},beenL:{p:[-70,16],voet:'punt'},armR:{p:g=>g.opRomp(36,5)},armL:{p:g=>g.opRomp(36,-5)}},{heup:[0,62],romp:24,beenR:{p:[-76,ENKEL],voet:'punt'},beenL:{p:[-70,16],voet:'punt'},armR:{p:g=>g.opRomp(36,5)},armL:{p:g=>g.opRomp(36,-5)}},g=>[...bal([4,30],30),...plaat(g.opRomp(36,0),12,VOOR)]),
 // --- druk tegen een stang ---
 Body_Tricep_Press:zij({heup:[0,84],romp:66,nek:10,been:{p:[-38,ENKEL+6],v:-30},arm:{p:[58,122]}},{heup:[14,82],romp:54,nek:14,been:{p:[-38,ENKEL+6],v:-30},arm:{p:[58,122],b:-1}},()=>[...rekstokKop([58,122],VOOR),...paal(66,130,5)]),
};
