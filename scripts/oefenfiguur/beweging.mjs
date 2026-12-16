// De beweging van een eigen oefenfiguur: de tussenhoudingen tussen de begin- en de eindhouding.
//
// Een figuur (scripts/oefenfiguur/oefeningen/, basis.mjs, animaties.mjs) heeft twee houdingen. Hier wordt elke
// houding eerst uitgerekend tot een skelet (lijf.mjs: los) en dan teruggeschreven als een houding in vaste vorm:
// de heup, de stand van de romp, en per ledemaat ofwel een doel (de greep of de enkel blijft op een plaats, zoals een
// voet op de grond of een hand aan de stang) ofwel de richting van elk bot. Tussen twee zulke houdingen wordt
// rechtlijnig gemengd: een doel schuift, een bot draait langs de kortste weg. Zo blijft elk bot even lang en blijft
// een voet die in beide houdingen op dezelfde plaats staat, ook onderweg staan.
import {los,lijf,MAAT} from './lijf.mjs';
import {stap,hoek} from './meetkunde.mjs';

const spiegel=h=>180-h;
const lerp=(a,b,t)=>a+(b-a)*t;
// Een hoek mengen langs de kortste weg.
export function mengHoek(a,b,t){let d=((b-a)%360+540)%360-180;return a+d*t;}
const mengPunt=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t)];

// Welke ledematen een aanzicht heeft, met hun wortel in het skelet en de letters van hun gewrichten.
const LEDEMATEN={
 zij:[
  {naam:'armV',soort:'arm',wortel:'S',E:'EV',W:'WV',G:'GV',h:'hV',hand:'handV',spec:p=>p.armV??p.arm},
  {naam:'armA',soort:'arm',wortel:'S',E:'EA',W:'WA',G:'GA',h:'hA',hand:'handA',spec:p=>p.armA??p.arm},
  {naam:'beenV',soort:'been',wortel:'H',K:'KV',A:'AV',v:'vV',spec:p=>p.beenV??p.been},
  {naam:'beenA',soort:'been',wortel:'H',K:'KA',A:'AA',v:'vA',spec:p=>p.beenA??p.been},
 ],
 voor:[
  {naam:'armR',soort:'arm',wortel:'SR',E:'ER',W:'WR',G:'GR',h:'hR',hand:'handR',spec:p=>p.armR??p.arm},
  {naam:'armL',soort:'arm',links:true,wortel:'SL',E:'EL',W:'WL',G:'GL',h:'hL',hand:'handL',spec:p=>p.armL??p.arm},
  {naam:'beenR',soort:'been',wortel:'HR',K:'KR',A:'AR',v:'vR',voet:'voetR',spec:p=>p.beenR??p.been},
  {naam:'beenL',soort:'been',links:true,wortel:'HL',K:'KL',A:'AL',v:'vL',voet:'voetL',spec:p=>p.beenL??p.been},
 ],
};

const vorm=spec=>spec===undefined?undefined:Array.isArray(spec)?{r:spec}:spec;
// Hoe de ledemaat in de houding beschreven was: met een doel voor de greep ('p'), voor de pols ('w'), of met richtingen.
function wijze(ledemaat,spec){
 const s=vorm(spec);
 if(!s)return ledemaat.soort==='been'?'p':'r';
 return s.w?'w':s.p?'p':'r';
}

