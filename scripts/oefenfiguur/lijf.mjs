// Het lichaam van de eigen oefenfiguren: een skelet met gewrichten en de vormen eromheen.
//
// Twee aanzichten. Van opzij ('zij') kijkt het figuur naar rechts: de romp draait van rechtop (90) voorover tot
// op de buik (0, hoofd rechts) of achterover tot op de rug (180, hoofd links). Van voren ('voor') staat het
// figuur naar de kijker toe; links en rechts zijn links en rechts op het beeld, en de hoeken van een ledemaat
// aan de linkerkant zijn gespiegeld, zodat een symmetrische houding voor beide kanten dezelfde getallen heeft.
//
// Een ledemaat krijgt ofwel twee richtingen (r: [bovenste bot, onderste bot], in graden), ofwel een doel
// (p: [x, y]) waar de greep of de enkel moet komen; dan wordt het gewricht ertussen uitgerekend.
import {stap,hoek,tussen,naast,lokaal,cirkel,ovaal,capsule,glad,tweeBotten,rad} from './meetkunde.mjs';

export const MAAT=Object.freeze({
 schouder:49.5,nek:56,           // langs de rug, vanaf de heup
 bovenarm:29.5,onderarm:25,greep:4.4,
 dij:43,scheen:41.5,enkel:8,voet:15.2,
 heupBreed:8.6,schouderBreed:18,   // van het midden tot het gewricht, van voren gezien
});
export const DIEPTE=Object.freeze({achter:0,armA:10,beenA:20,romp:30,beenV:40,armV:50,voor:60});

// De rug als kromme: tot BUIG_VAN volgt ze de richting van het bekken, vanaf BUIG_TOT die van de borstkas.
const BUIG_VAN=10,BUIG_TOT=34;
function ruggengraat(heup,romp,krom){
 const hoekOp=u=>u<=BUIG_VAN?romp:u>=BUIG_TOT?romp-krom:romp-krom*(u-BUIG_VAN)/(BUIG_TOT-BUIG_VAN);
 const tabel=[[0,heup]];
 for(let u=1;u<=64;u++){const [,vorig]=tabel[u-1];tabel.push([u,stap(vorig,hoekOp(u-0.5),1)]);}
 return u=>{
  if(u<=0)return {p:stap(heup,romp,u),h:romp};
  const i=Math.min(63,Math.floor(u)),t=u-i;
  return {p:tussen(tabel[i][1],tabel[i+1][1],t),h:hoekOp(u)};
 };
}

const armVan=(spec,standaard)=>spec===undefined?standaard:Array.isArray(spec)?{r:spec}:spec;

// --- van opzij -------------------------------------------------------------------------------------------------
// De omtrek van de romp: [naar voren, langs de rug]. Voor = de kant van borst en buik.
const ROMP_ZIJ=[[9.6,-6],[10.8,4],[10.2,13],[9.8,22],[11.8,31],[13.6,39.5],[12.2,46.5],[7.6,52.2],[3.4,55.6],[-3.8,56.2],[-9,51.5],[-11.8,43.5],[-10.9,33.5],[-9,23.5],[-10.2,12.5],[-12.8,3.5],[-13.4,-4.5],[-9.6,-10.8],[-1,-12.6],[6.8,-10.6]];

function losArm(S,spec,keer=1){
 const hand=spec.hand||'vuist',l1=MAAT.bovenarm*(spec.len?.[0]??1),l2=MAAT.onderarm*(spec.len?.[1]??1);
 // p = waar de greep (het midden van de vuist) komt; w = waar de pols komt, voor een hand die plat op iets steunt.
 if(spec.w){
  const {gewricht:E,eind:W}=tweeBotten(S,spec.w,l1,l2,(spec.b??-1)*keer),h=spec.h??hoek(E,W);
  return {E,W,G:stap(W,h,MAAT.greep),h,hand};
 }
 if(spec.p){
  const {gewricht:E,eind:G}=tweeBotten(S,spec.p,l1,l2+MAAT.greep,(spec.b??-1)*keer);
  const onder=hoek(E,G),W=stap(E,onder,l2),h=spec.h??onder;
  return {E,W,G:spec.h===undefined?G:stap(W,h,MAAT.greep),h,hand};
 }
 const [a,b]=spec.r,E=stap(S,a,l1),W=stap(E,b,l2),h=spec.h??b;
 return {E,W,G:stap(W,h,MAAT.greep),h,hand};
}
function losBeen(H,spec,keer=1){
 const v=spec.v??0;
 if(spec.p){
  const {gewricht:K,eind:A}=tweeBotten(H,spec.p,MAAT.dij*(spec.len?.[0]??1),MAAT.scheen*(spec.len?.[1]??1),(spec.b??1)*keer);
  return {K,A,v};
 }
 const [a,b]=spec.r,K=stap(H,a,MAAT.dij*(spec.len?.[0]??1)),A=stap(K,b,MAAT.scheen*(spec.len?.[1]??1));
 return {K,A,v};
}

