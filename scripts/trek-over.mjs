// Trekt een beeld van inkt (wit op zwart, in grijswaarden) over tot gesloten omtrekken: de padgegevens van een
// lijntekening. Gebruikt door scripts/maak-eigen-oefenbeelden.mjs, dat een bestaande tekening bewerkt (een toestel
// weghalen, een schijf erbij tekenen) en het resultaat weer als pad nodig heeft.
//
// Werkwijze: de grens tussen inkt en achtergrond wordt per vakje van vier beeldpunten gezocht en tussen de
// beeldpunten in gelegd naar hun grijswaarde (marching squares), zodat de omtrek fijner is dan het raster. De
// stukjes worden aaneengeregen tot gesloten lussen en dan uitgedund: punten die minder dan de tolerantie van de
// lijn afwijken, vallen weg. Buitenranden en gaten zijn allebei een lus; met fill-rule evenodd tekent dat juist.

// Lussen in rastercoördinaten (het midden van beeldpunt i ligt op i + 0,5). Elke lus is een lijst [x, y].
export function omtrekken(data,breedte,hoogte,drempel=128){
 // Een rand van achtergrond rondom, zodat elke omtrek sluit.
 const W=breedte+2,H=hoogte+2,v=new Uint8Array(W*H);
 for(let j=0;j<hoogte;j++)v.set(data.subarray(j*breedte,(j+1)*breedte),(j+1)*W+1);
 const in_=k=>v[k]>=drempel;
 // Een snijpunt ligt op een rasterlijn: horizontaal (tussen (i,j) en (i+1,j)) of verticaal (tussen (i,j) en (i,j+1)).
 const sleutelH=(i,j)=>(j*W+i)*2,sleutelV=(i,j)=>(j*W+i)*2+1;
 const tussen=(a,b)=>{const d=b-a;return d===0?0.5:Math.min(1,Math.max(0,(drempel-a)/d));};
 const punt=sleutel=>{
  const k=sleutel>>1,i=k%W,j=(k-i)/W;
  if(sleutel&1)return [i,j+tussen(v[k],v[k+W])];
  return [i+tussen(v[k],v[k+1]),j];
 };
 const stukken=[];           // paren van sleutels
 const buren=new Map();      // sleutel -> de (hoogstens twee) stukken die er eindigen
 const voeg=(a,b)=>{const n=stukken.length/2;stukken.push(a,b);for(const s of [a,b]){const l=buren.get(s);if(l)l.push(n);else buren.set(s,[n]);}};
 for(let j=0;j<H-1;j++)for(let i=0;i<W-1;i++){
  const k=j*W+i,geval=(in_(k)?8:0)|(in_(k+1)?4:0)|(in_(k+W+1)?2:0)|(in_(k+W)?1:0);
  if(geval===0||geval===15)continue;
  const boven=sleutelH(i,j),onder=sleutelH(i,j+1),links=sleutelV(i,j),rechts=sleutelV(i+1,j);
  switch(geval){
   case 1:case 14:voeg(links,onder);break;
   case 2:case 13:voeg(onder,rechts);break;
   case 3:case 12:voeg(links,rechts);break;
   case 4:case 11:voeg(boven,rechts);break;
   case 6:case 9:voeg(boven,onder);break;
   case 7:case 8:voeg(links,boven);break;
   // Twee hoeken schuin tegenover elkaar: het midden beslist of ze samenhangen.
   case 5:if((v[k]+v[k+1]+v[k+W]+v[k+W+1])/4>=drempel){voeg(links,boven);voeg(onder,rechts);}else{voeg(boven,rechts);voeg(links,onder);}break;
   case 10:if((v[k]+v[k+1]+v[k+W]+v[k+W+1])/4>=drempel){voeg(boven,rechts);voeg(links,onder);}else{voeg(links,boven);voeg(onder,rechts);}break;
  }
 }
 const gezien=new Uint8Array(stukken.length/2),lussen=[];
 for(let start=0;start<gezien.length;start++){
  if(gezien[start])continue;
  const lus=[];let stuk=start,vanaf=stukken[start*2];
  for(;;){
   gezien[stuk]=1;
   const naar=stukken[stuk*2]===vanaf?stukken[stuk*2+1]:stukken[stuk*2];
   lus.push(punt(vanaf));
   const volgende=buren.get(naar).find(n=>n!==stuk&&!gezien[n]);
   if(volgende===undefined)break;
   vanaf=naar;stuk=volgende;
  }
  // Rasterpunt i van het vergrote raster is beeldpunt i - 1, en het midden daarvan ligt op i - 0,5.
  if(lus.length>=3)lussen.push(lus.map(([x,y])=>[x-0.5,y-0.5]));
 }
 return lussen;
}

