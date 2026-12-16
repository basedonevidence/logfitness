// Bouwstenen voor houdingen van de eigen oefenfiguren (van opzij, het figuur kijkt naar rechts), en kleine
// hulpjes om een oefening te beschrijven. Alle maten in centimeters; de grond ligt op y = 0.
import {rad} from './meetkunde.mjs';
import {schijf} from './spullen.mjs';

export const HEUP=92.5;      // hoogte van de heup bij rechtop staan
export const ENKEL=8;        // hoogte van de enkel met de voet plat
export const samen=(...delen)=>Object.assign({},...delen);

// --- voeten ---------------------------------------------------------------------------------------------------------
export const plat=(x=0)=>({p:[x,ENKEL]});
// Op de tenen: de enkel komt omhoog en de voet wijst schuin naar beneden; de bal van de voet blijft op de grond.
export const tenen=(x=0,v=-35,hoog=0)=>({p:[x,hoog+15.2*Math.sin(rad(-v))+5.6*Math.cos(rad(v))+2.4],v});
// Benen in spreidstand (voor en achter): voorste voet plat, achterste op de tenen.
export const spreid=(voor=30,achter=-42,v=-55)=>({beenV:plat(voor),beenA:tenen(achter,v)});

// --- staan, zakken, buigen ------------------------------------------------------------------------------------------
export const staan=(extra={})=>samen({heup:[0,HEUP],romp:90,been:plat()},extra);
// Door de knieën: zak = hoeveel de heup zakt, terug = hoeveel ze naar achteren gaat, romp = stand van de romp.
export const zak=(diepte,terug,romp,extra={})=>samen({heup:[-terug,HEUP-diepte],romp,been:plat()},extra);
export const kwart=(extra={})=>zak(13,5,84,extra);
export const half=(extra={})=>zak(29,12,68,extra);
export const diep=(extra={})=>zak(46,17,56,extra);              // squat met de stang op de rug
export const diepRechtop=(extra={})=>zak(48,13,77,extra);       // squat met de romp rechtop (front squat, overhead squat)
export const opTenen=(extra={})=>samen({heup:[2,HEUP+7],romp:92,been:tenen(0,-36)},extra);
export const uitval=(extra={})=>samen({heup:[-4,52],romp:88},spreid(32,-46,-62),extra);
export const split=(extra={})=>samen({heup:[-3,73],romp:90},spreid(30,-44,-52),extra);
// Voorover vanuit de heup met bijna gestrekte benen.
export const buk=(romp,terug=12,zakken=6,extra={})=>samen({heup:[-terug,HEUP-zakken],romp,been:plat(),nek:Math.min(30,(90-romp)*0.45)},extra);

// --- de stang bij tillen van de grond -------------------------------------------------------------------------------
const STANG_X=9,SCHIJF=20;
export const TIL={
 vloer:extra=>samen({heup:[-25,50],romp:30,nek:28,been:plat(),arm:{p:[STANG_X,SCHIJF]}},extra),
 vloerBreed:extra=>samen({heup:[-27,46],romp:25,nek:30,been:plat(),arm:{p:[STANG_X,SCHIJF]}},extra),
 onderKnie:extra=>samen({heup:[-21,68],romp:31,nek:26,been:plat(),arm:{p:[10,40]}},extra),
 blok:extra=>samen({heup:[-19,72],romp:38,nek:24,been:plat(),arm:{p:[10,50]}},extra),
 bovenKnie:extra=>samen({heup:[-13,81],romp:50,nek:16,been:plat(),arm:{p:[9,60]}},extra),
 dij:extra=>samen(staan(),{arm:{p:[6,80]}},extra),
 // De trek: gestrekt op de tenen, schouders opgetrokken, ellebogen hoog en naar buiten.
 trek:extra=>samen(opTenen(),{arm:{r:[24,-96],len:[0.45,1]}},extra),
 trekHoog:extra=>samen(opTenen(),{arm:{r:[40,-100],len:[0.5,0.8]}},extra),
 schouderophaal:extra=>samen(opTenen(),{arm:{p:[8,92]}},extra),
};
// De stang op de schouders voor het lichaam (rack), boven het hoofd, of achter de nek.
export const RACK={arm:{r:[-14,150]}};
export const RACK_LAAG={arm:{r:[-62,118]}};                    // ellebogen omlaag, klaar om uit te drukken
export const BOVEN={arm:{r:[87,92]}};
export const BOVEN_BREED={arm:{r:[87,92],len:[0.84,0.84]}};    // brede greep: de armen staan schuin, de stang hangt lager
export const achterNek=g=>g.opRomp(49,-13.5);
export const NEK={p:achterNek,b:1};

