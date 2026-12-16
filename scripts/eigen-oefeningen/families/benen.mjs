// Eigen oefeningen van MDK: benen, billen en kuiten. Zie ../motor.mjs voor de schrijfwijze.
import {fam,rij,los} from '../motor.mjs';
const SQ='quadriceps > billen buik',UITVAL='quadriceps > billen hamstrings',RDL='hamstrings > billen onderrug';

export default [
 // --- squat ---
 fam('back-squat','Back Squat','benen',SQ,'squat',[
  rij('barbell',[['pause','wide-stance','narrow-stance','heels-elevated']],{materiaalNaam:''}),
  los('high-bar','High-Bar Back Squat','barbell',{materiaalNaam:''}),
  los('low-bar','Low-Bar Back Squat','barbell',{materiaalNaam:'',spieren:'quadriceps billen > hamstrings onderrug buik'}),
  los('pin','Pin Squat','barbell'),
  los('safety-bar',['Squat (Safety Bar)','Safety Bar Squat'],'safetybar',{materiaalNaam:''}),
 ]),
 fam('front-squat','Front Squat','benen','quadriceps > billen buik bovenrug','front-squat',[
  rij('barbell',[['pause','heels-elevated']],{materiaalNaam:''}),
  los('cross-arm',['Front Squat (Cross-Arm Grip)','Cross-Arm Front Squat'],'barbell',{materiaalNaam:''}),
  rij('kettlebell',[['single-arm','double']],{tekening:'goblet-squat'}),
  rij('dumbbell',[],{tekening:'goblet-squat'}),
  rij('smith',[],{tekening:'smith-machine-squat'}),
 ]),
 fam('squat','Squat','benen',SQ,'squat',[
  rij('dumbbell',[['','sumo']],{tekening:'goblet-squat',tekeningen:{sumo:'dumbbell-sumo-squat'}}),
  rij('kettlebell',[['sumo']],{tekening:'dumbbell-sumo-squat'}),
  rij('smith',[['sumo']],{tekening:'smith-machine-squat'}),
  rij('trx',[],{tekening:'bodyweight-squat'}),
  los('overhead-dumbbell',['Overhead Squat (Dumbbell, Single Arm)','Single-Arm Dumbbell Overhead Squat'],'dumbbell',{materiaalNaam:'',spieren:'quadriceps > billen schouders buik',tekening:'mdk-basis-door-de-knieen'}),
  los('prisoner','Prisoner Squat','bodyweight',{tekening:'bodyweight-squat'}),
  los('pulse','Pulse Squat','bodyweight',{tekening:'bodyweight-squat'}),
  los('hold','Squat Hold','bodyweight',{tekening:'bodyweight-squat'}),
  los('spanish','Spanish Squat','band',{tekening:'banded-squat'}),
  los('cyclist','Cyclist Squat','dumbbell',{tekening:'heel-elevated-goblet-squat'}),
  los('reverse-hack','Reverse Hack Squat','machine',{tekening:'hack-squat',spieren:'quadriceps billen > hamstrings'}),
  los('sissy-hulp','Assisted Sissy Squat','bodyweight',{tekening:'sissy-squat',spieren:'quadriceps > buik'}),
  los('sissy-toestel','Sissy Squat','machine',{tekening:'sissy-squat',spieren:'quadriceps > buik'}),
  los('pistol-trx','Pistol Squat','trx',{tekening:'assisted-pistol-squat'}),
  los('muur-bal',['Wall Squat (Stability Ball)','Stability Ball Wall Squat'],'ball',{materiaalNaam:'',tekening:'wall-sit'}),
 ]),
 fam('goblet-squat','Goblet Squat','benen',SQ,'goblet-squat',[
  rij('kettlebell',[['pause']]),
  los('box','Goblet Box Squat','dumbbell'),
 ]),
 fam('jump-squat','Jump Squat','benen','quadriceps > billen kuiten','jump-squat',[
  rij('dumbbell'),rij('barbell'),rij('trapbar'),rij('band'),
 ]),
 fam('box-squat','Box Squat','benen',SQ,'squat',[
  rij('dumbbell',[],{tekening:'goblet-squat'}),rij('smith',[],{tekening:'smith-machine-squat'}),
 ]),
 fam('wall-sit','Wall Sit','benen','quadriceps > billen','wall-sit',[
  rij('bodyweight',[['single-leg','weighted']]),
 ]),
 fam('leg-press','Leg Press','benen','quadriceps > billen hamstrings','leg-press',[
  rij('machine',[['wide-stance','narrow-stance']],{materiaalNaam:''}),
  los('hoog',['Leg Press (Feet High)','High-Feet Leg Press'],'machine',{materiaalNaam:'',spieren:'billen hamstrings > quadriceps'}),
  los('laag',['Leg Press (Feet Low)','Low-Feet Leg Press'],'machine',{materiaalNaam:''}),
  los('horizontaal','Horizontal Leg Press','machine',{materiaalNaam:''}),
  los('verticaal','Vertical Leg Press','machine',{materiaalNaam:''}),
 ]),
 fam('hack-squat','Hack Squat','benen','quadriceps > billen','hack-squat',[
  rij('machine',[['narrow-stance','wide-stance']],{materiaalNaam:''}),
 ]),
 // --- uitvallen ---
 fam('split-squat','Split Squat','benen',UITVAL,'split-squat',[
  rij('dumbbell',[['','front-foot-elevated']],{tekeningen:{'front-foot-elevated':'front-foot-elevated-split-squat'}}),
  rij('barbell'),rij('kettlebell'),rij('landmine'),
 ]),
 fam('bulgarian-split-squat','Bulgarian Split Squat','benen',UITVAL,'bulgarian-split-squat',[
  rij('dumbbell',[['','deficit']]),rij('barbell'),rij('kettlebell'),rij('trx'),
  los('jump','Bulgarian Split Squat Jump','bodyweight',{spieren:'quadriceps > billen kuiten'}),
 ]),
 fam('forward-lunge','Forward Lunge','benen',UITVAL,'forward-lunge',[
  rij('dumbbell'),rij('barbell'),rij('kettlebell'),rij('smith'),
 ]),
 fam('reverse-lunge','Reverse Lunge','benen',UITVAL,'reverse-lunge',[
  rij('dumbbell',[['','deficit']],{tekeningen:{deficit:'deficit-reverse-lunge'}}),
  rij('barbell'),rij('kettlebell'),rij('landmine'),
  los('slider','Slider Reverse Lunge','other'),
 ]),
 fam('walking-lunge','Walking Lunge','benen',UITVAL,'walking-lunge',[
  rij('dumbbell'),rij('barbell'),rij('kettlebell'),
  los('overhead',['Overhead Walking Lunge (Plate)','Plate Overhead Walking Lunge'],'plate',{materiaalNaam:'',spieren:'quadriceps > billen schouders buik'}),
 ]),
 fam('lateral-lunge','Lateral Lunge','benen','quadriceps > billen adductoren','lateral-lunge',[
  rij('kettlebell'),rij('barbell'),
  los('slider','Slider Lateral Lunge','other'),
 ]),
 fam('curtsy-lunge','Curtsy Lunge','benen','quadriceps > billen adductoren','curtsy-lunge',[
  rij('kettlebell'),rij('barbell'),
 ]),
 fam('cossack-squat','Cossack Squat','benen','quadriceps > billen adductoren','cossack-squat',[
  rij('kettlebell'),rij('dumbbell'),
 ]),
 fam('lunge','Lunge','benen',UITVAL,'forward-lunge',[
  los('jumping','Jumping Lunge','bodyweight',{spieren:'quadriceps > billen kuiten'}),
  los('clock','Clock Lunge'),
  los('pulse','Pulse Lunge','bodyweight',{tekening:'split-squat'}),
  los('rotatie',['Lunge with Rotation (Medicine Ball)','Medicine Ball Lunge with Rotation'],'medball',{materiaalNaam:'',spieren:'quadriceps > billen schuine-buik'}),
 ]),
 fam('step-up',['Step-up','Step-Up'],'benen','quadriceps > billen','step-up',[
  rij('kettlebell'),rij('barbell'),
  los('lateraal',['Lateral Step-up','Lateral Step-Up']),
  los('lateraal-dumbbell',['Lateral Step-up','Lateral Step-Up'],'dumbbell'),
  los('crossover',['Crossover Step-up','Crossover Step-Up']),
  los('step-down-dumbbell',['Step-down','Step-Down'],'dumbbell',{tekening:'step-down'}),
 ]),
 // --- strekken en buigen ---
 fam('leg-extension','Leg Extension','benen','quadriceps','leg-extension',[
  rij('machine',[['single-leg']],{materiaalNaam:''}),
  rij('cable'),rij('band'),
  los('reverse-nordic','Reverse Nordic','bodyweight',{tekening:'sissy-squat'}),
 ]),
 fam('leg-curl','Leg Curl','benen','hamstrings > kuiten','leg-curl',[
  rij('machine',[['standing']],{sleutel:'toestel-staand',materiaalNaam:''}),
  rij('machine',[['lying','seated'],['single-leg']],{sleutel:'toestel-enkel',materiaalNaam:'',tekeningen:{lying:'lying-leg-curl',seated:'seated-leg-curl'}}),
  rij('cable',[['standing','lying']],{tekeningen:{lying:'lying-leg-curl'}}),
  rij('band',[['lying','seated','standing']],{tekeningen:{lying:'lying-leg-curl',seated:'seated-leg-curl'}}),
  rij('dumbbell',[['lying']],{tekening:'lying-leg-curl'}),
  rij('trx',[],{tekening:'stability-ball-hamstring-curl'}),
  los('slider','Slider Leg Curl','other',{tekening:'towel-hamstring-curl'}),
  los('bal-enkel',['Stability Ball Leg Curl (Single Leg)','Single-Leg Stability Ball Leg Curl'],'ball',{materiaalNaam:'',tekening:'stability-ball-hamstring-curl'}),
 ]),
 fam('nordic','Nordic Curl','benen','hamstrings > billen kuiten','nordic-hamstring-curl',[
  rij('bodyweight',[['eccentric','weighted']]),
  los('band-hulp',['Assisted Nordic Curl (Band)','Band-Assisted Nordic Curl'],'band',{materiaalNaam:''}),
 ]),
 fam('rdl','Romanian Deadlift','benen',RDL,'romanian-deadlift',[
  rij('barbell',[['deficit','pause','single-leg','staggered']],{tekeningen:{'single-leg':'single-leg-romanian-deadlift'}}),
  los('snatch-grip','Snatch-Grip Romanian Deadlift','barbell'),
  rij('dumbbell',[['single-leg','staggered']],{tekening:'dumbbell-romanian-deadlift',tekeningen:{'single-leg':'single-leg-romanian-deadlift'}}),
  rij('kettlebell',[['single-leg','staggered','double']],{tekening:'kettlebell-romanian-deadlift',tekeningen:{'single-leg':'single-leg-romanian-deadlift'}}),
  rij('trapbar'),rij('cable',[['','single-leg']],{tekeningen:{'single-leg':'single-leg-romanian-deadlift'}}),rij('band'),
  rij('landmine',[['single-leg']],{tekening:'landmine-romanian-deadlift'}),
 ]),
 fam('stiff-leg-deadlift','Stiff-Leg Deadlift','benen',RDL,'romanian-deadlift',[
  rij('dumbbell',[],{tekening:'dumbbell-romanian-deadlift'}),rij('kettlebell',[],{tekening:'kettlebell-romanian-deadlift'}),
 ]),
 fam('good-morning','Good Morning','benen',RDL,'good-morning',[
  rij('barbell',[['seated']]),rij('band'),rij('safetybar'),rij('dumbbell'),rij('kettlebell'),
  los('zercher','Zercher Good Morning','barbell'),
 ]),
 fam('hip-adduction','Hip Adduction','benen','adductoren','cable-standing-hip-adduction',[
  rij('band',[['standing']]),
  los('zijlig','Side-Lying Hip Adduction','bodyweight',{tekening:'mdk-basis-zijlig'}),
  los('slider','Adductor Slide','other',{tekening:'lateral-lunge'}),
  los('knijpen',['Adductor Squeeze (Ball)','Ball Adductor Squeeze'],'ball',{materiaalNaam:'',tekening:'glute-bridge'}),
 ]),
 fam('hip-flexion','Hip Flexion','benen','quadriceps > buik','mdk-basis-been-heffen',[
  rij('cable',[['standing']]),rij('band',[['standing']]),
  los('psoas-march',['Psoas March (Band)','Banded Psoas March'],'band',{materiaalNaam:'',tekening:'glute-bridge-march'}),
  los('kettlebell-zittend',['Seated Hip Flexion (Kettlebell)','Seated Kettlebell Hip Flexion'],'kettlebell',{materiaalNaam:'',tekening:'mdk-basis-zittend-been'}),
 ]),
 fam('sled','Sled','benen','quadriceps > billen kuiten','mdk-basis-slee-duwen',[
  los('push','Sled Push','sled',{materiaalNaam:''}),
  los('achteruit','Backward Sled Pull','sled',{materiaalNaam:''}),
  los('vooruit','Forward Sled Pull','sled',{materiaalNaam:'',spieren:'hamstrings billen > kuiten'}),
 ]),
 // --- billen ---
 fam('hip-thrust','Hip Thrust','billen','billen > hamstrings','hip-thrust',[
  rij('barbell',[['pause','single-leg','staggered','feet-elevated']]),
  rij('dumbbell',[['single-leg','staggered']],{tekening:'dumbbell-hip-thrust'}),
  rij('machine'),rij('kettlebell',[],{tekening:'dumbbell-hip-thrust'}),
  rij('bodyweight',[['','single-leg']],{materiaalNaam:'Bodyweight',tekeningen:{'single-leg':'single-leg-glute-bridge'}}),
 ]),
 fam('glute-bridge','Glute Bridge','billen','billen > hamstrings','glute-bridge',[
  rij('kettlebell',[],{tekening:'dumbbell-glute-bridge'}),rij('smith',[],{tekening:'barbell-glute-bridge'}),
  rij('bodyweight',[['feet-elevated','isometric']]),
  rij('dumbbell',[['single-leg']],{tekening:'single-leg-glute-bridge'}),
  rij('ball',[],{tekening:'stability-ball-hamstring-curl'}),
  los('frog-pump-dumbbell',['Frog Pump','Frog Pump'],'dumbbell',{tekening:'frog-pump'}),
 ]),
 fam('glute-kickback','Glute Kickback','billen','billen > hamstrings','cable-kickback',[
  rij('smith',[],{tekening:'donkey-kick'}),
  los('enkelgewicht',['Glute Kickback (Ankle Weight)','Ankle-Weight Glute Kickback'],'weight',{materiaalNaam:'',tekening:'donkey-kick'}),
 ]),
 fam('pull-through','Pull-Through','billen','billen > hamstrings onderrug','cable-pull-through',[
  rij('band'),
 ]),
 fam('hip-abduction','Hip Abduction','billen','billen','hip-abduction-machine',[
  los('voorover',['Hip Abduction (Machine, Leaning Forward)','Leaning Machine Hip Abduction'],'machine',{materiaalNaam:''}),
  los('enkelgewicht',['Standing Hip Abduction (Ankle Weight)','Ankle-Weight Standing Hip Abduction'],'weight',{materiaalNaam:'',tekening:'cable-standing-hip-abduction'}),
  los('fire-hydrant-kabel',['Fire Hydrant','Fire Hydrant'],'cable',{tekening:'fire-hydrant'}),
 ]),
 fam('kettlebell-swing','Kettlebell Swing','billen','billen > hamstrings buik','kettlebell-swing',[
  rij('kettlebell',[['double','banded']],{materiaalNaam:''}),
  los('american','American Kettlebell Swing','kettlebell',{materiaalNaam:'',spieren:'billen > hamstrings schouders buik'}),
  los('dumbbell',['Swing (Dumbbell)','Dumbbell Swing'],'dumbbell',{materiaalNaam:''}),
 ]),
 // --- kuiten ---
 fam('calf-raise','Calf Raise','kuiten','kuiten','calf-raise',[
  rij('dumbbell',[['single-leg']],{tekening:'single-leg-calf-raise'}),
  rij('kettlebell'),
  rij('bodyweight',[['deficit','isometric']]),
  rij('machine',[['single-leg']],{tekening:'single-leg-calf-raise'}),
  rij('trapbar'),
 ]),
 fam('tibialis-raise','Tibialis Raise','kuiten','','mdk-basis-tenen-heffen',[
  rij('bodyweight'),rij('band'),rij('kettlebell'),
 ]),
];
