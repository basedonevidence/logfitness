// Eigen oefeningen van MDK: cardio, sprongen en conditie. Zie ../motor.mjs voor de schrijfwijze.
// cardio: true = gelogd met minuten en kilometers in plaats van herhalingen en kilo's.
import {fam,rij,los,NOTITIE_FAMILIE} from '../motor.mjs';
const B='mdk-basis-';
// Een activiteit die met minuten gelogd wordt: duur(sleutel, [nl, en], materiaal, tekening)
const duur=(sleutel,naam,materiaal,tekening)=>los(sleutel,naam,materiaal,{materiaalNaam:'',tekening,cardio:true});

export default [
 fam('lopen',['Lopen','Running'],'cardio','','running',[
  duur('intervallen',['Lopen (Intervallen)','Interval Running'],'bodyweight','running'),
  duur('tempo',['Lopen (Tempoloop)','Tempo Run'],'bodyweight','running'),
  duur('duurloop',['Lopen (Duurloop)','Long Run'],'bodyweight','running'),
  duur('heuvels',['Lopen (Heuvels)','Hill Running'],'bodyweight','running'),
  duur('sprinten',['Sprinten','Sprints'],'bodyweight','running'),
  duur('trappen',['Traplopen','Stair Climbing'],'bodyweight','stair-climber'),
 ],{notitie:'Lopen getoond; de vorm van deze training kan anders zijn.'}),
 fam('wandelen',['Wandelen','Walking'],'cardio','','walking',[
  duur('nordic',['Nordic Walking','Nordic Walking'],'other','walking'),
  duur('rucking',['Wandelen met rugzak','Rucking'],'other','walking'),
  duur('stevig',['Wandelen (Stevig)','Power Walking'],'bodyweight','walking'),
 ],{notitie:'Wandelen getoond; de vorm van deze training kan anders zijn.'}),
 fam('fietsen',['Fietsen','Cycling'],'cardio','','cycling',[
  duur('spinning',['Spinning','Indoor Cycling Class'],'bike','cycling'),
  duur('mountainbike',['Mountainbiken','Mountain Biking'],'bike','cycling'),
  duur('intervallen',['Fietsen (Intervallen)','Interval Cycling'],'bike','cycling'),
  duur('wielrennen',['Wielrennen','Road Cycling'],'bike','cycling'),
 ],{notitie:'Fietsen getoond; de vorm van deze training kan anders zijn.'}),
 fam('roeien',['Roeien','Rowing'],'cardio','','rowing',[
  duur('intervallen',['Roeien (Intervallen)','Interval Rowing'],'rower','rowing'),
  duur('water',['Roeien (Op het water)','Rowing (On Water)'],'other','rowing'),
  duur('kajak',['Kajakken','Kayaking'],'other','rowing'),
  duur('sup',['Suppen','Stand-Up Paddleboarding'],'other',B+'staan'),
 ],{notitie:'Roeien getoond; de vorm van deze activiteit kan anders zijn.'}),
 fam('zwemmen',['Zwemmen','Swimming'],'cardio','','swimming',[
  duur('crawl',['Zwemmen (Crawl)','Freestyle Swimming'],'pool','swimming'),
  duur('schoolslag',['Zwemmen (Schoolslag)','Breaststroke Swimming'],'pool','swimming'),
  duur('rugslag',['Zwemmen (Rugslag)','Backstroke Swimming'],'pool','swimming'),
  duur('aquajogging',['Aquajogging','Aqua Jogging'],'pool','running'),
 ],{notitie:'Zwemmen getoond; de slag of de vorm kan anders zijn.'}),
 fam('toestel-cardio',['Cardio','Cardio'],'cardio','','stair-climber',[
  duur('versaclimber',['Klimtoestel','Vertical Climber'],'other','stair-climber'),
  duur('double-unders',['Touwspringen (Double Unders)','Double Unders'],'jumprope','jump-rope'),
 ]),
 fam('vechtsport',['Vechtsport','Combat'],'cardio','','mdk-basis-stoot',[
  duur('bokszak',['Boksen (Bokszak)','Heavy Bag Boxing'],'other',B+'stoot'),
  duur('schaduwboksen',['Schaduwboksen','Shadow Boxing'],'bodyweight',B+'stoot'),
  duur('kickboksen',['Kickboksen (Bokszak)','Heavy Bag Kickboxing'],'other',B+'trap'),
 ]),
 fam('sport',['Sport','Sport'],'cardio','','mdk-basis-lopen',[
  duur('dansen',['Dansen','Dancing'],'bodyweight',B+'staan'),
  duur('aerobics',['Aerobics','Aerobics'],'bodyweight','jumping-jack'),
  duur('step-aerobics',['Step Aerobics','Step Aerobics'],'box','step-up'),
  duur('voetbal',['Voetbal','Football (Soccer)'],'other',B+'lopen'),
  duur('tennis',['Tennis','Tennis'],'other',B+'lopen'),
  duur('padel',['Padel','Padel'],'other',B+'lopen'),
  duur('squash',['Squash','Squash'],'other',B+'lopen'),
  duur('badminton',['Badminton','Badminton'],'other',B+'lopen'),
  duur('basketbal',['Basketbal','Basketball'],'other',B+'sprong'),
  duur('volleybal',['Volleybal','Volleyball'],'other',B+'sprong'),
  duur('hockey',['Hockey','Field Hockey'],'other',B+'lopen'),
  duur('golf',['Golf','Golf'],'other',B+'romp-draai'),
  duur('skeeleren',['Skeeleren','Inline Skating'],'other','skater-hop'),
  duur('langlaufen',['Langlaufen','Cross-Country Skiing'],'other','skierg'),
  duur('skien',['Skiën','Downhill Skiing'],'other',B+'door-de-knieen'),
  duur('klimmen',['Klimmen','Climbing'],'other',B+'hangen'),
 ],{notitie:NOTITIE_FAMILIE}),
 fam('battle-ropes','Battle Ropes','cardio','','battle-ropes',[
  duur('wissel',['Battle Ropes (Alternating Waves)','Battle Rope Alternating Waves'],'rope','battle-ropes'),
  duur('dubbel',['Battle Ropes (Double Waves)','Battle Rope Double Waves'],'rope','battle-ropes'),
  duur('slams',['Battle Ropes (Slams)','Battle Rope Slams'],'rope','battle-ropes'),
  duur('cirkels',['Battle Ropes (Circles)','Battle Rope Circles'],'rope','battle-ropes'),
 ]),
 // --- sprongen en loopoefeningen: met herhalingen gelogd ---
 fam('sprong',['Jump','Jump'],'benen','quadriceps > billen kuiten','mdk-basis-sprong',[
  los('box','Box Jump','box',{materiaalNaam:''}),
  los('box-enkel','Single-Leg Box Jump','box',{materiaalNaam:''}),
  los('box-zittend','Seated Box Jump','box',{materiaalNaam:''}),
  los('depth','Depth Jump','box',{materiaalNaam:''}),
  los('pogo','Pogo Jump','bodyweight',{groep:'kuiten',spieren:'kuiten > quadriceps'}),
  los('lateraal','Lateral Bound','bodyweight',{tekening:'skater-hop',spieren:'quadriceps billen > kuiten'}),
 ]),
 fam('burpee','Burpee','benen','quadriceps > hamstrings billen borst schouders buik','burpee',[
  los('box-jump','Burpee Box Jump','box',{materiaalNaam:''}),
  los('pull-up',['Burpee Pull-up','Burpee Pull-Up'],'pullupbar',{spieren:'quadriceps lats > borst schouders buik biceps'}),
  los('broad-jump','Burpee Broad Jump'),
  los('devil-press','Devil Press','dumbbell',{spieren:'quadriceps schouders > billen borst buik'}),
  los('man-maker','Man Maker','dumbbell',{spieren:'quadriceps schouders > borst bovenrug buik'}),
 ]),
 fam('loopdrill',['Drill','Drill'],'benen','quadriceps > hamstrings billen kuiten','high-knees',[
  los('a-skip','A-Skip'),
  los('b-skip','B-Skip'),
  los('butt-kicks','Butt Kicks','bodyweight',{spieren:'hamstrings > kuiten quadriceps',tekening:B+'lopen'}),
  los('carioca','Carioca','bodyweight',{tekening:'lateral-shuffle'}),
  los('backpedal','Backpedal','bodyweight',{tekening:B+'lopen'}),
  los('shuttle-run','Shuttle Run','bodyweight',{tekening:B+'lopen'}),
  los('ladder','Agility Ladder Drill','other',{materiaalNaam:'',tekening:'fast-feet'}),
  los('cone',['Cone Drill (5-10-5)','5-10-5 Cone Drill'],'other',{materiaalNaam:'',tekening:'lateral-shuffle'}),
  los('duck-walk','Duck Walk','bodyweight',{tekening:B+'door-de-knieen',spieren:'quadriceps > billen'}),
  los('beer-zijwaarts','Lateral Bear Crawl','bodyweight',{groep:'core',spieren:'buik > schouders quadriceps',tekening:'bear-crawl'}),
  los('beer-achteruit','Backward Bear Crawl','bodyweight',{groep:'core',spieren:'buik > schouders quadriceps',tekening:'bear-crawl'}),
 ]),
 // --- medicijnbal, thrusters en zandzak ---
 fam('medicijnbal',['Medicine Ball','Medicine Ball'],'core','buik > schouders lats','mdk-basis-werpen',[
  los('wall-ball','Wall Ball','medball',{materiaalNaam:'',groep:'benen',spieren:'quadriceps schouders > billen triceps'}),
  los('rotatie','Rotational Throw','medball',{spieren:'schuine-buik > buik schouders'}),
  los('overhead','Overhead Throw','medball',{spieren:'buik lats > schouders'}),
 ]),
 fam('thruster','Thruster','benen','quadriceps schouders > billen triceps buik','mdk-basis-druk-omhoog',[
  rij('barbell'),rij('dumbbell',[['','single-arm']]),
 ]),
 fam('snatch','Snatch','schouders','schouders billen > hamstrings trapezius quadriceps','mdk-basis-tillen',[
  rij('dumbbell',[['single-arm']]),
 ]),
 fam('zandzak',['Sandbag','Sandbag'],'rug','billen hamstrings > onderrug bovenrug biceps','mdk-basis-tillen',[
  los('clean','Sandbag Clean','sandbag',{materiaalNaam:''}),
  los('schouderen','Sandbag Shouldering','sandbag',{materiaalNaam:''}),
  los('squat','Sandbag Squat','sandbag',{materiaalNaam:'',groep:'benen',spieren:'quadriceps > billen buik bovenrug',tekening:B+'door-de-knieen'}),
 ]),
];
