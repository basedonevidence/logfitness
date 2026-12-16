// Het MDK'tje: het gele, dikke cartoon-aapje dat bij "Jouw MDK'tje" hoort (schets Maxime, 17/11/2026).
// Eén kleine SVG, geen bibliotheek en geen afbeelding. Volledig geel: een druppelvormig dik lijf zonder oren,
// twee donkere streepjes als ogen, armen en benen die van dik naar smal lopen (gevulde vormen).
// Sinds 18/11/2026 is het een figuur in lagen: lijf, ogen, twee armen (elk met een houding, een beweging en iets
// in de hand), benen en losse dingen erboven. Een stand is een combinatie van die lagen (mdktje-standen.js); de
// beweging zelf staat in mdktje.css en valt weg bij "minder beweging". Het figuurtje is versiering:
// schermlezers slaan het over.
//  mdktjeHtml    een stilstaande stand als HTML, voor de kleine figuurtjes bij een antwoord
//  mdktjeSpeler  een figuur dat van stand wisselt: overgang, animatie, overgang terug naar zijn basis, en in
//                rust af en toe een tussendoortje
// Sinds 25/11/2026: een scenario heeft meer dan één uitwerking en hij wisselt ze af; en op een feestdag draagt hij
// de hele dag iets (een kerstmuts, een mijter, een zonnebril) of staat er iets naast hem (een kaarsje, een vlag).
// Alleen die feestdingen hebben kleur; het aapje zelf blijft volledig geel.
// Sinds 26/11/2026: bij elke stand een tweede (zie mdktje-standen.js). Daarvoor kwamen er armhoudingen bij (hand
// aan de wang, schuin open, klappen boven het hoofd, een O en een hart boven het hoofd), dingen voor in de hand
// (banaan, bidon, beker, klembord ...), dingen op het lijf (handdoek, zweetband, koptelefoon, medaille, deken) en
// dingen ernaast of erboven (zon, maan, denkwolk, tekstballon, podium ...). De rust heeft twee uitwerkingen: een
// figuur kiest er één en houdt die vast zolang het in de pagina staat.
import {STANDEN,TUSSENDOOR,TUSSEN_WACHT,OVERGANG_MS,isStand,isBasis,variantenVan} from './mdktje-standen.js';
import {feestdagOp,lokaleDag} from './mdktje-feestdagen.js';
export {kleinStand} from './mdktje-standen.js';
const r=n=>String(Math.round(n*10)/10);
export function taps([p0,p1,p2,p3],w0,w1,{n=22,macht=1,kap=7}={}){
 const B=t=>{const u=1-t;return [u*u*u*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t*t*t*p3[0],u*u*u*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t*t*t*p3[1]];};
 const D=t=>{const u=1-t;return [3*u*u*(p1[0]-p0[0])+6*u*t*(p2[0]-p1[0])+3*t*t*(p3[0]-p2[0]),3*u*u*(p1[1]-p0[1])+6*u*t*(p2[1]-p1[1])+3*t*t*(p3[1]-p2[1])];};
 const L=[],R=[];
 for(let i=0;i<=n;i++){const t=i/n,[x,y]=B(t),[dx,dy]=D(t),l=Math.hypot(dx,dy)||1,h=(w0+(w1-w0)*Math.pow(t,macht))/2,nx=-dy/l,ny=dx/l;L.push([x+nx*h,y+ny*h]);R.push([x-nx*h,y-ny*h]);}
 const [ex,ey]=B(1),[dx,dy]=D(1),a0=Math.atan2(L[n][1]-ey,L[n][0]-ex),K=[];
 for(let i=1;i<kap;i++){const a=a0-Math.PI*i/kap;K.push([ex+Math.cos(a)*w1/2,ey+Math.sin(a)*w1/2]);}
 const mid=K[Math.floor(K.length/2)],voor=(mid[0]-ex)*dx+(mid[1]-ey)*dy;
 const kapP=voor>0?K:K.map((_,i)=>{const a=a0+Math.PI*(i+1)/kap;return [ex+Math.cos(a)*w1/2,ey+Math.sin(a)*w1/2];});
 const pts=[...L,...kapP,...R.reverse()];
 return 'M'+pts.map(([x,y])=>`${r(x)} ${r(y)}`).join('L')+'Z';
}

const LIJF='M33 5.5C42.5 5.5 48 12 48.5 21C48.8 27.5 53.5 32 53.5 40.5C53.5 49.5 45.5 54.5 33 54.5C20.5 54.5 12.5 49.5 12.5 40.5C12.5 32 17.2 27.5 17.5 21C18 12 23.5 5.5 33 5.5Z';
const BENEN=[taps([[27,45],[27,51],[26.5,55],[26,58.5]],11.5,8,{n:6,kap:6}),taps([[39,45],[39,51],[39.5,55],[40,58.5]],11.5,8,{n:6,kap:6})];