// --- materiaal dat aan de handen hangt ------------------------------------------------------------------------------
export const halter=(r=SCHIJF)=>g=>schijf(g.GV,r);
export const alles=(...makers)=>(g,i,pose)=>makers.flatMap(m=>typeof m==='function'?m(g,i,pose):m);
// Per pose iets anders: per(maker voor pose 1, maker voor pose 2).
export const per=(...makers)=>(g,i,pose)=>{const m=makers[i];return m?(typeof m==='function'?m(g,i,pose):m):[];};

// --- van voren ------------------------------------------------------------------------------------------------------
export const voorStaan=(extra={})=>samen({heup:[0,HEUP]},extra);
// Voeten uit elkaar: b = hoe ver elke voet van het midden staat.
export const voorBreed=(b=24,extra={})=>samen({heup:[0,HEUP-(b>30?6:2)],been:{p:[b,ENKEL]}},extra);
// Door de knieën, van voren gezien: de dijen wijzen naar de kijker en lijken korter.
export const voorHurk=(zakken,b=26,extra={})=>samen({heup:[0,HEUP-zakken],been:{p:[b,ENKEL],len:[Math.max(0.35,1-zakken/62),1]}},extra);

// --- stappen, springen ----------------------------------------------------------------------------------------------
// Een stap: fase 0 = het voorste been (dichtst bij de kijker) staat voor, fase 1 = het andere.
export const loop=(fase=0,extra={})=>samen({heup:[0,HEUP-2.5],romp:86},fase?{beenA:plat(22),beenV:tenen(-22,-42)}:{beenV:plat(22),beenA:tenen(-22,-42)},extra);
// Een houding hoger zetten (op een kist, in de lucht): de heup en elk doel gaan mee omhoog.
export function hoger(pose,h,dx=0){
 const uit={...pose,heup:[pose.heup[0]+dx,pose.heup[1]+h]};
 for(const k of ['arm','armV','armA','been','beenV','beenA','armL','armR','beenL','beenR']){
  const spec=uit[k];if(!spec||Array.isArray(spec))continue;
  const nieuw={...spec};for(const d of ['p','w'])if(Array.isArray(nieuw[d]))nieuw[d]=[nieuw[d][0]+dx,nieuw[d][1]+h];
  uit[k]=nieuw;
 }
 return uit;
}
export const ARMEN_TERUG={r:[-125,-105]},ARMEN_VOOR={r:[-20,10]},ARMEN_OP={r:[82,86]};
// In de lucht: gestrekt, met opgetrokken knieën, of met de hielen tegen de billen.
export const sprong=(h=24,extra={})=>samen({heup:[0,HEUP+h],romp:90,been:{r:[-87,-93],v:-55},arm:ARMEN_OP},extra);
export const sprongKnie=(h=22,extra={})=>samen({heup:[0,HEUP+h-12],romp:84,been:{r:[-22,-112],v:-30},arm:{r:[-50,-20]}},extra);
export const sprongHiel=(h=20,extra={})=>samen({heup:[0,HEUP+h],romp:88,been:{r:[-100,152],v:-160},arm:{r:[-100,-60]}},extra);
export const aanzet=(extra={})=>half(samen({arm:ARMEN_TERUG},extra));
export const landing=(extra={})=>half(samen({arm:ARMEN_VOOR},extra));