export function losOpZij(pose){
 const reken=heup=>{
  const romp=pose.romp??90,krom=pose.krom??0,rug=ruggengraat(heup,romp,krom);
  const S=rug(MAAT.schouder).p,nek=rug(MAAT.nek),hoofdHoek=nek.h+(pose.nek??0);
  const C=stap(stap(nek.p,hoofdHoek,12),hoofdHoek-90,1.6);
  // Een punt op de romp: u langs de rug vanaf de heup, f naar voren (negatief = op de rug).
  const opRomp=(u,f=0)=>{const {p,h}=rug(u);return stap(p,h-90,f);};
  // Een doel mag ook een functie van de romp zijn (de stang achter de nek, de hand op de heup).
  const basis={H:heup,S,N:nek.p,C,opRomp,rug};
  const klaar=spec=>{const uit={...spec};for(const k of ['p','w'])if(typeof uit[k]==='function')uit[k]=uit[k](basis);return uit;};
  const hangend={r:[-93,-86]};
  const armV=losArm(S,klaar(armVan(pose.armV??pose.arm,hangend))),armA=losArm(S,klaar(armVan(pose.armA??pose.arm,hangend)));
  const staand={p:[heup[0],MAAT.enkel]};
  const beenV=losBeen(heup,klaar(armVan(pose.beenV??pose.been,staand))),beenA=losBeen(heup,klaar(armVan(pose.beenA??pose.been,staand)));
  return {aanzicht:'zij',H:heup,S,N:nek.p,C,hoofdHoek,romp,krom,rug,opRomp,
   EV:armV.E,WV:armV.W,GV:armV.G,hV:armV.h,handV:armV.hand,EA:armA.E,WA:armA.W,GA:armA.G,hA:armA.h,handA:armA.hand,
   KV:beenV.K,AV:beenV.A,vV:beenV.v,KA:beenA.K,AA:beenA.A,vA:beenA.v};
 };
 let heup=pose.heup||[0,MAAT.enkel+MAAT.scheen+MAAT.dij];
 let g=reken(heup);
 if(pose.anker){
  // Het genoemde gewricht moet op de opgegeven plaats komen: het hele figuur schuift mee.
  const [naam,op]=pose.anker,nu=g[naam];
  if(!nu)throw new Error(`onbekend anker: ${naam}`);
  heup=[heup[0]+op[0]-nu[0],heup[1]+op[1]-nu[1]];g=reken(heup);
 }
 return g;
}

function handVorm(W,h,soort){
 if(soort==='open')return [capsule(W,stap(W,h,10.4),3,2.1)];
 if(soort==='geen')return [];
 return [ovaal(stap(W,h,MAAT.greep-0.2),4.7,4,h)];
}
function armVormen(S,E,W,h,hand){
 // De onderarm is bij de elleboog wat dikker en loopt vloeiend uit naar de pols.
 return [capsule(S,E,6,4.7),capsule(E,W,4.8,3.4),capsule(naast(E,W,0.1,0),naast(E,W,0.55,0),5.1,4.1),...handVorm(W,h,hand)];
}
function voetVormen(A,v,keer=1){
 return [cirkel(A,3.7),cirkel(lokaal(A,v,-2.6,-4.4*keer),3.5),capsule(lokaal(A,v,0,-4.6*keer),lokaal(A,v,MAAT.voet,-5.6*keer),3.4,2.4)];
}
function beenVormen(H,K,A,v,keer=1){
 // De kuit: een zachte bolling achteraan, die uitloopt naar de enkel.
 return [capsule(H,K,10,6.7),cirkel(naast(H,K,0.4,1.3*keer),8.9),cirkel(K,6.6),capsule(K,A,6.3,3.7),capsule(naast(K,A,0.16,-1.2*keer),naast(K,A,0.56,-0.9*keer),6.6,5),...voetVormen(A,v,keer)];
}
const dwars=(a,b,t,half)=>[naast(a,b,t,half),naast(a,b,t,-half)];