// Armhoudingen, getekend voor de linkerarm (links in beeld); rechts is het spiegelbeeld.
export const HOUDINGEN={
 neer:{p:[[20,34],[8,35.5],[4.5,44],[7.5,55]],w:[14,6]},
 op:{p:[[22,36.5],[9,41],[2.5,33],[5,17]],w:[14.5,6.5]},
 hoog:{p:[[22,35],[11,37],[6.5,24],[10.5,3]],w:[14.5,6.5]},
 zij:{p:[[21,35.5],[13,38],[6,37.5],[-1,34.5]],w:[14,7]},
 flex:{p:[[21,35],[4,40],[-2.5,24],[9.5,21]],w:[15,7.5]},
 tas:{p:[[20,35],[9,36.5],[4,40],[3,46]],w:[14,7]},
 breed:{p:[[20,34.5],[10,38],[3,42],[-4,38]],w:[14,6]},
 // Sinds 26/11/2026: de hand aan de wang, schuin naar buiten, recht omhoog om te klappen, en twee bogen boven het hoofd.
 wang:{p:[[21,35.5],[4,41],[-3,25],[12.5,21.5]],w:[14.5,7]},
 schuin:{p:[[20,35],[11,39],[5,43],[-1,49]],w:[14,6.5]},
 klap:{p:[[22,35],[12,30],[12,10],[24,-6]],w:[14.5,6.5]},
 boven:{p:[[22,35],[-4,30],[4,-12],[30,-9]],w:[14,6]},
 lus:{p:[[22,35],[1,30],[11,-9],[32,3.5]],w:[14,6]},
};
function armDeel(kant,houding){
 const H=HOUDINGEN[houding],pts=kant==='L'?H.p:H.p.map(([x,y])=>[66-x,y]),[sx,sy]=pts[0],rel=pts.map(([x,y])=>[x-sx,y-sy]);
 return {sx,sy,d:taps(rel,H.w[0],H.w[1],{n:16,kap:6,macht:.8}),hx:rel[3][0],hy:rel[3][1]};
}
// Wat hij in de hand kan houden. x,y = de hand; s = 1 voor links, -1 voor rechts (de buitenkant ligt aan die kant).
const pt=(x,y,s)=>(dx,dy)=>`${r(x+dx*s)} ${r(y+dy)}`;
const HAND={
 mok:(x,y,s)=>`<path class="mdktje-lijn" d="M${r(x-5*s)} ${r(y-8.6)}c${r(-3.6*s)} 0 ${r(-3.6*s)} 5.4 0 5.4"/><rect class="mdktje-wit" x="${r(Math.min(x-5*s,x+4*s))}" y="${r(y-10.5)}" width="9" height="9.5" rx="1.8"/><ellipse class="mdktje-koffie" cx="${r(x-.5*s)}" cy="${r(y-9.4)}" rx="3.4" ry=".95"/><path class="mdktje-lijn mdktje-stoom" d="M${r(x-2.4*s)} ${r(y-12.6)}q-1.6 -2 0 -4t0 -4"/><path class="mdktje-lijn mdktje-stoom mdktje-stoom2" d="M${r(x+1.4*s)} ${r(y-12.6)}q-1.6 -2 0 -4t0 -4"/>`,
 briefje:(x,y)=>`<rect class="mdktje-wit" x="${r(x-5)}" y="${r(y-13.5)}" width="10" height="12.5" rx="1.5"/><path class="mdktje-inkt" d="M${r(x-3)} ${r(y-10.4)}h6M${r(x-3)} ${r(y-7.6)}h6M${r(x-3)} ${r(y-4.8)}h3.6"/>`,
 vork:(x,y)=>`<path class="mdktje-lijn mdktje-dik" d="M${r(x)} ${r(y-1)}V${r(y-12)}M${r(x-2.5)} ${r(y-17)}v3.4q0 1.6 2.5 1.6t2.5 -1.6v-3.4M${r(x)} ${r(y-17)}v5"/>`,
 shaker:(x,y)=>`<rect class="mdktje-wit" x="${r(x-3.3)}" y="${r(y-12)}" width="6.6" height="11" rx="1.7"/><rect class="mdktje-grijs" x="${r(x-3.8)}" y="${r(y-14.8)}" width="7.6" height="3.3" rx="1.1"/><path class="mdktje-inkt" d="M${r(x-1.8)} ${r(y-6.5)}h3.6"/>`,
 halter:(x,y)=>`<rect class="mdktje-wit" x="${r(x-6.5)}" y="${r(y-1)}" width="13" height="2" rx="1"/><rect class="mdktje-grijs" x="${r(x-8.6)}" y="${r(y-4)}" width="3.2" height="8" rx="1.2"/><rect class="mdktje-grijs" x="${r(x+5.4)}" y="${r(y-4)}" width="3.2" height="8" rx="1.2"/>`,
 // Sinds 26/11/2026.
 banaan:(x,y,s)=>{const q=pt(x,y,s);return `<path class="mdktje-licht" d="M${q(0,-1)}C${q(-6.5,-6)} ${q(-6,-15)} ${q(2,-19.5)}L${q(4.8,-17)}C${q(.8,-13.6)} ${q(.8,-8)} ${q(3.6,-3.4)}Z"/><path class="mdktje-inkt" d="M${q(2.5,-19.2)}L${q(4,-20.8)}"/>`;},
 lepel:(x,y)=>`<path class="mdktje-lijn mdktje-dik" d="M${r(x)} ${r(y-1)}V${r(y-10.5)}"/><ellipse class="mdktje-wit" cx="${r(x)}" cy="${r(y-13.6)}" rx="2.5" ry="3.3"/>`,
 kom:(x,y)=>`<path class="mdktje-wit" d="M${r(x-6.6)} ${r(y-8)}h13.2c0 5.4 -2.8 7.6 -6.6 7.6s-6.6 -2.2 -6.6 -7.6Z"/><ellipse class="mdktje-licht" cx="${r(x)}" cy="${r(y-8)}" rx="5.2" ry="1.5"/>`,
 tandenborstel:(x,y,s)=>{const q=pt(x,y,s);return `<path class="mdktje-lijn mdktje-dik" d="M${q(-1,1.5)}L${q(6.5,-1.2)}"/><rect class="mdktje-wit" x="${r(Math.min(x+5*s,x+9*s))}" y="${r(y-3.8)}" width="4" height="2.8" rx=".8"/>`;},
 blok:(x,y,s)=>{const q=pt(x,y,s);return `<rect class="mdktje-wit" x="${r(x-5)}" y="${r(y-13)}" width="10" height="12" rx="1.4"/><path class="mdktje-inkt" d="M${r(x-3)} ${r(y-10)}h6M${r(x-3)} ${r(y-7.4)}h4.2"/><g class="mdktje-potlood"><path class="mdktje-grijs" d="M${q(1,-4.4)}L${q(5.6,-11)}L${q(7.3,-9.8)}L${q(2.7,-3.2)}L${q(.5,-2.2)}Z"/></g>`;},
 klembord:(x,y)=>`<rect class="mdktje-wit" x="${r(x-5.5)}" y="${r(y-14)}" width="11" height="13.2" rx="1.5"/><rect class="mdktje-grijs" x="${r(x-2.4)}" y="${r(y-15.4)}" width="4.8" height="2.6" rx="1"/><path class="mdktje-inkt mdktje-dik mdktje-teken" pathLength="1" d="M${r(x-2.8)} ${r(y-7.2)}l2.1 2.3l3.6 -4.6"/>`,
 bidon:(x,y)=>`<rect class="mdktje-wit" x="${r(x-3.2)}" y="${r(y-11.5)}" width="6.4" height="10.5" rx="2"/><rect class="mdktje-grijs" x="${r(x-1.9)}" y="${r(y-14.4)}" width="3.8" height="3.2" rx=".9"/><path class="mdktje-inkt" d="M${r(x-3.2)} ${r(y-7.4)}h6.4"/>`,
 beker:(x,y)=>`<path class="mdktje-s-licht" d="M${r(x-4.6)} ${r(y-14.4)}c-3.6 0 -3.6 5 0 5M${r(x+4.6)} ${r(y-14.4)}c3.6 0 3.6 5 0 5"/><path class="mdktje-licht" d="M${r(x-4.8)} ${r(y-16)}h9.6c0 5.8 -2 8.6 -4.8 8.6s-4.8 -2.8 -4.8 -8.6Z"/><rect class="mdktje-licht" x="${r(x-1)}" y="${r(y-7.8)}" width="2" height="3.6"/><rect class="mdktje-licht" x="${r(x-3.6)}" y="${r(y-4.6)}" width="7.2" height="2.6" rx=".8"/>`,
 bord:(x,y)=>`<ellipse class="mdktje-wit" cx="${r(x)}" cy="${r(y-3.4)}" rx="7.6" ry="2.4"/><circle class="mdktje-licht" cx="${r(x-2.4)}" cy="${r(y-5.6)}" r="2.3"/><circle class="mdktje-grijs" cx="${r(x+2.2)}" cy="${r(y-5.4)}" r="1.9"/>`,
 kalender:(x,y)=>`<rect class="mdktje-wit" x="${r(x-6)}" y="${r(y-14)}" width="12" height="12.6" rx="1.6"/><rect class="mdktje-grijs" x="${r(x-6)}" y="${r(y-14)}" width="12" height="3.2" rx="1.4"/><path class="mdktje-inkt" d="M${r(x-4.6)} ${r(y-6.4)}l.9 1l1.5 -2M${r(x-1.2)} ${r(y-6.4)}l.9 1l1.5 -2M${r(x+2.2)} ${r(y-6.4)}l.9 1l1.5 -2"/>`,
 envelop:(x,y)=>`<rect class="mdktje-wit" x="${r(x-6.5)}" y="${r(y-11.5)}" width="13" height="9.4" rx="1.3"/><path class="mdktje-inkt" d="M${r(x-6)} ${r(y-10.8)}l6 4.8l6 -4.8"/>`,
 boek:(x,y)=>`<path class="mdktje-wit" d="M${r(x)} ${r(y-10.6)}c-2.2 -1.6 -4.8 -1.8 -7.4 -1v8.6c2.6 -.8 5.2 -.6 7.4 1c2.2 -1.6 4.8 -1.8 7.4 -1v-8.6c-2.6 -.8 -5.2 -.6 -7.4 1Z"/><path class="mdktje-inkt" d="M${r(x)} ${r(y-10.4)}v8.4M${r(x-5.4)} ${r(y-8.6)}h3.2M${r(x-5.4)} ${r(y-6.2)}h3.2M${r(x+2.2)} ${r(y-8.6)}h3.2M${r(x+2.2)} ${r(y-6.2)}h3.2"/>`,
 stekker:(x,y,s)=>`<path class="mdktje-lijn" d="M${r(x)} ${r(y-3)}c${r(-4*s)} 4 ${r(-1*s)} 9 ${r(-6*s)} 12"/><rect class="mdktje-wit" x="${r(x-3.2)}" y="${r(y-10.4)}" width="6.4" height="7.6" rx="1.7"/><path class="mdktje-lijn mdktje-dik" d="M${r(x-1.6)} ${r(y-10.6)}v-3.2M${r(x+1.6)} ${r(y-10.6)}v-3.2"/>`,
 sleutel:(x,y)=>`<path class="mdktje-lijn mdktje-dik" d="M${r(x)} ${r(y-1)}V${r(y-9.6)}"/><path class="mdktje-wit" d="M${r(x-2)} ${r(y-16.2)}v3h4v-3a4.4 4.4 0 1 1 -4 0Z"/>`,
 kussen:(x,y)=>`<path class="mdktje-wit" d="M${r(x-7.4)} ${r(y-13)}q7.4 2.4 14.8 0q-2 5.8 0 11.6q-7.4 -2.4 -14.8 0q2 -5.8 0 -11.6Z"/>`,
 // Feestdagen.
 sterretje:(x,y)=>`<path class="mdktje-lijn" d="M${r(x)} ${r(y-1)}V${r(y-11)}"/><g transform="translate(${r(x)} ${r(y-14)})"><path class="mdktje-s-goud mdktje-knal" d="M0 -2v-3.4M0 2v3.4M2 0h3.4M-2 0h-3.4M1.5 -1.5l2.3 -2.3M-1.5 -1.5l-2.3 -2.3M1.5 1.5l2.3 2.3M-1.5 1.5l-2.3 2.3"/></g>`,
 sterstok:(x,y)=>`<path class="mdktje-lijn" d="M${r(x)} ${r(y-1)}V${r(y-10)}"/><g transform="translate(${r(x)} ${r(y-15)})"><path class="mdktje-licht" d="M0 -5.4L1.3 -1.7L5.1 -1.6L2.1 .7L3.2 4.4L0 2.2L-3.2 4.4L-2.1 .7L-5.1 -1.6L-1.3 -1.7Z"/><path class="mdktje-s-goud" d="M0 -5.4L1.3 -1.7L5.1 -1.6L2.1 .7L3.2 4.4L0 2.2L-3.2 4.4L-2.1 .7L-5.1 -1.6L-1.3 -1.7Z"/></g>`,
 toeter:(x,y,s)=>{const q=pt(x,y,s);return `<path class="mdktje-rood" d="M${q(.6,-1.6)}L${q(-6,-13)}L${q(2.4,-14.6)}Z"/><path class="mdktje-s-goud mdktje-dik" d="M${q(-6.2,-13.2)}L${q(2.6,-14.8)}"/><path class="mdktje-s-goud" d="M${q(-2.2,-7.6)}L${q(1.2,-8.2)}"/>`;},
 mand:(x,y)=>`<path class="mdktje-lijn" d="M${r(x-5)} ${r(y+4.4)}c0 -7 10 -7 10 0"/><ellipse class="mdktje-rood" cx="${r(x-2.7)}" cy="${r(y+3.4)}" rx="2" ry="2.6"/><ellipse class="mdktje-groen" cx="${r(x+2.5)}" cy="${r(y+3.2)}" rx="2" ry="2.6"/><path class="mdktje-wit" d="M${r(x-6.6)} ${r(y+4.2)}h13.2l-1.7 6.6h-9.8Z"/><path class="mdktje-inkt" d="M${r(x-5.6)} ${r(y+7.4)}h11.2"/>`,
 boeket:(x,y)=>`<path class="mdktje-s-groen" d="M${r(x)} ${r(y-1)}L${r(x-3.2)} ${r(y-10)}M${r(x)} ${r(y-1)}V${r(y-12)}M${r(x)} ${r(y-1)}L${r(x+3.2)} ${r(y-10)}"/><circle class="mdktje-rood" cx="${r(x-3.6)}" cy="${r(y-11.8)}" r="2.5"/><circle class="mdktje-rood" cx="${r(x+3.6)}" cy="${r(y-11.8)}" r="2.5"/><circle class="mdktje-rood" cx="${r(x)}" cy="${r(y-14.4)}" r="2.7"/><circle class="mdktje-licht" cx="${r(x-3.6)}" cy="${r(y-11.8)}" r=".9"/><circle class="mdktje-licht" cx="${r(x+3.6)}" cy="${r(y-11.8)}" r=".9"/><circle class="mdktje-licht" cx="${r(x)}" cy="${r(y-14.4)}" r="1"/>`,
 // Het vlaggetje leest van links naar rechts zwart, geel, rood, zoals de vlag naast hem op 21 juli.
 vlaggetje:(x,y,s)=>{const x0=s===1?-9.9:0;return `<path class="mdktje-lijn" d="M${r(x)} ${r(y-1)}V${r(y-17.5)}"/><g transform="translate(${r(x)} ${r(y-17.5)})"><g class="mdktje-wapper"><rect class="mdktje-donker" x="${r(x0)}" y=".5" width="3.4" height="6.8"/><rect class="mdktje-geel" x="${r(x0+3.3)}" y=".5" width="3.4" height="6.8"/><rect class="mdktje-rood" x="${r(x0+6.6)}" y=".5" width="3.3" height="6.8"/><rect class="mdktje-kader" x="${r(x0)}" y=".5" width="9.9" height="6.8"/></g></g>`;},
 bel:(x,y)=>`<path class="mdktje-s-rood" d="M${r(x-1.8)} ${r(y-13.4)}q1.8 -2.6 3.6 0"/><path class="mdktje-licht" d="M${r(x-5.2)} ${r(y-4)}c1.7 -1.4 1.5 -4 1.7 -6.4c.3 -3.5 6.7 -3.5 7 0c.2 2.4 0 5 1.7 6.4Z"/><path class="mdktje-s-goud" d="M${r(x-5.2)} ${r(y-4)}h10.4"/><circle class="mdktje-rood" cx="${r(x)}" cy="${r(y-2.4)}" r="1.4"/>`,
 cadeau:(x,y)=>`<rect class="mdktje-rood" x="${r(x-5)}" y="${r(y-11.5)}" width="10" height="9.6" rx="1.2"/><path class="mdktje-lint" d="M${r(x)} ${r(y-11.5)}v9.6M${r(x-5)} ${r(y-6.8)}h10M${r(x)} ${r(y-11.6)}c-3.6 -4.4 -5.2 .4 0 0c5.2 .4 3.6 -4.4 0 0"/>`,
 hart:(x,y)=>`<path class="mdktje-rood" d="M${r(x)} ${r(y-3.4)}c-7 -4.8 -7.2 -10.6 -3.5 -11.6c1.8 -.5 3.1 .5 3.5 2c.4 -1.5 1.7 -2.5 3.5 -2c3.7 1 3.5 6.8 -3.5 11.6Z"/>`,
 ei:(x,y)=>`<ellipse class="mdktje-wit" cx="${r(x)}" cy="${r(y-7.4)}" rx="4.4" ry="5.8"/><path class="mdktje-s-rood" d="M${r(x-4)} ${r(y-8.4)}l2 1.9l2 -1.9l2 1.9l2 -1.9"/><path class="mdktje-s-groen" d="M${r(x-3.4)} ${r(y-4.6)}h6.8"/>`,
 klokje:(x,y)=>`<path class="mdktje-s-groen" d="M${r(x)} ${r(y-1)}c0 -7 .6 -11 3.6 -14.6"/><path class="mdktje-groen" d="M${r(x)} ${r(y-1)}c-4.6 -4.6 -4.8 -9.6 -1.8 -13.4c1.4 4.2 2 8.6 1.8 13.4Z"/><circle class="mdktje-wit" cx="${r(x+2.2)}" cy="${r(y-9)}" r="1.7"/><circle class="mdktje-wit" cx="${r(x+3.8)}" cy="${r(y-12)}" r="1.6"/><circle class="mdktje-wit" cx="${r(x+5)}" cy="${r(y-15)}" r="1.4"/>`,
 bloem:(x,y)=>`<path class="mdktje-s-groen" d="M${r(x)} ${r(y-1)}V${r(y-12)}"/><path class="mdktje-groen" d="M${r(x)} ${r(y-4)}c-3.8 -.6 -5 -3 -5 -5.6c2.8 .6 4.6 2.4 5 5.6Z"/><path class="mdktje-rood" d="M${r(x-3.6)} ${r(y-18.2)}l1.9 2.2l1.7 -3.2l1.7 3.2l1.9 -2.2c.9 5.6 -.6 8 -3.6 8s-4.5 -2.4 -3.6 -8Z"/>`,
 ijsje:(x,y)=>`<path class="mdktje-licht" d="M${r(x-3.4)} ${r(y-8.6)}h6.8L${r(x)} ${r(y-.6)}Z"/><circle class="mdktje-wit" cx="${r(x)}" cy="${r(y-11)}" r="3.9"/><circle class="mdktje-rood" cx="${r(x)}" cy="${r(y-15.2)}" r="1.5"/>`,
 pompoen:(x,y)=>`<path class="mdktje-s-groen mdktje-dik" d="M${r(x)} ${r(y-12)}v-2.6"/><ellipse class="mdktje-oranje" cx="${r(x)}" cy="${r(y-6.6)}" rx="6.6" ry="5.5"/><path class="mdktje-donker" d="M${r(x-3.6)} ${r(y-7)}l1.5 -2.2l1.5 2.2ZM${r(x+.6)} ${r(y-7)}l1.5 -2.2l1.5 2.2ZM${r(x-3.4)} ${r(y-5)}h6.8l-1.6 2h-3.6Z"/>`,
};
// Het tandwiel van "even sleutelen": acht tanden rond een ring, met een gat in het midden.
const TANDWIEL=(()=>{const p=[];for(let i=0;i<8;i++){const a=i*Math.PI/4,t=(hoek,straal)=>`${r(Math.cos(a+hoek)*straal)} ${r(Math.sin(a+hoek)*straal)}`;p.push(`${t(-.2,4.9)}L${t(-.13,6.9)}L${t(.13,6.9)}L${t(.2,4.9)}`);}return `M${p.join('L')}ZM2 0A2 2 0 1 0 -2 0A2 2 0 1 0 2 0Z`;})();
const echt=h=>h==='groet'||!h?'neer':h;
// De richting van de hand vanuit de schouder, in graden (linkerarm, 0 tot 360): daarmee draait een arm langs
// de buitenkant van de ene houding naar de andere.
const hoekVan=h=>{const P=HOUDINGEN[h].p;return (Math.atan2(P[3][1]-P[0][1],P[3][0]-P[0][0])*180/Math.PI+360)%360;};
const handHtml=(a,kant,hand,klasse='')=>hand?`<g class="mdktje-hand${klasse?` ${klasse}`:''}" style="transform-origin:${r(a.hx)}px ${r(a.hy)}px">${HAND[hand](a.hx,a.hy,kant==='L'?1:-1)}</g>`:'';
function arm(kant,{houding='neer',beweging='hang',hand=null,buiten=''}={}){
 if(houding==='groet'){const n=armDeel(kant,'neer'),o=armDeel(kant,'op');return `<g transform="translate(${n.sx} ${n.sy})"><g class="mdktje-arm mdktje-arm${kant} mdktje-a-groet-neer"><path class="mdktje-vel" d="${n.d}"/></g></g><g transform="translate(${o.sx} ${o.sy})"><g class="mdktje-arm mdktje-arm${kant} mdktje-a-groet-op"><path class="mdktje-vel" d="${o.d}"/></g></g>`;}
 if(houding==='geen')return '';
 const a=armDeel(kant,houding);
 return `<g transform="translate(${a.sx} ${a.sy})"><g class="mdktje-armbuiten mdktje-arm${kant}${buiten?` mdktje-ab-${buiten}`:''}"><g class="mdktje-arm mdktje-arm${kant} mdktje-a-${beweging}"><path class="mdktje-vel" d="${a.d}"/>${handHtml(a,kant,hand)}</g></g></g>`;
}
// Eén arm tijdens een overgang: de oude houding draait weg tot halverwege, daar neemt de nieuwe het over.
function armOvergang(kant,van={},naar={}){
 const hv=van.houding==='geen'?'geen':echt(van.houding),hn=naar.houding==='geen'?'geen':echt(naar.houding);
 const laag=(h,klasse,hoek,hand,handKlasse)=>{const a=armDeel(kant,h);return `<g transform="translate(${a.sx} ${a.sy})"><g class="mdktje-arm mdktje-arm${kant} ${klasse}" style="--h:${r(hoek)}deg"><path class="mdktje-vel" d="${a.d}"/>${handHtml(a,kant,hand,handKlasse)}</g></g>`;};
 if(hv==='geen'&&hn==='geen')return '';
 if(hv==='geen')return laag(hn,'mdktje-t-in',0,naar.hand,'mdktje-hand-kom');
 if(hn==='geen')return laag(hv,'mdktje-t-uit',0,van.hand,'mdktje-hand-weg');
 if(hv===hn){const a=armDeel(kant,hv),zelfde=van.hand===naar.hand;return `<g transform="translate(${a.sx} ${a.sy})"><g class="mdktje-arm mdktje-arm${kant}"><path class="mdktje-vel" d="${a.d}"/>${zelfde?handHtml(a,kant,van.hand):handHtml(a,kant,van.hand,'mdktje-hand-weg')+handHtml(a,kant,naar.hand,'mdktje-hand-kom')}</g></g>`;}
 const d=hoekVan(hn)-hoekVan(hv);
 return laag(hv,'mdktje-t-uit',d/2,van.hand,'mdktje-hand-weg')+laag(hn,'mdktje-t-in',-d/2,naar.hand,'mdktje-hand-kom');
}
const OOG='<rect class="mdktje-oog mdktje-oog--l" x="26.9" y="14.5" width="3.8" height="11.5" rx="1.9"/><rect class="mdktje-oog mdktje-oog--r" x="35.3" y="14.5" width="3.8" height="11.5" rx="1.9"/>';
const OGEN={
 toe:'<path class="mdktje-boog" d="M26.3 20.4Q28.8 23.6 31.3 20.4"/><path class="mdktje-boog" d="M34.7 20.4Q37.2 23.6 39.7 20.4"/>',
 blij:'<path class="mdktje-boog" d="M26.2 22.2Q28.8 17.2 31.4 22.2"/><path class="mdktje-boog" d="M34.6 22.2Q37.2 17.2 39.8 22.2"/>',
 knipoog:'<rect class="mdktje-oog mdktje-oog--l" x="26.9" y="14.5" width="3.8" height="11.5" rx="1.9"/><path class="mdktje-boog" d="M34.6 22.2Q37.2 17.2 39.8 22.2"/>',
 // Sterren in de ogen (26/11/2026): bij een beker of een goed idee.
 ster:'<path class="mdktje-oogster mdktje-oog--l" d="M28.8 14.8L29.9 19.1L32.4 20.25L29.9 21.4L28.8 25.7L27.7 21.4L25.2 20.25L27.7 19.1Z"/><path class="mdktje-oogster mdktje-oog--r" d="M37.2 14.8L38.3 19.1L40.8 20.25L38.3 21.4L37.2 25.7L36.1 21.4L33.6 20.25L36.1 19.1Z"/>',
};
// Dingen die met het lijf meebewegen (op het hoofd, in beide handen).
const OP_LIJF={
 slaapmuts:'<path class="mdktje-wit" d="M21.8 11.6C23.5 3 37.5 -.5 44 9.4C47.6 10.6 50.8 13.4 52.4 17.6C47.6 15.8 45 14.8 43.6 12.3C37 9.6 28 9.7 21.8 11.6Z"/><circle class="mdktje-wit" cx="53.2" cy="19.6" r="2.7"/>',
 feesthoed:'<path class="mdktje-wit" d="M25.6 8.3L36.2 -8.4L42.4 9.3C37 6.3 30.6 6 25.6 8.3Z"/><path class="mdktje-inkt" d="M29.6 3.2l8.6 1.6M32.8 -2.2l4.6 .9"/><circle class="mdktje-licht" cx="36.2" cy="-9" r="2.2"/>',
 zweet:'<g transform="translate(51.5 11)"><path class="mdktje-wit mdktje-zweet" d="M0 -3.4C1.7 -1 2.5 .3 2.5 1.6A2.5 2.5 0 0 1 -2.5 1.6C-2.5 .3 -1.7 -1 0 -3.4Z"/></g>',
 stang:'<rect class="mdktje-wit" x="-3" y="1.6" width="72" height="2.3" rx="1.15"/><rect class="mdktje-wit" x="-6.5" y="-4.6" width="4.2" height="14.6" rx="1.5"/><rect class="mdktje-grijs" x="-10" y="-2" width="3.1" height="9.4" rx="1.2"/><rect class="mdktje-wit" x="68.3" y="-4.6" width="4.2" height="14.6" rx="1.5"/><rect class="mdktje-grijs" x="72.9" y="-2" width="3.1" height="9.4" rx="1.2"/>',
 // Sinds 26/11/2026.
 handdoek:'<path class="mdktje-wit" d="M16.6 28.4C24 32.6 42 32.6 49.4 28.4L50.6 32.2C43 37 23 37 15.4 32.2Z"/><rect class="mdktje-wit" x="15.2" y="31" width="5.2" height="9.5" rx="1.4"/><rect class="mdktje-wit" x="45.6" y="31" width="5.2" height="9.5" rx="1.4"/><path class="mdktje-inkt" d="M16.2 38.2h3.2M46.6 38.2h3.2"/>',
 zweetband:'<path class="mdktje-wit" d="M19.4 12.2C26 8.8 40 8.8 46.6 12.2L47.5 15.4C40 12.2 26 12.2 18.5 15.4Z"/>',
 koptelefoon:'<path class="mdktje-lijn mdktje-dik" d="M17.6 17.5C16.6 -1.5 49.4 -1.5 48.4 17.5"/><rect class="mdktje-wit" x="14.2" y="14.6" width="5.4" height="9.8" rx="2.2"/><rect class="mdktje-wit" x="46.4" y="14.6" width="5.4" height="9.8" rx="2.2"/>',
 medaille:'<path class="mdktje-lijn" d="M24.5 27.5L33 38.6L41.5 27.5"/><circle class="mdktje-licht" cx="33" cy="41.4" r="4.2"/><path class="mdktje-inkt" d="M31.4 41.4l1.2 1.3l2.1 -2.7"/>',
 deken:'<path class="mdktje-wit" d="M11.4 37C20 33.6 46 33.6 54.6 37L55.4 59C46 61.6 20 61.6 10.6 59Z"/><path class="mdktje-inkt" d="M13 40.6C22 37.6 44 37.6 53 40.6"/>',
 springtouw:'<g class="mdktje-touw"><path class="mdktje-lijn" d="M3 46C3 -12 63 -12 63 46"/></g>',
 das:'<path class="mdktje-rood" d="M31 27.4h4l1 2.6l-1.4 1.6l2 9.4l-3.6 3.6l-3.6 -3.6l2 -9.4l-1.4 -1.6Z"/>',
 // Feestdagen: wat hij die dag op zijn hoofd of gezicht draagt.
 kerstmuts:'<path class="mdktje-rood" d="M21.8 11.6C23.5 3 37.5 -.5 44 9.4C47.6 10.6 50.8 13.4 52.4 17.6C47.6 15.8 45 14.8 43.6 12.3C37 9.6 28 9.7 21.8 11.6Z"/><path class="mdktje-rand" d="M22.6 11.1C28.6 9 37 9 43 11.8"/><circle class="mdktje-wit" cx="53.2" cy="19.6" r="2.7"/>',
 mijter:'<path class="mdktje-rood" d="M23.6 9.6C23.2 1.5 28.4 -6.4 33 -10C37.6 -6.4 42.8 1.5 42.4 9.6C36.4 7.4 29.6 7.4 23.6 9.6Z"/><path class="mdktje-s-goud" d="M33 -7.4V6.4M24.6 8.1C30 6.2 36 6.2 41.4 8.1"/>',
 heksenhoed:'<path class="mdktje-paars" d="M16.4 11C21.6 7.8 26.6 6.9 28.4 6.6L35.6 -10.6L39.8 6.8C43.4 7.2 46.8 8.6 49.8 10.8C44 13.6 22 13.7 16.4 11Z"/><path class="mdktje-s-oranje mdktje-dik" d="M28.4 5.8C31.8 4.9 36.4 5 39.9 6"/>',
 kroon:'<path class="mdktje-licht" d="M24.4 8.8L23.2 -2.2L28.6 3.4L33 -4.6L37.4 3.4L42.8 -2.2L41.6 8.8C36 6.9 30 6.9 24.4 8.8Z"/><circle class="mdktje-rood" cx="33" cy="3.4" r="1.4"/>',
 zonnebril:'<path class="mdktje-donker" d="M23.4 15.4h9.4v5.2a4.7 4.7 0 0 1-9.4 0ZM33.2 15.4h9.4v5.2a4.7 4.7 0 0 1-9.4 0Z"/><path class="mdktje-glans" d="M25.4 17.6l2 -.8M35.2 17.6l2 -.8"/>',
};
const boog=(cx,cy,rad)=>{const a=Math.PI*1.25,b=Math.PI*1.75;return `M${r(cx+rad*Math.cos(a))} ${r(cy+rad*Math.sin(a))}A${rad} ${rad} 0 0 1 ${r(cx+rad*Math.cos(b))} ${r(cy+rad*Math.sin(b))}`;};
const ster=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})"><path class="mdktje-licht mdktje-ster" d="M0 -4.2L1.1 -1.1L4.2 0L1.1 1.1L0 4.2L-1.1 1.1L-4.2 0L-1.1 -1.1Z"/></g>`;
const CONFETTI=[[-30,-14,140,'wit'],[-22,-25,-90,'vel'],[-11,-31,200,'licht'],[2,-34,-160,'wit'],[14,-30,120,'vel'],[25,-23,-220,'licht'],[32,-12,180,'wit'],[-34,-2,-120,'licht'],[35,0,90,'vel'],[-17,-18,260,'wit'],[19,-17,-200,'licht'],[-4,-24,150,'vel']];
// Dingen die los van het lijf staan (ze springen of ademen niet mee).
const LOS={
 zzz:'<g class="mdktje-zzz"><path class="mdktje-lijn mdktje-z" d="M46.5 3.2h4.4l-4.4 5.2h4.4"/><path class="mdktje-lijn mdktje-z" d="M46.5 3.2h4.4l-4.4 5.2h4.4"/><path class="mdktje-lijn mdktje-z" d="M46.5 3.2h4.4l-4.4 5.2h4.4"/></g>',
 zzzLig:'<g class="mdktje-zzz" transform="translate(8 14)"><path class="mdktje-lijn mdktje-z" d="M46.5 3.2h4.4l-4.4 5.2h4.4"/><path class="mdktje-lijn mdktje-z" d="M46.5 3.2h4.4l-4.4 5.2h4.4"/><path class="mdktje-lijn mdktje-z" d="M46.5 3.2h4.4l-4.4 5.2h4.4"/></g>',
 confetti:`<g class="mdktje-confetti">${CONFETTI.map(([,, ,kleur],i)=>i%3===1?`<circle class="mdktje-${kleur} mdktje-c" cx="33" cy="8" r="1.8"/>`:`<rect class="mdktje-${kleur} mdktje-c" x="31.3" y="6.3" width="3.4" height="3.4" rx=".6"/>`).join('')}</g>`,
 vinkje:'<g class="mdktje-vink"><circle class="mdktje-wit" cx="33" cy="-12" r="6.4"/><path class="mdktje-inkt mdktje-dik" d="M29.9 -12.1l2.3 2.4l4.1 -4.8"/></g>',
 vlam:'<g transform="translate(33 -3)"><g class="mdktje-vlam"><path class="mdktje-vel" d="M0 -11.5C3.6 -6.8 5.8 -4.6 5.8 -.6A5.8 5.8 0 0 1 -5.8 -.6C-5.8 -2.7 -4.5 -3.8 -3.5 -5.6C-2.2 -4.2 -1 -6.8 0 -11.5Z"/><path class="mdktje-licht" d="M0 -5.2C1.6 -3 2.6 -2 2.6 -.2A2.6 2.6 0 0 1 -2.6 -.2C-2.6 -1.2 -2 -1.7 -1.6 -2.5C-1 -1.9 -.5 -3 0 -5.2Z"/></g></g>',
 bolletjes:'<g class="mdktje-bollen"><circle class="mdktje-wit mdktje-bol" cx="25.5" cy="-3" r="2"/><circle class="mdktje-wit mdktje-bol" cx="33" cy="-5" r="2"/><circle class="mdktje-wit mdktje-bol" cx="40.5" cy="-3" r="2"/></g>',
 sterren:`<g class="mdktje-sterren">${ster(5,5,1)}${ster(61,1,.8)}${ster(60,27,.7)}${ster(3,29,.6)}</g>`,
 wifi:`<g class="mdktje-wifi"><circle class="mdktje-wit" cx="33" cy="1.2" r="1.3"/><path class="mdktje-lijn mdktje-golf" d="${boog(33,1.2,4.4)}"/><path class="mdktje-lijn mdktje-golf" d="${boog(33,1.2,8)}"/><path class="mdktje-lijn mdktje-golf" d="${boog(33,1.2,11.6)}"/></g>`,
 vraagteken:'<g transform="translate(33 -9)"><g class="mdktje-vraag"><path class="mdktje-lijn mdktje-dik" d="M-3.3 -3.6C-3.3 -8 3.3 -8 3.3 -3.6C3.3 -.8 0 -1.2 0 1.8"/><circle class="mdktje-wit" cx="0" cy="5" r="1.3"/></g></g>',
 lamp:'<g transform="translate(33 -8)"><g class="mdktje-lamp"><path class="mdktje-straal" d="M0 -9.4v-2.6M6.2 -6.8l1.9 -1.9M-6.2 -6.8l-1.9 -1.9M8.4 -.6h2.6M-8.4 -.6h-2.6"/><circle class="mdktje-licht" cx="0" cy="-1.2" r="4.8"/><rect class="mdktje-grijs" x="-2" y="3.4" width="4" height="2.8" rx=".9"/></g></g>',
 // Sinds 26/11/2026.
 zon:'<g transform="translate(5 6)"><g class="mdktje-zon"><path class="mdktje-straal" d="M0 -9.6v-2.6M6.8 -6.8l1.9 -1.9M-6.8 -6.8l-1.9 -1.9M9.6 0h2.6M-9.6 0h-2.6M6.8 6.8l1.9 1.9M-6.8 6.8l-1.9 1.9M0 9.6v2.6"/><circle class="mdktje-licht" cx="0" cy="0" r="6"/></g></g>',
 maan:`<g class="mdktje-nacht"><g transform="translate(6 5)"><g class="mdktje-maan"><path class="mdktje-licht" d="M2.6 -7.4A7.6 7.6 0 1 0 7.4 4.6A6 6 0 0 1 2.6 -7.4Z"/></g></g>${ster(19,-5,.55)}${ster(-3,19,.5)}</g>`,
 wolk:'<g class="mdktje-wolk"><circle class="mdktje-wit mdktje-wolkje" cx="43.6" cy="2" r="1.4"/><circle class="mdktje-wit mdktje-wolkje" cx="46.6" cy="-2.6" r="2.1"/><g class="mdktje-wolkje"><circle class="mdktje-wit" cx="49.2" cy="-10.4" r="4.4"/><circle class="mdktje-wit" cx="54.4" cy="-13.6" r="5.4"/><circle class="mdktje-wit" cx="59.6" cy="-10.2" r="4.2"/><rect class="mdktje-wit" x="46" y="-11" width="17" height="5.2" rx="2.6"/><circle class="mdktje-stip" cx="50.6" cy="-10.6" r="1.1"/><circle class="mdktje-stip" cx="54.6" cy="-10.6" r="1.1"/><circle class="mdktje-stip" cx="58.6" cy="-10.6" r="1.1"/></g></g>',
 tekstballon:'<g class="mdktje-praatballon"><path class="mdktje-wit" d="M21 -19.5h24a4 4 0 0 1 4 4v6a4 4 0 0 1 -4 4h-9.5l-3.5 4l-.6 -4h-10.4a4 4 0 0 1 -4 -4v-6a4 4 0 0 1 4 -4Z"/><path class="mdktje-inkt mdktje-regel" pathLength="1" d="M22.5 -15.6h21"/><path class="mdktje-inkt mdktje-regel" pathLength="1" d="M22.5 -12.6h21"/><path class="mdktje-inkt mdktje-regel" pathLength="1" d="M22.5 -9.6h12"/></g>',
 uitroep:'<g transform="translate(33 -9)"><g class="mdktje-uitroep"><path class="mdktje-lijn mdktje-dik" d="M0 -8.6v8"/><circle class="mdktje-wit" cx="0" cy="3.6" r="1.5"/></g></g>',
 sterplop:'<g transform="translate(33 -11)"><g class="mdktje-sterplop"><path class="mdktje-licht" d="M0 -7.4L2.1 -2.5L7.4 -2.1L3.4 1.3L4.6 6.4L0 3.6L-4.6 6.4L-3.4 1.3L-7.4 -2.1L-2.1 -2.5Z"/></g></g>',
 ring:'<g transform="translate(33 -12)"><g class="mdktje-ring"><circle class="mdktje-spoor" r="6.2"/><circle class="mdktje-vul" r="6.2" pathLength="1" transform="rotate(-90)"/><path class="mdktje-lijn mdktje-dik mdktje-ringvink" pathLength="1" d="M-2.9 .1l2.1 2.3l3.9 -4.7"/></g></g>',
 roos:'<g transform="translate(33 -11)"><g class="mdktje-roos"><circle class="mdktje-wit" r="7"/><circle class="mdktje-ringlijn" r="4.4"/><circle class="mdktje-licht" r="1.9"/></g><g class="mdktje-pijltje"><path class="mdktje-lijn mdktje-dik" d="M0 0L10 -3.2"/><path class="mdktje-lijn" d="M10 -3.2l2.6 1.1M10 -3.2l.7 -2.7"/></g></g>',
 vlammen:`<g class="mdktje-vlammen">${[22,33,44].map((x,i)=>`<g transform="translate(${x} -2) scale(.62)"><g class="mdktje-aan" style="animation-delay:${r(.3+i*.55)}s"><g class="mdktje-vlam"><path class="mdktje-vel" d="M0 -11.5C3.6 -6.8 5.8 -4.6 5.8 -.6A5.8 5.8 0 0 1 -5.8 -.6C-5.8 -2.7 -4.5 -3.8 -3.5 -5.6C-2.2 -4.2 -1 -6.8 0 -11.5Z"/><path class="mdktje-licht" d="M0 -5.2C1.6 -3 2.6 -2 2.6 -.2A2.6 2.6 0 0 1 -2.6 -.2C-2.6 -1.2 -2 -1.7 -1.6 -2.5C-1 -1.9 -.5 -3 0 -5.2Z"/></g></g></g>`).join('')}</g>`,
 podium:'<g class="mdktje-podium"><rect class="mdktje-wit" x="15" y="54.5" width="36" height="9.5" rx="1.6"/><path class="mdktje-inkt mdktje-dik" d="M31.8 58l1.7 -1.3v5.4"/></g>',
 noten:'<g class="mdktje-noten"><g class="mdktje-noot"><path class="mdktje-lijn" d="M50 8V1.6l4.4 -1.2v6"/><ellipse class="mdktje-wit" cx="48.6" cy="8.2" rx="1.7" ry="1.3"/><ellipse class="mdktje-wit" cx="53" cy="6.8" rx="1.7" ry="1.3"/></g><g class="mdktje-noot"><path class="mdktje-lijn" d="M50 8V1.4"/><ellipse class="mdktje-wit" cx="48.6" cy="8.2" rx="1.7" ry="1.3"/></g></g>',
 vlinder:'<g transform="translate(54 0)"><g class="mdktje-vlinder-pad"><g class="mdktje-vlinder"><path class="mdktje-wit" d="M0 0C-5 -5.8 -6.8 .6 0 2.4C6.8 .6 5 -5.8 0 0Z"/><path class="mdktje-inkt" d="M0 -.8v3.4"/></g></g></g>',
 ballen:`<g class="mdktje-ballen">${[0,1,2].map(i=>`<g class="mdktje-bal-x" style="animation-delay:${r(-i*.4)}s"><g class="mdktje-bal-y" style="animation-delay:${r(-i*.4)}s"><circle class="mdktje-wit" cx="33" cy="12" r="2.4"/></g></g>`).join('')}</g>`,
 tandwiel:`<g transform="translate(33 -9)"><g class="mdktje-tandwiel"><path class="mdktje-wit" fill-rule="evenodd" d="${TANDWIEL}"/></g></g>`,
 // Feestdagen. Wat naast hem staat, staat links: rechts staat in de chat de titel.
 slingers:'<g class="mdktje-slingers"><path class="mdktje-s-rood mdktje-slinger" d="M7 -15c4 3 -4 6 0 9s-4 6 0 9"/><path class="mdktje-s-groen mdktje-slinger" d="M22 -19c4 3 -4 6 0 9s-4 6 0 9"/><path class="mdktje-s-goud mdktje-slinger" d="M58 -14c4 3 -4 6 0 9s-4 6 0 9"/></g>',
 pepernoten:`<g class="mdktje-strooisel">${[[50,10],[55,4],[60,12],[46,3],[58,-1],[52,16]].map(([x,y])=>`<circle class="mdktje-oranje mdktje-pepernoot" cx="${x}" cy="${y}" r="1.5"/>`).join('')}</g>`,
 spook:'<g transform="translate(-3 4)"><g class="mdktje-spook"><path class="mdktje-wit" d="M-6 8V-1a6 6 0 0 1 12 0V8l-2.4 -2.2l-2.4 2.2l-2.4 -2.2l-2.4 2.2l-2.4 -2.2Z"/><circle class="mdktje-donker" cx="-2" cy="-1" r="1.1"/><circle class="mdktje-donker" cx="2" cy="-1" r="1.1"/></g></g>',
 vlieger:'<g class="mdktje-vlieger"><path class="mdktje-lijn mdktje-fijn" d="M5 17C1 10 2 4 -3 -1.5"/><path class="mdktje-rood" d="M-3 -18l5.4 7.4l-5.4 9.6l-5.4 -9.6Z"/><path class="mdktje-s-goud" d="M-3 -18v17M-8.4 -10.6h10.8"/></g>',
 strandbal:'<g transform="translate(33 -3)"><g class="mdktje-strandbal"><circle class="mdktje-wit" r="5.6"/><path class="mdktje-rood" d="M0 0L0 -5.6A5.6 5.6 0 0 1 4.85 -2.8Z"/><path class="mdktje-rood" d="M0 0L4.85 2.8A5.6 5.6 0 0 1 0 5.6Z"/><path class="mdktje-rood" d="M0 0L-4.85 2.8A5.6 5.6 0 0 1 -4.85 -2.8Z"/></g></g>',
 vuurwerk:`<g class="mdktje-vuurwerk">${[[7,0,'mdktje-s-goud'],[58,-4,'mdktje-s-rood'],[33,-13,'mdktje-lijn']].map(([x,y,k])=>`<g transform="translate(${x} ${y})"><path class="${k} mdktje-knal" d="M0 -2.2v-3.6M0 2.2v3.6M2.2 0h3.6M-2.2 0h-3.6M1.6 -1.6l2.5 -2.5M-1.6 -1.6l-2.5 -2.5M1.6 1.6l2.5 2.5M-1.6 1.6l-2.5 2.5"/></g>`).join('')}</g>`,
 hartjes:'<g class="mdktje-harten"><path class="mdktje-rood mdktje-hartje" d="M50 9.4C45.6 6.4 45.5 2.8 47.8 2.2C48.9 1.9 49.7 2.5 50 3.4C50.3 2.5 51.1 1.9 52.2 2.2C54.5 2.8 54.4 6.4 50 9.4Z"/><path class="mdktje-rood mdktje-hartje" d="M50 9.4C45.6 6.4 45.5 2.8 47.8 2.2C48.9 1.9 49.7 2.5 50 3.4C50.3 2.5 51.1 1.9 52.2 2.2C54.5 2.8 54.4 6.4 50 9.4Z"/><path class="mdktje-rood mdktje-hartje" d="M50 9.4C45.6 6.4 45.5 2.8 47.8 2.2C48.9 1.9 49.7 2.5 50 3.4C50.3 2.5 51.1 1.9 52.2 2.2C54.5 2.8 54.4 6.4 50 9.4Z"/></g>',
 hartje:'<g transform="translate(56 5)"><path class="mdktje-rood mdktje-klop" d="M0 5C-5.9 1 -6.1 -3.9 -3 -4.8C-1.4 -5.2 -.4 -4.4 0 -3.2C.4 -4.4 1.4 -5.2 3 -4.8C6.1 -3.9 5.9 1 0 5Z"/></g>',
 sneeuw:`<g class="mdktje-sneeuw">${[[5,-7],[17,-13],[29,-9],[47,-14],[59,-8],[53,-2]].map(([x,y])=>`<circle class="mdktje-wit mdktje-vlok" cx="${x}" cy="${y}" r="1.3"/>`).join('')}</g>`,
 ballon:'<g class="mdktje-ballon"><path class="mdktje-lijn mdktje-fijn" d="M-3 34C-4.8 28 -1.2 24 -3 17"/><ellipse class="mdktje-rood" cx="-3" cy="8.6" rx="6.2" ry="7.6"/><path class="mdktje-rood" d="M-4.4 15.8h2.8l-1.4 2.2Z"/></g>',
 kaars:'<g transform="translate(-6 46)"><rect class="mdktje-wit" x="-2.7" y="-7" width="5.4" height="19.5" rx="1.2"/><path class="mdktje-inkt" d="M0 -7v-2.2"/><g transform="translate(0 -14.2)"><g class="mdktje-vlam"><path class="mdktje-licht" d="M0 -3.4C2 -.6 3.2 .6 3.2 2.7A3.2 3.2 0 0 1 -3.2 2.7C-3.2 1.5 -2.5 .9 -1.9 -.1C-1.2 .7 -.5 -.8 0 -3.4Z"/></g></g></g>',
 klaproos:'<g transform="translate(-7 44)"><path class="mdktje-s-groen" d="M0 14.5C-.9 9.4 .9 6.4 0 2.4"/><circle class="mdktje-rood" cx="0" cy="-1.6" r="4.6"/><circle class="mdktje-donker" cx="0" cy="-1.6" r="1.5"/></g>',
 meiklokje:'<g transform="translate(-8 44)"><path class="mdktje-s-groen" d="M0 14.5C0 6.5 .8 1.5 4 -2.8"/><path class="mdktje-groen" d="M0 14.5C-4.8 9.4 -5 3.4 -2 -1.4C-.6 3.4 .2 8.6 0 14.5Z"/><circle class="mdktje-wit" cx="2.4" cy="3.6" r="1.7"/><circle class="mdktje-wit" cx="4.2" cy=".4" r="1.6"/><circle class="mdktje-wit" cx="5.4" cy="-2.8" r="1.4"/></g>',
 paasei:'<g transform="translate(-6 52.6)"><ellipse class="mdktje-wit" cx="0" cy="0" rx="4.4" ry="5.8"/><path class="mdktje-s-rood" d="M-4 -1l2 1.9l2 -1.9l2 1.9l2 -1.9"/><path class="mdktje-s-groen" d="M-3.4 2.9h6.8"/></g>',
 vlag:'<g transform="translate(-4 27)"><path class="mdktje-lijn" d="M0 31.5V0"/><g class="mdktje-wapper"><rect class="mdktje-donker" x="-13.4" y=".5" width="4.3" height="8.8"/><rect class="mdktje-geel" x="-9.2" y=".5" width="4.3" height="8.8"/><rect class="mdktje-rood" x="-5" y=".5" width="4.3" height="8.8"/><rect class="mdktje-kader" x="-13.4" y=".5" width="12.7" height="8.8"/></g></g>',
};

