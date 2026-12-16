// Eigen oefeningen van MDK: core en nek. Zie ../motor.mjs voor de schrijfwijze.
import {fam,rij,los} from '../motor.mjs';

export default [
 fam('plank','Plank','core','buik > schuine-buik schouders','plank',[
  rij('bodyweight',[['weighted','feet-elevated','single-arm','single-leg']]),
  rij('ball'),rij('trx'),
  los('rkc','RKC Plank'),
  los('body-saw','Body Saw','other',{spieren:'buik > schouders lats'}),
  los('op-neer',['Plank Up-Down','Plank Up-Down'],'bodyweight',{spieren:'buik > schouders triceps'}),
  los('reik','Plank Reach'),
  los('knie-elleboog','Plank Knee-to-Elbow','bodyweight',{spieren:'buik schuine-buik > schouders'}),
  los('doortrekken',['Plank Pull-Through','Plank Pull-Through'],'dumbbell',{spieren:'buik schuine-buik > schouders'}),
  los('roeren',['Stir the Pot','Stir the Pot'],'ball',{spieren:'buik schuine-buik > schouders'}),
  los('walkout','Plank Walkout','bodyweight',{tekening:'inchworm'}),
  los('omgekeerd','Reverse Plank','bodyweight',{spieren:'billen onderrug > schouders hamstrings',tekening:'mdk-basis-heup-liggend'}),
  los('beer-tik',['Bear Plank Shoulder Tap','Bear Plank Shoulder Tap'],'bodyweight',{tekening:'bear-plank'}),
 ]),
 fam('side-plank','Side Plank','core','schuine-buik > buik schouders','side-plank',[
  rij('bodyweight',[['weighted','feet-elevated']]),
  los('knie',['Side Plank (Knee)','Knee Side Plank']),
  los('been-heffen',['Side Plank with Leg Raise','Side Plank with Leg Raise'],'bodyweight',{spieren:'schuine-buik billen > buik schouders'}),
  los('rotatie','Side Plank Rotation'),
  los('roei',['Side Plank Row','Side Plank Row'],'cable',{spieren:'schuine-buik > lats bovenrug'}),
 ]),
 fam('crunch','Crunch','core','buik','crunch',[
  rij('cable',[['standing']],{tekening:'cable-crunch'}),
  rij('band',[],{tekening:'cable-crunch'}),
  los('dubbel','Double Crunch','bodyweight',{tekening:'v-up'}),
  los('schuin-kabel',['Oblique Crunch','Oblique Crunch'],'cable',{spieren:'schuine-buik > buik',tekening:'cable-crunch'}),
  los('reverse-decline',['Decline Reverse Crunch','Decline Reverse Crunch'],'bodyweight',{tekening:'reverse-crunch'}),
 ]),
 fam('dead-bug','Dead Bug','core','buik > schuine-buik','dead-bug',[
  rij('dumbbell'),rij('ball'),rij('kettlebell'),
 ]),
 fam('bird-dog','Bird Dog','core','buik onderrug > billen schouders','bird-dog',[
  rij('band'),
  los('bank',['Bird Dog (Bench)','Bench Bird Dog'],'bodyweight'),
 ]),
 fam('sit-up',['Sit-up','Sit-Up'],'core','buik > quadriceps','ab-mat-sit-up',[
  rij('bodyweight',[['weighted']]),
  los('ghd',['GHD Sit-up','GHD Sit-Up'],'machine',{materiaalNaam:''}),
  los('butterfly',['Butterfly Sit-up','Butterfly Sit-Up']),
  los('gestrekt',['Straight-Leg Sit-up','Straight-Leg Sit-Up']),
  los('medball',['Sit-up','Sit-Up'],'medball'),
 ]),
 fam('turkish-get-up',['Turkish Get-up','Turkish Get-Up'],'core','buik schouders > billen quadriceps schuine-buik','mdk-basis-opstaan-liggend',[
  rij('dumbbell'),
  los('half',['Half Turkish Get-up','Half Turkish Get-Up'],'kettlebell'),
 ]),
 fam('leg-raise','Leg Raise','core','buik > quadriceps','lying-leg-raise',[
  rij('bodyweight',[['hanging'],['weighted']],{sleutel:'hangend-gewicht',tekening:'hanging-leg-raise',spieren:'buik > onderarmen quadriceps'}),
  rij('bodyweight',[['decline']],{sleutel:'decline'}),
  rij('bodyweight',[['lying'],['weighted']],{sleutel:'liggend-gewicht'}),
  rij('band',[['lying']]),
  los('toes-to-bar',['Toes-to-Bar','Toes-to-Bar'],'pullupbar',{tekening:'hanging-leg-raise',spieren:'buik > onderarmen lats'}),
  los('wiper-hangend',['Hanging Windshield Wiper','Hanging Windshield Wiper'],'pullupbar',{tekening:'hanging-leg-raise',spieren:'schuine-buik buik > onderarmen lats'}),
  los('knie-schuin',['Hanging Oblique Knee Raise','Hanging Oblique Knee Raise'],'pullupbar',{tekening:'hanging-knee-raise',spieren:'schuine-buik buik > onderarmen'}),
  los('captains-chair',["Captain's Chair Leg Raise","Captain's Chair Leg Raise"],'machine',{materiaalNaam:'',tekening:'captains-chair-knee-raise'}),
  los('wiper-liggend',['Lying Windshield Wiper','Lying Windshield Wiper'],'bodyweight',{tekening:'mdk-basis-ruitenwisser',spieren:'schuine-buik buik'}),
 ]),
 fam('knee-tuck','Knee Tuck','core','buik > quadriceps schouders','seated-knee-tuck',[
  rij('trx',[],{tekening:'mountain-climber'}),rij('ball',[],{tekening:'mountain-climber'}),
  los('slider','Slider Knee Tuck','other',{tekening:'mountain-climber'}),
 ]),
 fam('pike','Pike','core','buik > schouders','mdk-basis-steunen',[
  rij('trx'),rij('ball'),
  los('slider','Slider Pike','other'),
 ]),
 fam('rollout','Rollout','core','buik > lats schouders','ab-wheel',[
  rij('ball'),
  los('staand',['Standing Ab Wheel Rollout','Standing Ab Wheel Rollout'],'abwheel',{materiaalNaam:''}),
  los('fallout',['Fallout','Fallout'],'trx'),
  los('slider','Slider Rollout','other'),
 ]),
 fam('russian-twist','Russian Twist','core','schuine-buik > buik','weighted-russian-twist',[
  rij('medball'),rij('kettlebell'),rij('plate'),rij('dumbbell'),
  rij('bodyweight',[['feet-elevated']]),
 ]),
 fam('woodchop','Woodchop','core','schuine-buik > buik schouders','cable-woodchop',[
  rij('cable',[['high-to-low','low-to-high']]),
  rij('dumbbell',[],{tekening:'mdk-basis-romp-draai'}),rij('medball',[],{tekening:'mdk-basis-romp-draai'}),rij('kettlebell',[],{tekening:'mdk-basis-romp-draai'}),
  los('lift-knielend',['Half-Kneeling Lift','Half-Kneeling Lift'],'cable'),
 ]),
 fam('pallof-press','Pallof Press','core','schuine-buik > buik schouders','pallof-press',[
  rij('cable',[['tall-kneeling','split-stance']],{tekeningen:{}}),
  rij('band',[['tall-kneeling','half-kneeling']],{tekening:'banded-pallof-press',tekeningen:{'half-kneeling':'half-kneeling-pallof-press'}}),
  los('boven-hoofd',['Pallof Press with Overhead Raise','Pallof Press with Overhead Raise'],'cable'),
 ]),
 fam('side-bend','Side Bend','core','schuine-buik > buik','dumbbell-side-bend',[
  rij('kettlebell'),rij('cable'),rij('plate'),rij('band'),
  los('back-extension',['Side Bend (45° Back Extension)','45-Degree Side Bend'],'machine',{materiaalNaam:''}),
 ]),
 fam('torso-rotation','Torso Rotation','core','schuine-buik > buik','mdk-basis-romp-draai',[
  rij('machine'),
  rij('band',[['standing']]),
  los('landmine',['Landmine Rotation','Landmine Rotation'],'landmine',{materiaalNaam:''}),
 ]),
 fam('windmill','Windmill','core','schuine-buik > schouders hamstrings billen','mdk-basis-romp-draai',[
  rij('dumbbell'),
 ]),
 fam('mountain-climber','Mountain Climber','core','buik > schouders quadriceps','mountain-climber',[
  los('kruis','Cross-Body Mountain Climber','bodyweight',{spieren:'buik schuine-buik > schouders'}),
  los('slider','Slider Mountain Climber','other'),
  rij('trx'),
 ]),
 fam('hollow','Hollow Body','core','buik > quadriceps','hollow-body-hold',[
  los('tuck',['Hollow Body Hold (Tuck)','Tuck Hollow Body Hold']),
  los('gewicht',['Hollow Body Hold (Weighted)','Weighted Hollow Body Hold'],'plate',{materiaalNaam:''}),
 ]),
 fam('carry','Carry','core','onderarmen > bovenrug buik','farmer-carry',[
  los('farmer-kettlebell',["Farmer's Carry","Farmer's Carry"],'kettlebell'),
  los('farmer-trapbar',["Farmer's Carry","Farmer's Carry"],'trapbar'),
  los('front-rack',['Front Rack Carry','Front Rack Carry'],'kettlebell',{spieren:'buik bovenrug > schouders onderarmen',tekening:'mdk-basis-dragen'}),
  los('overhead-kettlebell',['Overhead Carry (Kettlebell, Single Arm)','Single-Arm Kettlebell Overhead Carry'],'kettlebell',{materiaalNaam:'',spieren:'schouders buik > trapezius schuine-buik',tekening:'mdk-basis-dragen'}),
  los('overhead-dumbbell',['Overhead Carry (Dumbbell, Single Arm)','Single-Arm Dumbbell Overhead Carry'],'dumbbell',{materiaalNaam:'',spieren:'schouders buik > trapezius schuine-buik',tekening:'mdk-basis-dragen'}),
  los('overhead-plate',['Overhead Carry (Plate)','Plate Overhead Carry'],'plate',{materiaalNaam:'',spieren:'schouders buik > trapezius',tekening:'mdk-basis-dragen'}),
  los('bottoms-up',['Bottoms-Up Carry','Bottoms-Up Carry'],'kettlebell',{spieren:'onderarmen schouders > buik',tekening:'mdk-basis-dragen'}),
  los('zercher',['Zercher Carry','Zercher Carry'],'barbell',{spieren:'buik bovenrug > biceps billen',tekening:'mdk-basis-dragen'}),
  los('bear-hug',['Bear Hug Carry','Bear Hug Carry'],'sandbag',{spieren:'buik bovenrug > biceps billen',tekening:'mdk-basis-dragen'}),
  los('goblet',['Goblet Carry','Goblet Carry'],'kettlebell',{spieren:'buik bovenrug > biceps schouders',tekening:'mdk-basis-dragen'}),
  los('kruis',['Cross-Body Carry','Cross-Body Carry'],'kettlebell',{spieren:'buik schuine-buik > schouders onderarmen',tekening:'mdk-basis-dragen'}),
 ]),
 // --- nek ---
 fam('nek',['Neck','Neck'],'nek','','mdk-basis-nek',[
  los('flexie-band',['Neck Flexion','Neck Flexion'],'band'),
  los('extensie-band',['Neck Extension','Neck Extension'],'band'),
  los('zijwaarts-band',['Neck Lateral Flexion','Neck Lateral Flexion'],'band'),
  los('chin-tuck',['Chin Tuck','Chin Tuck']),
 ]),
];
