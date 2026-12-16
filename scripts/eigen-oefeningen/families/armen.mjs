// Eigen oefeningen van MDK: armen (biceps, triceps, onderarmen). Zie ../motor.mjs voor de schrijfwijze.
import {fam,rij,los} from '../motor.mjs';
const HOEK=['','incline','decline'];

export default [
 // --- biceps ---
 fam('curl','Curl','armen','biceps > onderarmen','bicep-curl',[
  rij('barbell',[['','wide','close']]),
  rij('ez',[['','wide','close']],{tekening:'ez-bar-curl'}),
  rij('dumbbell',[['','seated','incline'],['','alternating','single-arm']],{tekeningen:{incline:'incline-dumbbell-curl'}}),
  los('zottman','Zottman Curl','dumbbell',{spieren:'biceps onderarmen'}),
  los('waiter','Waiter Curl','dumbbell'),
  los('drag-dumbbell','Drag Curl','dumbbell',{tekening:'drag-curl'}),
  los('drag-cable','Drag Curl','cable',{tekening:'drag-curl'}),
  los('drag-smith','Drag Curl','smith',{tekening:'drag-curl'}),
  rij('cable',[['single-arm','ez-grip']],{tekening:'cable-curl'}),
  los('kabel-hoog',['High Cable Curl','High Cable Curl'],'cable',{materiaalNaam:'',tekening:'mdk-basis-armen-spreiden'}),
  los('bayesian','Bayesian Curl','cable',{tekening:'cable-curl'}),
  los('kabel-liggend',['Lying Cable Curl','Lying Cable Curl'],'cable',{materiaalNaam:'',tekening:'cable-curl'}),
  rij('machine',[['','single-arm']],{tekening:'preacher-curl'}),
  rij('band',[['','single-arm']]),rij('kettlebell'),rij('trx'),rij('plate'),
 ]),
 fam('hammer-curl','Hammer Curl','armen','biceps > onderarmen','hammer-curl',[
  rij('dumbbell',[['','seated','incline'],['','alternating']]),
  rij('dumbbell',[['single-arm']],{sleutel:'dumbbell-enkel'}),
  rij('cable',[['rope']],{tekening:'rope-hammer-curl'}),
  rij('kettlebell'),rij('band'),
  los('preacher','Preacher Hammer Curl','dumbbell',{tekening:'preacher-curl'}),
 ]),
 fam('preacher-curl','Preacher Curl','armen','biceps > onderarmen','preacher-curl',[
  rij('barbell'),rij('ez',[['','reverse']]),rij('dumbbell',[['','single-arm']]),rij('cable'),rij('machine',[['','single-arm']]),
 ]),
 fam('concentration-curl','Concentration Curl','armen','biceps > onderarmen','concentration-curl',[
  rij('dumbbell'),rij('cable'),rij('kettlebell'),
 ]),
 fam('spider-curl','Spider Curl','armen','biceps > onderarmen','spider-curl',[
  rij('ez'),rij('barbell'),rij('dumbbell'),
 ]),
 fam('reverse-curl','Reverse Curl','armen','onderarmen > biceps','reverse-curl',[
  rij('barbell'),rij('ez'),rij('dumbbell'),rij('cable'),rij('band'),
 ]),
 // --- triceps ---
 fam('pushdown','Triceps Pushdown','armen','triceps','tricep-pushdown',[
  rij('cable',[['','straight-bar','v-bar','rope','ez-grip','reverse','single-arm']],{materiaalNaam:'',tekeningen:{rope:'rope-tricep-pushdown'}}),
  rij('cable',[['single-arm'],['reverse']],{sleutel:'kabel-enkel-omgekeerd',materiaalNaam:''}),
  rij('band'),
 ]),
 fam('overhead-extension','Overhead Triceps Extension','armen','triceps > schouders','overhead-tricep-extension',[
  rij('dumbbell',[['','seated'],['','single-arm']],{tekening:'dumbbell-overhead-tricep-extension',tekeningen:{'single-arm':'single-arm-dumbbell-tricep-extension'}}),
  rij('ez',[['','seated']]),rij('barbell',[['','seated']]),
  rij('cable',[['rope','straight-bar','single-arm']]),
  rij('kettlebell'),rij('band',[['','single-arm']]),rij('plate'),
  rij('dumbbell',[['incline']],{sleutel:'dumbbell-schuin',tekening:'dumbbell-overhead-tricep-extension'}),
  rij('ez',[['incline']],{sleutel:'ez-schuin'}),
 ]),
 fam('triceps-extension','Triceps Extension','armen','triceps > schouders buik','mdk-basis-strekken-arm',[
  rij('trx'),rij('rings'),
 ]),
 fam('skull-crusher','Skull Crusher','armen','triceps > schouders','skull-crusher',[
  rij('barbell',[HOEK]),rij('ez',[HOEK]),
  rij('dumbbell',[HOEK,['','single-arm']],{tekening:'single-dumbbell-skullcrusher'}),
  rij('cable'),rij('kettlebell'),rij('band'),
  los('rolling','Rolling Triceps Extension','dumbbell',{tekening:'single-dumbbell-skullcrusher'}),
  los('california','California Press','barbell',{spieren:'triceps > borst schouders',tekening:'close-grip-bench-press'}),
 ]),
 fam('triceps-kickback','Triceps Kickback','armen','triceps > schouders','tricep-kickback',[
  rij('dumbbell',[['','single-arm']]),rij('cable'),rij('band'),
 ]),
 fam('bench-dip','Bench Dip','armen','triceps > borst schouders','bench-dip',[
  rij('bodyweight',[['weighted','feet-elevated']]),
 ]),
 // --- onderarmen ---
 fam('wrist-curl','Wrist Curl','armen','onderarmen','wrist-curl',[
  rij('barbell'),rij('dumbbell',[['','single-arm']]),rij('cable'),rij('ez'),rij('band'),
  los('achter','Behind-the-Back Wrist Curl','barbell'),
 ]),
 fam('wrist-extension','Wrist Extension','armen','onderarmen','wrist-extension',[
  rij('barbell'),rij('dumbbell',[['','single-arm']]),rij('cable'),rij('band'),
 ]),
 fam('onderarm',['Forearm','Forearm'],'armen','onderarmen','mdk-basis-onderarm-draaien',[
  los('pronatie',['Forearm Pronation','Forearm Pronation'],'dumbbell'),
  los('supinatie',['Forearm Supination','Forearm Supination'],'dumbbell'),
  los('pronatie-band',['Forearm Pronation','Forearm Pronation'],'band'),
  los('supinatie-band',['Forearm Supination','Forearm Supination'],'band'),
  los('radiaal',['Radial Deviation','Radial Deviation'],'dumbbell',{tekening:'mdk-basis-pols'}),
  los('ulnair',['Ulnar Deviation','Ulnar Deviation'],'dumbbell',{tekening:'mdk-basis-pols'}),
  los('farmer-hold',['Farmer Hold','Farmer Hold'],'dumbbell',{tekening:'farmer-carry'}),
  los('towel-hang',['Towel Hang','Towel Hang'],'towel',{materiaalNaam:'',tekening:'dead-hang',spieren:'onderarmen > lats'}),
  los('gripper',['Hand Gripper','Hand Gripper'],'other',{tekening:'mdk-basis-pols'}),
  los('finger-curl',['Finger Curl','Finger Curl'],'barbell',{tekening:'wrist-curl'}),
 ]),
];