const been=(i,b)=>`<g class="mdktje-been mdktje-been--${i?'r':'l'}${b?` mdktje-b-${b}`:''}"><path d="${BENEN[i]}"/></g>`;
// Wat de benen doen als er niets opgegeven is: ze volgen de beweging van het lijf.
const BENEN_BIJ={spring:'spring',hup:'hup',wieg:'dans',praat:'tik',veer:'tik',trots:'tik',teen:'teen',schommel:'dans',draaf:'stap',bob:'tik'};
const STIL_HOUDING=['strek','knikkebol','plat','buig','druk','squat','duik','zucht','neig','zweef','tril'];
const svg=binnen=>`<svg viewBox="0 0 64 64" focusable="false">${binnen}</svg>`;
function lagen(a){
 const {lijf='adem',ogen='open',armL={},armR={},op=[],los=[]}=a;
 const houding=a.houding===undefined?(STIL_HOUDING.includes(lijf)?'':'deins'):a.houding,benen=a.benen===undefined?(BENEN_BIJ[lijf]||''):a.benen;
 return {lijf,ogen,armL,armR,op,los,houding,benen};
}
// Wat hij vandaag draagt (een feestdag), bij deze stand. Staat er al iets op zijn hoofd of verschijnt er iets
// boven zijn hoofd (een vinkje, een lampje), dan gaat de hoed even af; de zonnebril blijft op.
const HOOFD=['slaapmuts','feesthoed','stang','kerstmuts','mijter','heksenhoed','kroon','zweetband','koptelefoon','springtouw'],BOVEN_HOOFD=['vinkje','vlam','bolletjes','wifi','vraagteken','lamp','zzz','uitroep','sterplop','ring','roos','vlammen','tekstballon','tandwiel','ballen','strandbal'];
// Armen die boven het hoofd samenkomen (klappen, een O, een hart): dan gaat de hoed ook even af.
const ARM_BOVEN=['klap','boven','lus'];
function vandaagAan(l,draagt){
 if(!draagt)return {op:[],los:[]};
 const bezet=l.op.some(n=>HOOFD.includes(n))||l.los.some(n=>BOVEN_HOOFD.includes(n))||ARM_BOVEN.includes(l.armL?.houding)||ARM_BOVEN.includes(l.armR?.houding)||l.houding==='salto';
 return {
  op:(draagt.op||[]).filter(n=>Object.hasOwn(OP_LIJF,n)&&!l.op.includes(n)&&(n==='zonnebril'||!bezet)),
  los:(draagt.los||[]).filter(n=>Object.hasOwn(LOS,n)&&!l.los.includes(n)),
 };
}
const vastOp=namen=>namen.length?`<g class="mdktje-op mdktje-draagt">${namen.map(n=>OP_LIJF[n]).join('')}</g>`:'';
const vastLos=namen=>namen.length?`<g class="mdktje-vast">${namen.map(n=>LOS[n]).join('')}</g>`:'';
// Eén stand als SVG. `a` = {lijf, ogen, armL, armR, op:[...], los:[...], houding, benen}; `draagt` = {op, los} van de feestdag.
function standSvg(a={},draagt=null){
 const l=lagen(a),{lijf,ogen,armL,armR,op,los,houding,benen}=l,aan=vandaagAan(l,draagt);
 return svg(`<g class="mdktje-houding${houding?` mdktje-h-${houding}`:''}"><g class="mdktje-lijf mdktje-l-${lijf}"><g class="mdktje-vel">${been(0,benen)}${been(1,benen)}<path d="${LIJF}"/></g>${aan.op.includes('zonnebril')?'':`<g class="mdktje-ogen mdktje-o-${ogen}">${OGEN[ogen]||OOG}</g>`}${arm('L',armL)}${arm('R',armR)}${op.length?`<g class="mdktje-op mdktje-kom">${op.map(n=>OP_LIJF[n]).join('')}</g>`:''}${vastOp(aan.op)}</g></g>${vastLos(aan.los)}${los.length?`<g class="mdktje-los mdktje-kom">${los.map(n=>LOS[n]).join('')}</g>`:''}`);
}
// De overgang tussen twee standen (ongeveer een halve seconde): de dingen van de oude stand krimpen weg, de armen
// draaien naar hun nieuwe houding, het lijf zakt even door en veert terug, de ogen knipperen. Wat hij de hele dag
// draagt, blijft staan als het bij beide standen past.
const LIJF_STAND={plat:'scale(1.12,.72)',spring:'scale(1.06,.9)',druk:'scale(1.05,.9)'};
function overgangSvg(van={},naar={},draagt=null){
 const v=lagen(van),n=lagen(naar),aanV=vandaagAan(v,draagt),aanN=vandaagAan(n,draagt);
 const aan={op:aanV.op.filter(x=>aanN.op.includes(x)),los:aanV.los.filter(x=>aanN.los.includes(x))};
 // Van of naar het podium stapt hij af of op, zodat hij niet verspringt.
 const houding=v.houding==='lig'&&n.houding!=='lig'?' mdktje-h-t-op':n.houding==='lig'&&v.houding!=='lig'?' mdktje-h-t-lig':v.houding==='lig'?' mdktje-h-lig':v.houding==='podium'&&n.houding!=='podium'?' mdktje-h-t-af':n.houding==='podium'&&v.houding!=='podium'?' mdktje-h-t-opstap':v.houding==='podium'?' mdktje-h-podium':'';
 return svg(`<g class="mdktje-houding${houding}"><g class="mdktje-lijf mdktje-l-t" style="--van:${LIJF_STAND[v.lijf]||'scale(1,1)'};--naar:${LIJF_STAND[n.lijf]||'scale(1,1)'}"><g class="mdktje-vel">${been(0,'')}${been(1,'')}<path d="${LIJF}"/></g>${aan.op.includes('zonnebril')?'':`<g class="mdktje-ogen mdktje-o-knijp">${OOG}</g>`}${armOvergang('L',v.armL,n.armL)}${armOvergang('R',v.armR,n.armR)}${v.op.length?`<g class="mdktje-op mdktje-weg">${v.op.map(x=>OP_LIJF[x]).join('')}</g>`:''}${vastOp(aan.op)}</g></g>${vastLos(aan.los)}${v.los.length?`<g class="mdktje-los mdktje-weg">${v.los.map(x=>LOS[x]).join('')}</g>`:''}`);
}

