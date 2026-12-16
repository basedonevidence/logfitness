// Het materiaal bij de eigen oefenfiguren: halters, kettlebells, banken, kabels, ballen, een slee ...
// Elke functie geeft onderdelen voor het tafereel terug (zie teken.mjs). Maten in centimeters.
//
// Van opzij staat een halterstang haaks op het beeld: je ziet alleen de schijf. Die ligt voor het lichaam (de schijf
// aan deze kant) maar achter de arm vooraan, zodat de hand zichtbaar op de stang ligt. Zo wilde Maxime het (2/12/2026):
// "het gewicht zit telkens achter de persoon". Tot dan lag de schijf achter het figuur.
import {cirkel,ovaal,capsule,rechthoek,balk,glad,gladLijn,stap,hoek,tussen,naast,lokaal,boogLijn,afstand} from './meetkunde.mjs';

const ACHTER=4,TUSSEN=45,VOOR=56;
const kring=(c,r)=>{const p=cirkel(c,r);return [...p,p[0]];};
const vlak=(vormen,diepte,binnen)=>({soort:'vlak',vormen,diepte,...(binnen?{binnen}:{})});
const draad=(lijnen,diepte,dun=false)=>({soort:'draad',lijnen,diepte,...(dun?{dun:true}:{})});

// --- gewichten ---------------------------------------------------------------------------------------------------
// Halterschijf van opzij, op de plaats van de stang.
export const schijf=(p,r=20,diepte=TUSSEN)=>[vlak([cirkel(p,r)],diepte,[kring(p,r*0.36),kring(p,2.3)])];
// Halter van voren: de stang met aan elk eind een schijf op haar kant.
export function halterVoor(c,{lengte=172,r=20,diepte=TUSSEN,schijven=1}={}){
 const x0=c[0]-lengte/2,x1=c[0]+lengte/2,uit=[draad([[[x0,c[1]],[x1,c[1]]]],diepte)];
 const platen=[];
 for(let i=0;i<schijven;i++)for(const kant of [-1,1])platen.push(rechthoek([c[0]+kant*(lengte/2-13-i*7),c[1]],5.2,2*(r-i*3),0,1.8));
 uit.push(vlak(platen,diepte+0.1));
 return uit;
}
// Dumbbell met de kop naar de kijker: een ronde kop voor de vuist.
export const dumbbellKop=(p,{r=7.4,diepte=VOOR}={})=>[vlak([cirkel(p,r)],diepte,[kring(p,2.2)])];
// Dumbbell in het vlak van het beeld: twee koppen aan weerszijden van de vuist. richting = hoe de greep ligt.
export function dumbbell(p,richting=0,{diepte=TUSSEN,kop=[6.2,11],uit=7.6}={}){
 return [vlak([rechthoek(stap(p,richting,uit),kop[0],kop[1],richting,1.8),rechthoek(stap(p,richting,-uit),kop[0],kop[1],richting,1.8),balk(stap(p,richting,-uit),stap(p,richting,uit),2.4)],diepte)];
}
// Kettlebell aan zijn greep. naar = de richting van de greep naar de bol (-90 = hij hangt).
// Tegen de onderarm (aan de schouder of boven het hoofd) ligt de bol naast de arm: h = richting van de onderarm,
// buiten = +1 of -1, de kant waar de bol ligt.
export const kettlebellOpArm=(p,h,buiten=1,diepte=VOOR)=>kettlebell(p,h+180+buiten*30,{diepte});
export function kettlebell(p,naar=-90,{diepte=TUSSEN,r=9.6}={}){
 const c=stap(p,naar,r+5.6),terug=naar+180;
 const hoorn=z=>capsule(lokaal(c,terug,r*0.72,z*4.8),lokaal(p,terug,0,z*3.9),1.7);
 return [vlak([cirkel(c,r),hoorn(1),hoorn(-1),capsule(lokaal(p,terug,0,3.9),lokaal(p,terug,0,-3.9),1.7)],diepte,[kring(c,r*0.44)])];
}
// Een losse schijf naar de kijker toe (een schijf die je vasthoudt of die op de grond ligt).
export const plaat=(c,r=16,diepte=TUSSEN)=>[vlak([cirkel(c,r)],diepte,[kring(c,r*0.3)])];
export const plaatOpKant=(c,r=16,draai=0,diepte=TUSSEN)=>[vlak([rechthoek(c,2*r,4.6,draai,2)],diepte)];
export const bal=(c,r=32,diepte=2)=>[vlak([cirkel(c,r)],diepte,[boogLijn([c[0],c[1]+r*1.5],r*1.62,250,290,5)])];
export const medbal=(c,r=11.5,diepte=VOOR)=>[vlak([cirkel(c,r)],diepte,[boogLijn([c[0]-r*1.3,c[1]],r*1.45,-28,28,6),boogLijn([c[0]+r*1.3,c[1]],r*1.45,152,208,6)])];
export const steen=(c,r=24,diepte=VOOR)=>[vlak([cirkel(c,r)],diepte,[boogLijn(c,r*0.62,200,250,6),boogLijn(c,r*0.45,20,70,6)])];
export const vat=(c,{b=42,h=60,draai=0,diepte=VOOR}={})=>[vlak([rechthoek(c,b,h,draai,7)],diepte,[[lokaal(c,draai,-b/2,h*0.25),lokaal(c,draai,b/2,h*0.25)],[lokaal(c,draai,-b/2,-h*0.25),lokaal(c,draai,b/2,-h*0.25)]])];
export const zandzak=(c,{rx=31,ry=17,draai=0,diepte=VOOR}={})=>[vlak([ovaal(c,rx,ry,draai)],diepte,[[lokaal(c,draai,-rx*0.55,ry*0.5),lokaal(c,draai,rx*0.55,ry*0.5)]])];
// Boomstam (log) met de kop naar de kijker.
export const stam=(p,r=15,diepte=ACHTER)=>[vlak([cirkel(p,r)],diepte,[kring(p,r*0.6)])];
export const bandStaand=(c,r=58,diepte=2)=>[vlak([cirkel(c,r)],diepte,[kring(c,r*0.56)])];
export const bandLiggend=(c,{b=118,h=34,diepte=2}={})=>[vlak([rechthoek(c,b,h,0,15)],diepte,[[[c[0]-b*0.3,c[1]],[c[0]+b*0.3,c[1]]]])];