// De onderdelen van het lichaam van opzij, klaar voor het tafereel.
export function lijfZij(g,{broek=true}={}){
 const romp=glad(ROMP_ZIJ.map(([f,u])=>g.opRomp(u,f)),5);
 const hals=capsule(g.opRomp(52.5,0.4),stap(g.C,g.hoofdHoek,-6),5,4.7);
 const hoofd=ovaal(g.C,8.7,10.9,g.hoofdHoek-90);
 const band=broek?[[g.opRomp(16.5,9.6),g.opRomp(17.5,-8.9)]]:[];
 const zoom=(H,K)=>broek?[dwars(H,K,0.37,9.5)]:[];
 const wortel=(c,straal)=>({vormen:[cirkel(c,straal)],alleenIn:[romp]});
 return [
  {soort:'vlak',diepte:DIEPTE.armA,vormen:armVormen(g.S,g.EA,g.WA,g.hA,g.handA)},
  {soort:'vlak',diepte:DIEPTE.beenA,vormen:beenVormen(g.H,g.KA,g.AA,g.vA),binnen:zoom(g.H,g.KA)},
  {soort:'vlak',diepte:DIEPTE.romp,vormen:[romp,hals,hoofd],binnen:band},
  {soort:'vlak',diepte:DIEPTE.beenV,vormen:beenVormen(g.H,g.KV,g.AV,g.vV),binnen:zoom(g.H,g.KV),zonderRand:wortel(g.H,15.2)},
  {soort:'vlak',diepte:DIEPTE.armV,vormen:[cirkel(g.S,6.8),...armVormen(g.S,g.EV,g.WV,g.hV,g.handV)],zonderRand:wortel(g.S,12)},
 ];
}

// --- van voren -------------------------------------------------------------------------------------------------
// De omtrek van de romp, rechterhelft: [opzij, langs de rug]. De linkerhelft is het spiegelbeeld.
const ROMP_VOOR=[[5,-10.5],[13.5,-8.6],[17.6,-3],[17.8,4],[15.8,12],[14.2,20],[15.6,30],[18.2,39],[21.6,43.5],[23.6,47.5],[21.6,52],[15.5,55],[7,57]];
const spiegel=h=>180-h;

export function losOpVoor(pose){
 const reken=heup=>{
  const romp=pose.romp??90,krom=pose.krom??0,rug=ruggengraat(heup,romp,krom);
  // Een punt op de romp: u langs de rug, z opzij (positief = rechts op het beeld).
  const opRomp=(u,z=0)=>{const {p,h}=rug(u);return stap(p,h-90,z);};
  const nek=rug(MAAT.nek),hoofdHoek=nek.h+(pose.nek??0),C=stap(nek.p,hoofdHoek,12.4);
  const SR=opRomp(MAAT.schouder-2.5,MAAT.schouderBreed),SL=opRomp(MAAT.schouder-2.5,-MAAT.schouderBreed);
  const HR=opRomp(0,MAAT.heupBreed),HL=opRomp(0,-MAAT.heupBreed);
  const kant=(spec,links)=>{
   if(!links)return spec;
   // Aan de linkerkant zijn de richtingen gespiegeld; een doel blijft een plaats op het beeld.
   return (spec.p||spec.w)?{...spec,b:-(spec.b??0),h:spec.h===undefined?undefined:spiegel(spec.h),v:spec.v===undefined?undefined:spiegel(spec.v)}
    :{...spec,r:spec.r.map(spiegel),h:spec.h===undefined?undefined:spiegel(spec.h),v:spec.v===undefined?undefined:spiegel(spec.v)};
  };
  const hangend={r:[-84,-88]};
  // Zonder opgave buigt een arm naar buiten en een knie ook.
  const metBuig=(spec,standaard)=>(spec.p||spec.w)&&spec.b===undefined?{...spec,b:standaard}:spec;
  // Een houding voor beide kanten samen (arm, been) geeft haar doel voor de rechterkant; links is het spiegelbeeld.
  const basis={H:heup,HR,HL,SR,SL,N:nek.p,C,opRomp,rug};
  const klaar=spec=>{if(!spec)return spec;const uit={...armVan(spec)};for(const k of ['p','w'])if(typeof uit[k]==='function')uit[k]=uit[k](basis);return uit;};
  const samen=spec=>{const s=klaar(spec);if(!s)return s;const om=p=>p&&[2*heup[0]-p[0],p[1]];return {...s,p:om(s.p),w:om(s.w)};};
  const armR=losArm(SR,kant(metBuig(klaar(pose.armR??pose.arm)??hangend,-1),false)),armL=losArm(SL,kant(metBuig(klaar(pose.armL)??samen(pose.arm)??hangend,-1),true));
  const staandR={p:[HR[0]+2.5,MAAT.enkel]},staandL={p:[HL[0]-2.5,MAAT.enkel]};
  const beenR=losBeen(HR,kant(metBuig(klaar(pose.beenR??pose.been)??staandR,1),false)),beenL=losBeen(HL,kant(metBuig(klaar(pose.beenL)??samen(pose.been)??staandL,1),true));
  return {aanzicht:'voor',H:heup,HR,HL,SR,SL,N:nek.p,C,hoofdHoek,romp,krom,rug,opRomp,
   ER:armR.E,WR:armR.W,GR:armR.G,hR:armR.h,handR:armR.hand,EL:armL.E,WL:armL.W,GL:armL.G,hL:armL.h,handL:armL.hand,
   KR:beenR.K,AR:beenR.A,vR:beenR.v??-90,KL:beenL.K,AL:beenL.A,vL:beenL.v??-90,
   voetR:(pose.beenR??pose.been)?.voet,voetL:(pose.beenL??pose.been)?.voet};
 };
 let heup=pose.heup||[0,MAAT.enkel+MAAT.scheen+MAAT.dij];
 let g=reken(heup);
 if(pose.anker){
  const [naam,op]=pose.anker,nu=g[naam];
  if(!nu)throw new Error(`onbekend anker: ${naam}`);
  heup=[heup[0]+op[0]-nu[0],heup[1]+op[1]-nu[1]];g=reken(heup);
 }
 return g;
}