const maat=grootte=>Math.min(160,Math.max(16,Math.round(Number(grootte)||40)));
const nette=klasse=>String(klasse).replace(/[^a-zA-Z0-9_ -]/g,'');
// Een stilstaande stand (zonder regelaar): voor de kleine figuurtjes bij elk antwoord.
export function mdktjeHtml({grootte=40,stand='kalm',klasse='',draagt=null}={}){
 const naam=isStand(stand)?stand:'kalm',extra=nette(klasse);
 return `<span class="mdktje${extra?` ${extra}`:''}" style="--mdktje:${maat(grootte)}px" data-stand="${naam}" aria-hidden="true">${standSvg(STANDEN[naam].a,draagt)}</span>`;
}

// De volgorde van een figuur dat beweegt, los van de pagina zodat ze te testen is.
//  toon(html,stand,fase,scenario)  zet het beeld; fase is 'stand' of 'overgang'; scenario is wat er gevraagd
//                        werd ('record'), stand is de uitwerking die speelt ('record-stang')
//  wacht(ms)             een belofte die na ms klaar is
//  stil                  minder beweging: alleen het stilstaande beeld van de basis, geen overgangen en geen lus
//  leeft()               false zodra het figuur uit de pagina is: dan stopt de lus
//  zichtbaar()           false als de pagina niet in beeld is: dan slaat hij een tussendoortje over
//  kies(scenario,lijst)  welke uitwerking van een scenario nu speelt; standaard om de beurt, te beginnen bij de eerste
//  draagt                {op, los}: wat hij vandaag draagt of bij zich heeft (een feestdag)
export function maakVolgorde({toon,wacht,stil=false,willekeurig=Math.random,leeft=()=>true,zichtbaar=()=>true,basis='rust',tussendoor=true,kies=null,draagt=null}={}){
 const tellers={},omDeBeurt=(naam,lijst)=>{tellers[naam]=((tellers[naam]??-1)+1)%lijst.length;return lijst[tellers[naam]];};
 const standVan=naam=>{const lijst=variantenVan(naam);if(lijst.length<2)return lijst[0];const keuze=(kies||omDeBeurt)(naam,lijst);return lijst.includes(keuze)?keuze:lijst[0];};
 // De rust heeft twee uitwerkingen. Een figuur kiest er één, de eerste keer dat het in rust gaat, en houdt die
 // vast: zo verandert zijn rust niet midden in een bezoek, maar wel van het ene bezoek op het andere.
 let rustStand=null;
 const basisStandVan=naam=>naam==='rust'?(rustStand??=standVan('rust')):standVan(naam);
 let basisNaam=isBasis(basis)?basis:'rust',basisStand=basisStandVan(basisNaam),getoond=null,beurt=0,gestopt=false,vorige=-1;
 const zet=(stand,scenario)=>{getoond={naam:stand,fase:'stand'};toon(standSvg(STANDEN[stand].a,draagt),stand,'stand',scenario);};
 // Van wat er nu staat naar een andere stand, met een overgang van ongeveer een halve seconde.
 async function ga(stand,scenario,mijn){
  if(getoond?.naam===stand){if(getoond.fase!=='stand')zet(stand,scenario);return true;}
  const van=getoond.naam;getoond={naam:stand,fase:'overgang'};toon(overgangSvg(STANDEN[van].a,STANDEN[stand].a,draagt),stand,'overgang',scenario);
  await wacht(OVERGANG_MS);if(mijn!==beurt)return false;
  zet(stand,scenario);return true;
 }
 // Terug naar de basis. Is dat de rust, dan volgt om de paar seconden een willekeurig tussendoortje.
 async function rust(mijn){
  if(!(await ga(basisStand,basisNaam,mijn)))return;
  while(mijn===beurt&&!gestopt&&tussendoor&&basisNaam==='rust'){
   await wacht(TUSSEN_WACHT.min+willekeurig()*TUSSEN_WACHT.extra);if(mijn!==beurt)return;
   if(!leeft()){gestopt=true;return;}
   if(!zichtbaar())continue;
   // Nooit twee keer hetzelfde na elkaar: valt het lot op het vorige, dan neemt hij het volgende.
   let i=Math.floor(willekeurig()*TUSSENDOOR.length)%TUSSENDOOR.length;if(i===vorige)i=(i+1)%TUSSENDOOR.length;vorige=i;
   const naam=TUSSENDOOR[i];
   if(!(await ga(naam,naam,mijn)))return;
   await wacht(STANDEN[naam].duur);if(mijn!==beurt)return;
   if(!(await ga(basisStand,basisNaam,mijn)))return;
  }
 }
 const wisselBasis=naam=>{basisNaam=naam;basisStand=basisStandVan(naam);};
 // Eén animatie spelen en daarna terug naar de basis. Geeft true als ze helemaal gespeeld is. Met `basis` wisselt
 // de basis mee, zonder er eerst naartoe te gaan: van nadenken rechtstreeks naar het antwoord, en dan naar de rust.
 async function speel(naam,{basis:nieuw}={}){
  if(gestopt)return false;
  if(nieuw!==undefined&&isBasis(nieuw)&&nieuw!==basisNaam){if(stil||!isStand(naam)){zetBasis(nieuw);return false;}wisselBasis(nieuw);}
  if(stil||!isStand(naam))return false;
  const mijn=++beurt,stand=standVan(naam);
  if(!(await ga(stand,naam,mijn)))return false;
  await wacht(STANDEN[stand].duur||0);if(mijn!==beurt)return false;
  if(!(await ga(basisStand,basisNaam,mijn)))return false;
  rust(mijn);return true;
 }
 // De basis wisselen (bijvoorbeeld: hij denkt na zolang een antwoord onderweg is). Een andere basis breekt af
 // wat er speelt; dezelfde basis nog eens zetten doet niets, zodat een lopende animatie mag uitspelen.
 function zetBasis(naam){
  const nieuw=isBasis(naam)?naam:'rust';
  if(gestopt||nieuw===basisNaam)return;
  wisselBasis(nieuw);
  if(stil){zet(basisStand,basisNaam);return;}
  rust(++beurt);
 }
 function stop(){gestopt=true;beurt++;}
 zet(basisStand,basisNaam);
 if(!stil)rust(beurt);
 return {speel,zetBasis,stop,get basis(){return basisNaam;},get stand(){return getoond.naam;}};
}

