// Eigen oefeningen van MDK: schouders en trapezius. Zie ../motor.mjs voor de schrijfwijze.
import {fam,rij,los} from '../motor.mjs';

export default [
 fam('overhead-press','Overhead Press','schouders','schouders > triceps bovenrug','overhead-press',[
  rij('barbell',[['','seated']]),
  rij('dumbbell',[['','seated'],['','neutral','single-arm','alternating']],{tekening:'standing-dumbbell-press',tekeningen:{seated:'seated-dumbbell-press'}}),
  rij('kettlebell',[['','half-kneeling','tall-kneeling','seated'],['single-arm','double']],{niet:['half-kneeling+double'],tekening:'standing-dumbbell-press',tekeningen:{seated:'seated-dumbbell-press'}}),
  los('bottoms-up','Bottoms-Up Press','kettlebell',{tekening:'standing-dumbbell-press',spieren:'schouders > triceps onderarmen'}),
  rij('smith',[['seated','standing']]),
  rij('machine',[['','single-arm']],{tekening:'machine-shoulder-press'}),
  rij('cable',[['','seated'],['single-arm']],{tekening:'mdk-basis-druk-omhoog'}),
  rij('band',[['','single-arm']],{tekening:'mdk-basis-druk-omhoog'}),
 ]),
 fam('behind-the-neck-press','Behind-the-Neck Press','schouders','schouders > triceps bovenrug','overhead-press',[
  rij('barbell',[['','seated']]),
 ]),
 fam('z-press','Z Press','schouders','schouders > triceps buik','mdk-basis-druk-omhoog',[
  rij('barbell'),rij('dumbbell',[['','single-arm']]),rij('kettlebell',[['single-arm','double']]),
 ]),
 fam('push-press','Push Press','schouders','schouders > triceps quadriceps','push-press',[
  rij('barbell'),rij('dumbbell',[['','single-arm']]),rij('kettlebell',[['single-arm','double']]),
 ]),
 fam('arnold-press','Arnold Press','schouders','schouders > triceps','arnold-press',[
  rij('dumbbell',[['','seated','single-arm']]),rij('kettlebell',[['single-arm']]),
 ]),
 fam('landmine-press','Landmine Press','schouders','schouders > triceps borst','landmine-press',[
  rij('landmine',[['','half-kneeling','tall-kneeling'],['','single-arm']],{materiaalNaam:''}),
 ]),
 fam('handstand-push-up',['Handstand Push-up','Handstand Push-Up'],'schouders','schouders > triceps trapezius','handstand-push-up',[
  rij('bodyweight',[['deficit','eccentric']]),
  los('vrij',['Freestanding Handstand Push-up','Freestanding Handstand Push-Up']),
  los('hold-muur',['Handstand Hold (Wall)','Wall Handstand Hold'],'wall',{tekening:'wall-handstand-push-up',spieren:'schouders > trapezius buik'}),
  los('hold',['Handstand Hold','Handstand Hold'],'bodyweight',{spieren:'schouders > trapezius buik'}),
  los('pike-deficit',['Pike Push-up (Deficit)','Deficit Pike Push-Up'],'bodyweight',{tekening:'pike-push-up'}),
 ]),
 fam('lateral-raise','Lateral Raise','schouders','schouders > bovenrug','lateral-raise',[
  rij('dumbbell',[['','seated'],['','single-arm']]),
  rij('dumbbell',[['chest-supported']],{sleutel:'dumbbell-steun'}),
  los('lean-away','Lean-Away Lateral Raise','dumbbell'),
  los('zijlig','Side-Lying Lateral Raise','dumbbell',{tekening:'mdk-basis-zijlig-arm-heffen'}),
  rij('cable',[['','single-arm']],{tekening:'cable-lateral-raise'}),
  los('kabel-achter','Behind-the-Back Lateral Raise','cable',{tekening:'cable-lateral-raise'}),
  los('kabel-lean','Lean-Away Lateral Raise','cable',{tekening:'cable-lateral-raise'}),
  rij('machine',[['','single-arm']],{tekening:'machine-lateral-raise'}),
  rij('band',[['','single-arm']]),rij('kettlebell'),rij('plate'),
  los('lu','Lu Raise','plate',{spieren:'schouders > trapezius bovenrug'}),
 ]),
 fam('front-raise','Front Raise','schouders','schouders > borst','front-raise',[
  rij('dumbbell',[['','alternating','single-arm','neutral']]),
  rij('dumbbell',[['seated'],['','alternating']],{sleutel:'dumbbell-zittend'}),
  rij('barbell'),rij('ez'),rij('plate',[],{tekening:'plate-front-raise'}),
  rij('cable',[['','single-arm','rope']],{tekening:'cable-front-raise'}),
  rij('band'),rij('kettlebell'),
  los('bus-driver','Bus Driver','plate',{tekening:'plate-front-raise'}),
 ]),
 fam('rear-delt-fly','Rear Delt Fly','schouders','schouders > bovenrug trapezius','rear-delt-fly',[
  rij('dumbbell',[['bent-over','chest-supported'],['','single-arm']],{tekeningen:{'bent-over':'bent-over-rear-delt-raise'}}),
  rij('dumbbell',[['seated']],{sleutel:'dumbbell-zittend'}),
  rij('cable',[['','single-arm']],{tekening:'cable-rear-delt-fly'}),
  rij('band'),rij('trx',[],{tekening:'mdk-basis-armen-spreiden'}),
  los('pec-deck-enkel',['Reverse Pec Deck (Single Arm)','Single-Arm Reverse Pec Deck'],'machine',{materiaalNaam:'',tekening:'reverse-pec-deck'}),
 ]),
 fam('face-pull','Face Pull','schouders','schouders > bovenrug trapezius','face-pull',[
  rij('cable',[['','tall-kneeling','half-kneeling','seated']]),
  rij('band',[],{tekening:'banded-face-pull'}),rij('trx'),
 ]),
 fam('upright-row','Upright Row','schouders','schouders > bovenrug biceps','upright-row',[
  rij('barbell',[['','wide']]),rij('ez'),rij('dumbbell',[['','single-arm']]),rij('cable',[['','rope']]),rij('kettlebell'),rij('band'),rij('smith'),
 ]),
 fam('shrug','Shrug','rug','trapezius > bovenrug onderarmen','shrug',[
  rij('barbell'),
  los('achter','Behind-the-Back Shrug','barbell'),
  los('overhead','Overhead Shrug','barbell',{spieren:'trapezius > schouders bovenrug',tekening:'mdk-basis-armen-omhoog'}),
  rij('dumbbell',[['','seated','chest-supported','single-arm']],{tekening:'dumbbell-shrug'}),
  rij('trapbar'),rij('smith'),rij('cable',[['','single-arm']]),rij('kettlebell',[],{tekening:'dumbbell-shrug'}),rij('band'),rij('machine'),
 ]),
 fam('external-rotation','External Rotation','schouders','schouders > bovenrug','mdk-basis-schouder-rotatie',[
  rij('cable'),rij('band'),rij('dumbbell',[['side-lying','seated']],{tekeningen:{'side-lying':'mdk-basis-zijlig-arm-buigen'}}),
 ]),
 fam('external-rotation-90',['External Rotation 90/90','90/90 External Rotation'],'schouders','schouders > bovenrug','mdk-basis-schouder-rotatie-hoog',[
  rij('cable'),rij('band'),rij('dumbbell'),
 ]),
 fam('internal-rotation','Internal Rotation','schouders','schouders > borst lats','mdk-basis-schouder-rotatie',[
  rij('cable'),rij('band'),rij('dumbbell',[['side-lying']],{tekeningen:{'side-lying':'mdk-basis-zijlig-arm-buigen'}}),
 ]),
 fam('y-raise','Y Raise','schouders','schouders > trapezius bovenrug','prone-y-raise',[
  rij('dumbbell',[['chest-supported']]),rij('cable'),rij('trx'),rij('band'),
 ]),
 fam('t-raise','T Raise','schouders','schouders > bovenrug trapezius','prone-t-raise',[
  rij('dumbbell',[['chest-supported']]),rij('trx'),rij('band'),
 ]),
 fam('w-raise','W Raise','schouders','schouders > bovenrug trapezius','mdk-basis-armen-w',[
  rij('bodyweight',[['prone']]),rij('dumbbell',[['chest-supported']]),rij('band'),rij('trx'),
 ]),
 fam('halo','Halo','schouders','schouders > buik trapezius','mdk-basis-halo',[
  rij('kettlebell'),rij('plate'),rij('dumbbell'),
 ]),
];
