// Olympisch gewichtheffen: clean, snatch, jerk en hun deeloefeningen. Van opzij; de schijf is die aan de overkant.
import {samen,staan,kwart,diepRechtop,split,TIL,RACK,RACK_LAAG,BOVEN,BOVEN_BREED,NEK,halter,alles,per,plat,tenen,HEUP} from '../houdingen.mjs';
import {kist,smith,dumbbell,schijf} from '../spullen.mjs';

const stang=halter();
const blokken=()=>kist(-12,30,30);
const tillen=(a,b,spullen=stang)=>({groep:'gewichtheffen',aanzicht:'zij',poses:[a,b],spullen});
// Vangen: in een diepe squat, in een kwart squat (power), in spreidstand (split), of staand.
const rackDiep=diepRechtop(RACK),rackKwart=kwart(RACK),rackSplit=split(RACK),rackStaand=staan(RACK);
const bovenDiep=diepRechtop({arm:{r:[90,90]}}),bovenDiepBreed=diepRechtop({arm:{r:[90,90],len:[0.84,0.84]}});
const bovenKwart=kwart(BOVEN),bovenKwartBreed=kwart(BOVEN_BREED),bovenSplit=split(BOVEN),bovenSplitBreed=split(BOVEN_BREED);
const nekStaand=staan({arm:NEK});

export default {
 Clean:tillen(TIL.vloer(),rackDiep),
 Clean_Pull:tillen(TIL.vloer(),TIL.trek()),
 Clean_Shrug:tillen(TIL.bovenKnie(),TIL.schouderophaal()),
 Clean_and_Jerk:tillen(TIL.vloer(),bovenSplit),
 Clean_and_Press:tillen(TIL.vloer(),staan(BOVEN)),
 Clean_from_Blocks:tillen(TIL.blok(),rackDiep,alles(stang,blokken)),
 Hang_Clean:tillen(TIL.bovenKnie(),rackDiep),
 'Hang_Clean_-_Below_the_Knees':tillen(TIL.onderKnie(),rackDiep),
 Hang_Snatch:tillen(TIL.bovenKnie(),bovenDiepBreed),
 'Hang_Snatch_-_Below_Knees':tillen(TIL.onderKnie(),bovenDiepBreed),
 Heaving_Snatch_Balance:tillen(nekStaand,bovenDiepBreed),
 Jerk_Balance:tillen(samen(staan(RACK_LAAG),{beenV:plat(12),beenA:plat(-10)}),samen(staan(BOVEN),{heup:[4,HEUP-6],beenV:plat(30),beenA:tenen(-22,-30)})),
 Jerk_Dip_Squat:tillen(staan(RACK_LAAG),kwart(RACK_LAAG)),
 Muscle_Snatch:tillen(TIL.vloerBreed(),staan(BOVEN_BREED)),
 Power_Clean:tillen(TIL.vloer(),rackKwart),
 Power_Clean_from_Blocks:tillen(TIL.blok(),rackKwart,alles(stang,blokken)),
 Power_Jerk:tillen(staan(RACK_LAAG),bovenKwart),
 Power_Snatch:tillen(TIL.vloerBreed(),bovenKwartBreed),
 Power_Snatch_from_Blocks:tillen(TIL.blok(),bovenKwartBreed,alles(stang,blokken)),
 Rack_Delivery:tillen(staan({arm:{r:[24,-96],len:[0.45,1]}}),rackStaand),
 Snatch:tillen(TIL.vloerBreed(),bovenDiepBreed),
 Snatch_Balance:tillen(kwart({arm:NEK}),bovenDiepBreed),
 Snatch_Pull:tillen(TIL.vloerBreed(),TIL.trekHoog()),
 Snatch_Shrug:tillen(TIL.bovenKnie(),TIL.schouderophaal()),
 Snatch_from_Blocks:tillen(TIL.blok(),bovenDiepBreed,alles(stang,blokken)),
 Split_Clean:tillen(TIL.vloer(),rackSplit),
 Split_Jerk:tillen(staan(RACK_LAAG),bovenSplit),
 Split_Snatch:tillen(TIL.vloerBreed(),bovenSplitBreed),
 Squat_Jerk:tillen(staan(RACK_LAAG),bovenDiep),
 Overhead_Squat:tillen(staan(BOVEN_BREED),bovenDiepBreed),
 Smith_Machine_Hang_Power_Clean:tillen(TIL.bovenKnie(),rackKwart,alles(stang,()=>smith(9))),
 Dumbbell_Clean:tillen(TIL.bovenKnie({arm:{p:[10,52]}}),staan({arm:{r:[-40,128]}}),g=>dumbbell(g.GV,g.hV+90)),
};