// De uitwerkingen van een scenario komen om de beurt, en dat wordt in deze browser onthouden: wie de app morgen
// opent, ziet de volgende. De sleutel begint met mdk2-, dus uitloggen wist ze mee.
export const BEURT_SLEUTEL='mdk2-mdktje-beurt';
export function volgendeBeurt(bewaard,naam,aantal){
 let beurten={};
 try{const gelezen=typeof bewaard==='string'?JSON.parse(bewaard):bewaard;if(gelezen&&typeof gelezen==='object'&&!Array.isArray(gelezen))beurten=gelezen;}catch{beurten={};}
 const vorig=beurten[naam],index=Number.isInteger(vorig)&&vorig>=0?(vorig+1)%aantal:0;
 return {index,bewaar:JSON.stringify({...beurten,[naam]:index})};
}

// Een figuur in de pagina dat van stand wisselt. Op het element staan data-scenario (wat er gevraagd is),
// data-stand (de uitwerking die speelt), data-fase en, op een feestdag, data-feest. `feest` zet de feestdag zelf
// (voor tests); null zet hem uit.
export function mdktjeSpeler({grootte=40,basis='rust',klasse='',tussendoor=true,feest}={}){
 const element=document.createElement('span'),extra=nette(klasse);
 element.className=`mdktje${extra?` ${extra}`:''}`;element.style.setProperty('--mdktje',`${maat(grootte)}px`);element.setAttribute('aria-hidden','true');
 const stil=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;
 const dag=feest===undefined?feestdagOp(lokaleDag()):feest;
 if(dag?.sleutel)element.dataset.feest=dag.sleutel;
 const kies=(naam,lijst)=>{
  let bewaard=null;try{bewaard=localStorage.getItem(BEURT_SLEUTEL);}catch{/* zonder opslag begint hij telkens bij de eerste */}
  const {index,bewaar}=volgendeBeurt(bewaard,naam,lijst.length);
  try{localStorage.setItem(BEURT_SLEUTEL,bewaar);}catch{/* dan onthoudt hij het niet */}
  return lijst[index];
 };
 const volgorde=maakVolgorde({
  toon:(html,stand,fase,scenario)=>{element.innerHTML=html;element.dataset.stand=stand;element.dataset.fase=fase;element.dataset.scenario=scenario;},
  wacht:ms=>new Promise(klaar=>setTimeout(klaar,ms)),
  stil,leeft:()=>element.isConnected,zichtbaar:()=>document.hidden!==true,basis,kies,
  // Op een dag van herdenken geen tussendoortjes.
  tussendoor:tussendoor&&dag?.rustig!==true,draagt:dag?{op:dag.op||[],los:dag.los||[]}:null,
 });
 return {element,speel:volgorde.speel,zetBasis:volgorde.zetBasis,stop:volgorde.stop};
}