export function oppervlak(lus){
 let som=0;
 for(let i=0;i<lus.length;i++){const [x1,y1]=lus[i],[x2,y2]=lus[(i+1)%lus.length];som+=x1*y2-x2*y1;}
 return som/2;
}

// Dunt een open lijn uit (Ramer-Douglas-Peucker), zonder recursie: een lus kan tienduizenden punten tellen.
function dunLijn(punten,tolerantie){
 const n=punten.length,houd=new Uint8Array(n);houd[0]=houd[n-1]=1;
 const stapel=[[0,n-1]],t2=tolerantie*tolerantie;
 while(stapel.length){
  const [a,b]=stapel.pop();if(b-a<2)continue;
  const [ax,ay]=punten[a],[bx,by]=punten[b],dx=bx-ax,dy=by-ay,len2=dx*dx+dy*dy;
  let verst=-1,grootste=t2;
  for(let i=a+1;i<b;i++){
   const [px,py]=punten[i];let d2;
   if(len2===0)d2=(px-ax)**2+(py-ay)**2;
   else{const t=Math.min(1,Math.max(0,((px-ax)*dx+(py-ay)*dy)/len2));d2=(px-ax-t*dx)**2+(py-ay-t*dy)**2;}
   if(d2>grootste){grootste=d2;verst=i;}
  }
  if(verst>=0){houd[verst]=1;stapel.push([a,verst],[verst,b]);}
 }
 return punten.filter((_,i)=>houd[i]);
}
// Dunt een gesloten lus uit: twee ankerpunten ver van elkaar, de twee helften apart.
export function dunLus(lus,tolerantie){
 if(lus.length<5)return lus;
 let ver=0,grootste=-1;
 for(let i=1;i<lus.length;i++){const d=(lus[i][0]-lus[0][0])**2+(lus[i][1]-lus[0][1])**2;if(d>grootste){grootste=d;ver=i;}}
 const heen=dunLijn(lus.slice(0,ver+1),tolerantie),terug=dunLijn([...lus.slice(ver),lus[0]],tolerantie);
 return [...heen.slice(0,-1),...terug.slice(0,-1)];
}

// Van beeld naar lussen in tekeneenheden. schaal = beeldpunten per eenheid; tolerantie en kleinste in eenheden.
export function trekOver({data,breedte,hoogte,schaal,tolerantie=0.12,kleinste=0.5,drempel=128}){
 const uit=[];
 for(const lus of omtrekken(data,breedte,hoogte,drempel)){
  const dun=dunLus(lus,tolerantie*schaal).map(([x,y])=>[x/schaal,y/schaal]);
  if(dun.length>=3&&Math.abs(oppervlak(dun))>=kleinste)uit.push(dun);
 }
 // Vaste volgorde: van boven naar onder, dan van links naar rechts, zodat twee keer draaien hetzelfde bestand geeft.
 const hoek=lus=>lus.reduce((m,p)=>p[1]<m[1]||(p[1]===m[1]&&p[0]<m[0])?p:m);
 return uit.map(lus=>{const h=hoek(lus),i=lus.indexOf(h);return [...lus.slice(i),...lus.slice(0,i)];})
  .sort((a,b)=>a[0][1]-b[0][1]||a[0][0]-b[0][0]);
}

// Lussen als segmenten voor schrijfPad (scripts/svg-pad.mjs).
export function alsSegmenten(lussen){
 const seg=[];
 for(const lus of lussen){seg.push({c:'M',p:[...lus[0]]});for(let i=1;i<lus.length;i++)seg.push({c:'L',p:[...lus[i]]});seg.push({c:'Z'});}
 return seg;
}