// Een voet van voren: de tenen wijzen naar de kijker en wat naar buiten.
function voetVoor(A,naarBuiten){
 return [cirkel(A,3.6),ovaal([A[0]+naarBuiten*2.2,A[1]-4.3],5.6,3.7,0)];
}
function beenVoor(H,K,A,naarBuiten,voet){
 // De dij begint een eind in de romp: zo loopt haar lijn over in de heup.
 const vormen=[capsule(stap(H,hoek(K,H),7),K,9.3,6.3),cirkel(K,6.2),capsule(K,A,5.9,3.6),capsule(naast(K,A,0.16,-0.9*naarBuiten),naast(K,A,0.56,-0.6*naarBuiten),6.1,4.8)];
 // voet: 'zij' = de voet wijst opzij (een zijwaartse stap), 'tenen' = op de tenen, anders plat naar de kijker.
 if(voet==='zij')vormen.push(cirkel(A,3.6),capsule([A[0],A[1]-4.5],[A[0]+naarBuiten*13,A[1]-5.4],3.4,2.5));
 else if(voet==='hang')vormen.push(capsule(A,[A[0]+naarBuiten*1.5,A[1]-9],3.6,2.6));
 else if(voet==='punt')vormen.push(capsule(A,stap(A,hoek(K,A),9),3.6,2.6));
 else vormen.push(...voetVoor(A,naarBuiten));
 return vormen;
}

export function lijfVoor(g,{broek=true}={}){
 const helft=ROMP_VOOR.map(([z,u])=>g.opRomp(u,z)),ander=[...ROMP_VOOR].reverse().map(([z,u])=>g.opRomp(u,-z));
 const romp=glad([...helft,...ander],5);
 const hals=capsule(g.opRomp(53,0),stap(g.C,g.hoofdHoek,-6),5.4,5);
 const hoofd=ovaal(g.C,8.1,10.8,g.hoofdHoek-90);
 const band=broek?[[g.opRomp(16.5,-14.6),g.opRomp(16.5,14.6)]]:[];
 const zoom=(H,K)=>broek?[dwars(H,K,0.36,8.5)]:[];
 const wortel=(c,straal)=>({vormen:[cirkel(c,straal)],alleenIn:[romp]}),inRomp={vormen:[romp]};
 return [
  {soort:'vlak',diepte:DIEPTE.romp,vormen:[romp,hals,hoofd],binnen:band},
  {soort:'vlak',diepte:DIEPTE.beenV,vormen:beenVoor(g.HL,g.KL,g.AL,-1,g.voetL),binnen:zoom(g.HL,g.KL),zonderRand:inRomp},
  {soort:'vlak',diepte:DIEPTE.beenV+0.4,vormen:beenVoor(g.HR,g.KR,g.AR,1,g.voetR),binnen:zoom(g.HR,g.KR),zonderRand:inRomp},
  {soort:'vlak',diepte:DIEPTE.armV,vormen:armVormen(g.SL,g.EL,g.WL,g.hL,g.handL),zonderRand:wortel(g.SL,11.6)},
  {soort:'vlak',diepte:DIEPTE.armV+0.4,vormen:armVormen(g.SR,g.ER,g.WR,g.hR,g.handR),zonderRand:wortel(g.SR,11.6)},
 ];
}

export const los=(aanzicht,pose)=>aanzicht==='voor'?losOpVoor(pose):losOpZij(pose);
export const lijf=(g,opties)=>g.aanzicht==='voor'?lijfVoor(g,opties):lijfZij(g,opties);
export {rad};
