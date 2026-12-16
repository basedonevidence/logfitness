// Eigen oefeningen van MDK: rug. Zie ../motor.mjs voor de schrijfwijze.
import {fam,rij,los} from '../motor.mjs';
const ROEI='lats bovenrug > biceps schouders';

export default [
 fam('pull-up',['Pull-up','Pull-Up'],'rug','lats > biceps bovenrug onderarmen','pull-up',[
  rij('pullupbar',[['wide','close','mixed','pause','eccentric']],{tekeningen:{eccentric:'negative-pull-up'}}),
  los('band-hulp',['Assisted Pull-up (Band)','Band-Assisted Pull-Up'],'band',{materiaalNaam:'',tekening:'assisted-pull-up'}),
  los('archer',['Archer Pull-up','Archer Pull-Up'],'pullupbar'),
  los('typewriter',['Typewriter Pull-up','Typewriter Pull-Up'],'pullupbar'),
  los('chest-to-bar',['Chest-to-Bar Pull-up','Chest-to-Bar Pull-Up'],'pullupbar'),
  los('kipping',['Kipping Pull-up','Kipping Pull-Up'],'pullupbar'),
  los('rings',['Pull-up','Pull-Up'],'rings'),
  los('hold',['Pull-up Hold (Top)','Top Pull-Up Hold'],'pullupbar',{materiaalNaam:''}),
  los('wereld',['Around-the-World Pull-up','Around-the-World Pull-Up'],'pullupbar'),
 ]),
 fam('chin-up',['Chin-up','Chin-Up'],'rug','lats biceps > bovenrug onderarmen','chin-up',[
  rij('pullupbar',[['close','wide','pause','eccentric']]),
  los('band-hulp',['Assisted Chin-up (Band)','Band-Assisted Chin-Up'],'band',{materiaalNaam:'',tekening:'assisted-chin-up'}),
  los('rings',['Chin-up','Chin-Up'],'rings'),
  los('hold',['Chin-up Hold (Top)','Top Chin-Up Hold'],'pullupbar',{materiaalNaam:''}),
  los('sternum',['Sternum Chin-up','Sternum Chin-Up'],'pullupbar'),
 ]),
 fam('lat-pulldown','Lat Pulldown','rug','lats > biceps bovenrug','lat-pulldown',[
  rij('cable',[['','wide','close','neutral','supinated','v-bar','rope','single-arm']],{materiaalNaam:'',tekeningen:{wide:'wide-grip-lat-pulldown',close:'close-grip-lat-pulldown','v-bar':'close-grip-lat-pulldown',neutral:'close-grip-lat-pulldown'}}),
  rij('cable',[['kneeling','half-kneeling'],['single-arm']],{sleutel:'kabel-knielend',materiaalNaam:''}),
  rij('machine',[['','single-arm']]),
  rij('band',[['','kneeling']],{tekening:'banded-lat-pulldown'}),
 ]),
 fam('straight-arm-pulldown','Straight-Arm Pulldown','rug','lats > triceps buik','straight-arm-pulldown',[
  rij('cable',[['','rope','single-arm']]),rij('band'),
  los('lat-prayer','Lat Prayer','cable'),
 ]),
 fam('row','Row','rug',ROEI,'barbell-row',[
  rij('barbell',[['','supinated','wide']]),
  los('yates','Yates Row','barbell'),
  los('seal-barbell','Seal Row','barbell',{tekening:'chest-supported-row'}),
  los('seal-dumbbell','Seal Row','dumbbell',{tekening:'chest-supported-row'}),
  rij('dumbbell',[['bent-over'],['','neutral','alternating']],{sleutel:'dumbbell-voorover',tekening:'dumbbell-bent-over-row'}),
  rij('dumbbell',[['single-arm']],{sleutel:'dumbbell-enkel',tekening:'one-arm-dumbbell-row'}),
  rij('dumbbell',[['chest-supported'],['','neutral','single-arm']],{sleutel:'dumbbell-steun',tekening:'chest-supported-row'}),
  los('renegade','Renegade Row','dumbbell',{spieren:'lats bovenrug > biceps buik schouders',tekening:'mdk-basis-steunen'}),
  los('kroc','Kroc Row','dumbbell',{tekening:'one-arm-dumbbell-row'}),
  rij('kettlebell',[['single-arm','double']],{tekening:'one-arm-dumbbell-row',tekeningen:{double:'dumbbell-bent-over-row'}}),
  los('gorilla','Gorilla Row','kettlebell',{tekening:'dumbbell-bent-over-row'}),
  rij('cable',[['seated'],['','wide','rope','v-bar','supinated','single-arm']],{sleutel:'kabel-zittend',tekening:'seated-row',tekeningen:{'single-arm':'single-arm-cable-row'}}),
  rij('cable',[['standing','half-kneeling'],['','single-arm']],{sleutel:'kabel-staand',tekening:'single-arm-cable-row'}),
  rij('cable',[['split-stance'],['single-arm']],{sleutel:'kabel-split',tekening:'single-arm-cable-row'}),
  rij('machine',[['','single-arm','neutral','chest-supported']],{tekening:'machine-row'}),
  rij('band',[['seated','standing','bent-over']],{tekening:'banded-row'}),
  rij('band',[['standing'],['single-arm']],{sleutel:'band-enkel',tekening:'banded-row'}),
  rij('trx',[['single-arm','wide']],{tekening:'inverted-row'}),
  rij('rings',[],{tekening:'inverted-row'}),
  rij('smith'),rij('trapbar'),
  los('landmine-enkel',['Landmine Row (Single Arm)','Single-Arm Landmine Row'],'landmine',{materiaalNaam:'',tekening:'meadows-row'}),
  los('t-bar-landmine',['T-bar Row (Landmine)','Landmine T-Bar Row'],'landmine',{materiaalNaam:'',tekening:'t-bar-row'}),
  los('t-bar-steun',['T-bar Row (Chest Supported)','Chest-Supported T-Bar Row'],'machine',{materiaalNaam:'',tekening:'t-bar-row'}),
 ]),
 fam('high-row','High Row','rug',ROEI,'mdk-basis-trekken',[
  rij('cable',[['','single-arm']]),rij('cable',[['half-kneeling'],['single-arm']],{sleutel:'kabel-knielend'}),rij('machine',[['','single-arm']]),
 ]),
 fam('low-row','Low Row','rug',ROEI,'machine-row',[
  rij('machine',[['','single-arm']]),
 ]),
 fam('inverted-row','Inverted Row','rug','lats bovenrug > biceps buik','inverted-row',[
  rij('bodyweight',[['feet-elevated','supinated','wide','weighted','single-arm','pause']]),
 ]),
 fam('deadlift','Deadlift','rug','hamstrings billen > onderrug bovenrug onderarmen','deadlift',[
  rij('barbell',[['deficit','pause']]),
  los('snatch-grip','Snatch-Grip Deadlift','barbell'),
  los('jefferson','Jefferson Deadlift','barbell'),
  rij('barbell',[['sumo'],['deficit','pause']],{sleutel:'barbell-sumo',tekening:'sumo-deadlift',spieren:'hamstrings billen > onderrug quadriceps'}),
  rij('dumbbell',[['','sumo']],{tekeningen:{sumo:'dumbbell-sumo-deadlift'}}),
  rij('kettlebell',[['','sumo','double']],{tekeningen:{sumo:'dumbbell-sumo-deadlift'}}),
  rij('smith'),rij('band'),rij('cable'),rij('landmine'),
  rij('trapbar',[['deficit']],{tekening:'trap-bar-deadlift'}),
  los('suitcase-kettlebell','Suitcase Deadlift','kettlebell',{spieren:'hamstrings billen > onderrug schuine-buik onderarmen'}),
  los('suitcase-dumbbell','Suitcase Deadlift','dumbbell',{spieren:'hamstrings billen > onderrug schuine-buik onderarmen'}),
  los('suitcase-barbell','Suitcase Deadlift','barbell',{spieren:'hamstrings billen > onderrug schuine-buik onderarmen'}),
 ]),
 fam('rack-pull','Rack Pull','rug','hamstrings billen > onderrug bovenrug trapezius','rack-pull',[
  rij('smith'),rij('trapbar'),
  los('boven-knie',['Rack Pull (Barbell, Above Knee)','Above-Knee Barbell Rack Pull'],'barbell',{materiaalNaam:''}),
 ]),
 fam('back-extension','Back Extension','rug','onderrug > billen hamstrings','back-extension',[
  rij('plate'),rij('barbell'),rij('band'),rij('dumbbell'),rij('ball'),
  rij('bodyweight',[['single-leg','isometric']]),
  los('ghd',['GHD Back Extension','GHD Back Extension'],'machine',{materiaalNaam:''}),
 ]),
 fam('reverse-hyper','Reverse Hyperextension','rug','billen onderrug > hamstrings','reverse-hyperextension',[
  rij('machine'),rij('ball'),
  los('bank',['Reverse Hyperextension (Bench)','Bench Reverse Hyperextension'],'bodyweight',{materiaalNaam:''}),
 ]),
 fam('lat-pullover','Lat Pullover','rug','lats > triceps borst','mdk-basis-pullover',[
  rij('machine'),
 ]),
];