// Eén houding in vaste vorm, uit het uitgerekende skelet. Een hoek aan de linkerkant (van voren) staat gespiegeld,
// zoals lijf.mjs ze verwacht.
export function vasteHouding(aanzicht,pose){
 const g=los(aanzicht,pose),uit={heup:[...g.H],romp:g.romp,krom:g.krom,nek:pose.nek??0,leden:{}};
 for(const l of LEDEMATEN[aanzicht]){
  const spec=vorm(l.spec(pose)),hoekVan=h=>l.links?spiegel(h):h;
  const lid={wijze:wijze(l,spec),len:spec?.len,standaardBuig:spec?.b??(l.soort==='arm'?-1:1)};
  // Een doel dat van de romp afhangt (de stang achter de nek), blijft onderweg aan de romp hangen.
  const doel=spec?.[lid.wijze];if(typeof doel==='function')lid.doelFn=doel;
  if(l.soort==='arm'){
   const E=g[l.E],W=g[l.W];
   lid.r=[hoekVan(hoek(g[l.wortel],E)),hoekVan(hoek(E,W))];
   lid.h=hoekVan(g[l.h]);lid.hand=g[l.hand];
   // Het doel zoals tweeBotten het zocht: de pols, of de pols plus de greep in de richting van de onderarm.
   lid.doel=lid.wijze==='w'?[...W]:stap(W,hoek(E,W),MAAT.greep);
  }else{
   const K=g[l.K],A=g[l.A];
   lid.r=[hoekVan(hoek(g[l.wortel],K)),hoekVan(hoek(K,A))];
   lid.v=hoekVan(g[l.v]);lid.doel=[...A];
   if(l.voet)lid.voet=g[l.voet];
  }
  uit.leden[l.naam]=lid;
 }
 return uit;
}

// De houding voor lijf.mjs op moment t (0 = begin, 1 = eind) tussen twee vaste houdingen.
export function tussenHouding(aanzicht,a,b,t){
 const dichtst=t<0.5?a:b;
 const pose={heup:mengPunt(a.heup,b.heup,t),romp:lerp(a.romp,b.romp,t),krom:lerp(a.krom,b.krom,t),nek:lerp(a.nek,b.nek,t)};
 for(const l of LEDEMATEN[aanzicht]){
  const x=a.leden[l.naam],y=b.leden[l.naam],d=dichtst.leden[l.naam];
  // Een ingekorte ledemaat (naar de kijker toe) wordt geleidelijk langer of korter.
  const lx=x.len||[1,1],ly=y.len||[1,1];
  const spec=x.len||y.len?{len:[lerp(lx[0],ly[0],t),lerp(lx[1],ly[1],t)]}:{};
  // Een doel schuift alleen als het in beide houdingen een doel van dezelfde soort was en het gewricht dezelfde kant op buigt.
  const metDoel=x.wijze!=='r'&&x.wijze===y.wijze&&x.standaardBuig===y.standaardBuig;
  if(metDoel){spec[x.wijze]=x.doelFn&&x.doelFn===y.doelFn?x.doelFn:mengPunt(x.doel,y.doel,t);spec.b=x.standaardBuig;}
  else spec.r=[mengHoek(x.r[0],y.r[0],t),mengHoek(x.r[1],y.r[1],t)];
  if(l.soort==='arm'){spec.h=mengHoek(x.h,y.h,t);spec.hand=d.hand;}
  else{spec.v=mengHoek(x.v,y.v,t);if(d.voet)spec.voet=d.voet;}
  pose[l.naam]=spec;
 }
 return pose;
}

// Zacht beginnen en zacht stoppen: de beelden liggen dichter bij elkaar aan de uiteinden van de beweging.
export const zacht=s=>(1-Math.cos(Math.PI*s))/2;

// De taferelen van de beweging: `beelden` houdingen van begin tot eind (begin en eind inbegrepen).
export function bewegingsTaferelen(figuur,beelden=8){
 const aanzicht=figuur.aanzicht||'zij';
 const [a,b]=figuur.poses.map(p=>vasteHouding(aanzicht,p));
 const uit=[];
 for(let k=0;k<beelden;k++){
  const s=k/(beelden-1),t=zacht(s);
  const pose=k===0?figuur.poses[0]:k===beelden-1?figuur.poses[1]:tussenHouding(aanzicht,a,b,t);
  const g=los(aanzicht,pose),i=t<0.5?0:1;
  uit.push([...lijf(g,figuur.lijf),...(figuur.spullen?figuur.spullen(g,i,figuur.poses[i],t):[])]);
 }
 return uit;
}