// --- lijnen: stangen, kabels, banden, kettingen --------------------------------------------------------------------
export const stang=(a,b,diepte=TUSSEN)=>[draad([[a,b]],diepte)];
export const kabel=(a,b,diepte=3)=>[draad([[a,b]],diepte,true)];
export const elastiek=(punten,diepte=3)=>[draad([punten],diepte)];
export function ketting(a,b,diepte=3){
 const n=Math.max(2,Math.round(afstand(a,b)/4.6)),h=hoek(a,b),vormen=[];
 for(let i=0;i<=n;i++)vormen.push(ovaal(tussen(a,b,i/n),2.5,1.5,h+(i%2?90:0),14));
 return [vlak(vormen,diepte)];
}
export const grond=(x0,x1,y=-0.6)=>[draad([[[x0,y],[x1,y]]],1,true)];
export const muur=(x,y0=0,y1=205)=>[draad([[[x,y0],[x,y1]]],1)];
export const touw=(x,y0,y1,diepte=TUSSEN)=>{
 const ribbels=[];for(let y=y0+6;y<y1-3;y+=9)ribbels.push([[x-2.3,y],[x+2.3,y+4]]);
 return [vlak([rechthoek([x,(y0+y1)/2],4.8,y1-y0,0,2)],diepte,ribbels)];
};

// --- banken, kisten, toestellen -----------------------------------------------------------------------------------
export function bank({x=0,lengte=122,hoogte=44,dik=7,diepte=2}={}){
 const poot=px=>rechthoek([px,(hoogte-dik)/2],4.2,hoogte-dik,0,0.5),voet=px=>rechthoek([px,1.6],20,3.2,0,1.2);
 const a=x-lengte*0.34,b=x+lengte*0.34;
 return [vlak([poot(a),poot(b),voet(a),voet(b)],diepte),vlak([rechthoek([x,hoogte-dik/2],lengte,dik,0,2.6)],diepte+0.2)];
}
// Schuine bank: de rugleuning vertrekt bij het scharnier en loopt in `richting` (120 = wat achterover, 150 = ver
// achterover; 60 of 30 = voorover, om er met de borst tegen te liggen). De zitting wijst de andere kant op.
export function schuineBank({scharnier=[0,44],richting=120,lang=86,zit=34,dik=7,diepte=2,zitting=true}={}){
 const top=stap(scharnier,richting,lang),naarVoor=richting>90?1:-1;
 const vormen=[rechthoek([scharnier[0]-naarVoor*8,scharnier[1]/2-2],4.2,scharnier[1]-4,0,0.5),rechthoek([scharnier[0]+naarVoor*6,1.6],64,3.2,0,1.2)];
 // een steun onder de leuning
 const steun=tussen(scharnier,top,0.6);vormen.push(balk([scharnier[0]-naarVoor*30,2.5],[steun[0],steun[1]-2],3.6));
 const kussens=[balk(scharnier,top,dik,2.6)];
 if(zitting)kussens.push(balk(stap(scharnier,0,naarVoor*2),stap(scharnier,naarVoor>0?4:176,zit),dik,2.6));
 return [vlak(vormen,diepte),vlak(kussens,diepte+0.2)];
}
export const kist=(x0,x1,h,diepte=2,y0=0)=>[vlak([rechthoek([(x0+x1)/2,y0+h/2],x1-x0,h,0,1.5)],diepte)];
export const paal=(x,h=215,b=5,diepte=1)=>[vlak([rechthoek([x,h/2],b,h,0,1.2)],diepte)];
// Kabeltoren van opzij: een kolom met een gewichtenstapel en een katrol op de gevraagde hoogte.
export function toren(x,{hoog=215,breed=18,katrol=null,kant=-1,diepte=1}={}){
 const lijnen=[];for(let y=18;y<=70;y+=7.5)lijnen.push([[x-breed/2+3,y],[x+breed/2-3,y]]);
 const uit=[vlak([rechthoek([x,hoog/2],breed,hoog,0,2.5),rechthoek([x,2],breed+22,4,0,1.5)],diepte,lijnen)];
 if(katrol!==null)uit.push(vlak([cirkel([x+kant*(breed/2+3.4),katrol],3.4)],diepte+0.2));
 return uit;
}
export const katrolPunt=(x,y,kant=-1,breed=18)=>[x+kant*(breed/2+3.4),y];
// Rekstok: van voren een stang, van opzij een doorsnede.
export const rekstok=(y,x0,x1,diepte=TUSSEN)=>[draad([[[x0,y],[x1,y]]],diepte)];
export const rekstokKop=(p,diepte=ACHTER)=>[vlak([cirkel(p,2.6)],diepte)];
// Brug (parallelle stangen) van opzij: één ligger op twee palen.
export const brug=(x0,x1,y,diepte=ACHTER)=>[vlak([rechthoek([x0+4,y/2],4.4,y,0,1),rechthoek([x1-4,y/2],4.4,y,0,1),rechthoek([(x0+x1)/2,y],x1-x0,4.4,0,2)],diepte)];
// Smith-machine van opzij: de geleiding waar de stang in loopt.
export const smith=(x,{hoog=218,diepte=1}={})=>[draad([[[x-2.6,0],[x-2.6,hoog]],[[x+2.6,0],[x+2.6,hoog]]],diepte,true),vlak([rechthoek([x,2],60,4,0,1.5)],diepte)];
// Rek met pinnen op een hoogte.
export const rek=(x,{hoog=215,pin=null,diepte=1,kant=1}={})=>[vlak([rechthoek([x,hoog/2],5,hoog,0,1),...(pin===null?[]:[rechthoek([x+kant*14,pin],28,3.4,0,1.2)])],diepte)];
export function slee(x,{diepte=2,platen=2}={}){
 const vormen=[rechthoek([x,3.4],66,6.8,0,3),rechthoek([x,26],4.6,40,0,1)];
 for(let i=0;i<platen;i++)vormen.push(rechthoek([x,10+i*6.4],40-i*5,5.4,0,2));
 return [vlak(vormen,diepte)];
}
export const kegel=(x,h=30,diepte=2)=>[vlak([[[x-10,0],[x+10,0],[x+2.4,h],[x-2.4,h]]],diepte)];
export const horde=(x,h=46,diepte=2)=>[vlak([rechthoek([x,h/2],3.2,h,0,0.8),rechthoek([x,1.4],26,2.8,0,1),rechthoek([x,h],8,4,0,1.4)],diepte)];
export const trap=(x,{treden=4,b=30,h=18,diepte=1}={})=>{const p=[[x,0]];for(let i=0;i<treden;i++){p.push([x+i*b,(i+1)*h],[x+(i+1)*b,(i+1)*h]);}return [draad([p],diepte)];};
export const bokszak=(c,{b=36,h=100,diepte=2,top=235}={})=>[draad([[[c[0],c[1]+h/2],[c[0],top]]],diepte,true),vlak([rechthoek(c,b,h,0,13)],diepte+0.1)];
export function moker(greep,kop,diepte=TUSSEN){
 return [draad([[greep,kop]],diepte),vlak([rechthoek(kop,9,18,hoek(greep,kop),1.6)],diepte+0.1)];
}
// Een stoel of zitje met een rugleuning.
export function zitje({zit=[0,46],breed=40,rug=null,diepte=2,poot=true}={}){
 const vormen=[rechthoek([zit[0],zit[1]-3.5],breed,7,0,2.6)];
 if(rug!==null)vormen.push(balk([zit[0]-breed/2+2,zit[1]-2],stap([zit[0]-breed/2+2,zit[1]-2],rug,62),7,2.6));
 const onder=poot?[rechthoek([zit[0],(zit[1]-7)/2],5,zit[1]-7,0,0.5),rechthoek([zit[0],1.6],breed+12,3.2,0,1.2)]:[];
 return [vlak(onder,diepte),vlak(vormen,diepte+0.2)];
}
export const rol=(c,r=5.4,diepte=TUSSEN)=>[vlak([cirkel(c,r)],diepte)];
export const kussen=(a,b,dik=8,diepte=2)=>[vlak([balk(a,b,dik,3)],diepte)];
export const ring=(p,{top=240,diepte=ACHTER}={})=>[draad([[[p[0],p[1]+7],[p[0],top]]],diepte,true),vlak([cirkel(p,8.2)],diepte+0.1,[kring(p,5)])];
export {vlak,draad,kring,ACHTER,TUSSEN,VOOR};
