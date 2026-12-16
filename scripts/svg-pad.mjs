// Leest de d-tekst van een SVG-pad en schrijft hem compacter terug: relatieve opdrachten, één decimaal.
// Gebruikt door scripts/sync-oefenbeelden.mjs om de lijntekeningen klein genoeg te maken voor de app.
//
// Elke positie wordt eerst absoluut berekend en dan pas afgerond; de volgende stap vertrekt van de AFGERONDE
// positie. Zo stapelen afrondingsfouten zich niet op, ook niet in een pad van duizenden kleine stapjes.
const AANTAL={M:2,L:2,H:1,V:1,C:6,S:4,Q:4,T:2,A:7,Z:0};

// Geeft het pad terug als lijst van segmenten met absolute coördinaten: M, L, C, Q, A of Z.
// H en V worden L, S wordt C en T wordt Q (met het gespiegelde controlepunt uitgerekend).
export function leesPad(d){
 const s=String(d??''),n=s.length;let i=0;
 const wit=()=>{while(i<n&&' ,\n\t\r'.includes(s[i]))i++;};
 const getal=()=>{wit();const m=/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(s.slice(i,i+48));if(!m)throw new Error(`getal verwacht op positie ${i}`);i+=m[0].length;return Number(m[0]);};
 // Een boogvlag is één teken, 0 of 1, en mag zonder scheiding tegen het volgende getal staan.
 const vlag=()=>{wit();const c=s[i];if(c!=='0'&&c!=='1')throw new Error(`vlag verwacht op positie ${i}`);i++;return Number(c);};
 const uit=[];let cmd=null,x=0,y=0,sx=0,sy=0,cx=null,cy=null,qx=null,qy=null;
 for(;;){
  wit();if(i>=n)break;
  if(/[a-zA-Z]/.test(s[i])){cmd=s[i++];if(!(cmd.toUpperCase() in AANTAL))throw new Error(`onbekende opdracht ${cmd}`);}
  else if(!cmd||cmd.toUpperCase()==='Z')throw new Error(`opdracht verwacht op positie ${i}`);
  const rel=cmd===cmd.toLowerCase(),C=cmd.toUpperCase(),ox=rel?x:0,oy=rel?y:0;
  if(C==='Z'){uit.push({c:'Z'});x=sx;y=sy;cx=cy=qx=qy=null;continue;}
  if(C==='M'){x=ox+getal();y=oy+getal();sx=x;sy=y;uit.push({c:'M',p:[x,y]});cx=cy=qx=qy=null;cmd=rel?'l':'L';continue;}
  if(C==='L'){x=ox+getal();y=oy+getal();uit.push({c:'L',p:[x,y]});cx=cy=qx=qy=null;continue;}
  if(C==='H'){x=ox+getal();uit.push({c:'L',p:[x,y]});cx=cy=qx=qy=null;continue;}
  if(C==='V'){y=oy+getal();uit.push({c:'L',p:[x,y]});cx=cy=qx=qy=null;continue;}
  if(C==='C'||C==='S'){
   let x1,y1;
   if(C==='C'){x1=ox+getal();y1=oy+getal();}else{x1=cx===null?x:2*x-cx;y1=cy===null?y:2*y-cy;}
   const x2=ox+getal(),y2=oy+getal(),ex=ox+getal(),ey=oy+getal();
   uit.push({c:'C',p:[x1,y1,x2,y2,ex,ey]});cx=x2;cy=y2;qx=qy=null;x=ex;y=ey;continue;
  }
  if(C==='Q'||C==='T'){
   let x1,y1;
   if(C==='Q'){x1=ox+getal();y1=oy+getal();}else{x1=qx===null?x:2*x-qx;y1=qy===null?y:2*y-qy;}
   const ex=ox+getal(),ey=oy+getal();
   uit.push({c:'Q',p:[x1,y1,ex,ey]});qx=x1;qy=y1;cx=cy=null;x=ex;y=ey;continue;
  }
  // A: stralen, draaiing, twee vlaggen, eindpunt.
  const rx=getal(),ry=getal(),draai=getal(),groot=vlag(),richting=vlag(),ex=ox+getal(),ey=oy+getal();
  uit.push({c:'A',p:[rx,ry,draai,groot,richting,ex,ey]});cx=cy=qx=qy=null;x=ex;y=ey;
 }
 return uit;
}

// Schrijft segmenten terug als compacte d-tekst. Het eerste punt van elk deelpad staat absoluut (M), de rest relatief.
export function schrijfPad(segmenten,decimalen=1){
 const f=10**decimalen,rond=v=>Math.round(v*f)/f;
 const tekst=v=>{let t=String(rond(v));if(t==='-0')t='0';if(t.startsWith('0.'))t=t.slice(1);else if(t.startsWith('-0.'))t=`-${t.slice(2)}`;return t;};
 let uit='',px=0,py=0,sx=0,sy=0,vorige='';
 // Getallen achter elkaar: een spatie, behalve voor een minteken. Dezelfde opdracht na elkaar herhaalt haar letter niet.
 const voeg=(letter,waarden)=>{
  const herhaling=letter===vorige&&letter!=='M';
  let deel=herhaling?'':letter;
  waarden.forEach((w,k)=>{const t=tekst(w),scheiding=(k>0||herhaling)&&!t.startsWith('-');deel+=(scheiding?' ':'')+t;});
  uit+=deel;vorige=letter;
 };
 for(const seg of segmenten){
  if(seg.c==='Z'){uit+='z';vorige='z';px=sx;py=sy;continue;}
  const p=seg.p;
  if(seg.c==='M'){const x=rond(p[0]),y=rond(p[1]);voeg('M',[x,y]);px=sx=x;py=sy=y;continue;}
  if(seg.c==='L'){const x=rond(p[0]),y=rond(p[1]);voeg('l',[x-px,y-py]);px=x;py=y;continue;}
  if(seg.c==='C'){const a=p.map(rond);voeg('c',[a[0]-px,a[1]-py,a[2]-px,a[3]-py,a[4]-px,a[5]-py]);px=a[4];py=a[5];continue;}
  if(seg.c==='Q'){const a=p.map(rond);voeg('q',[a[0]-px,a[1]-py,a[2]-px,a[3]-py]);px=a[2];py=a[3];continue;}
  // Een boog staat altijd voluit, met spaties: de twee vlaggen mogen nooit aan een getal vastplakken.
  if(seg.c==='A'){const x=rond(p[5]),y=rond(p[6]);uit+=`a${tekst(p[0])} ${tekst(p[1])} ${tekst(p[2])} ${p[3]?1:0} ${p[4]?1:0} ${tekst(x-px)} ${tekst(y-py)}`;vorige='';px=x;py=y;continue;}
  throw new Error(`onbekend segment ${seg.c}`);
 }
 return uit;
}

export const compactPad=(d,decimalen=1)=>schrijfPad(leesPad(d),decimalen);

// De omsluitende rechthoek van alle punten (controlepunten inbegrepen: ruim genoeg om te controleren dat een pad
// binnen zijn tekenvlak blijft).
export function padGrenzen(segmenten){
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const seg of segmenten){
  if(!seg.p)continue;
  const p=seg.c==='A'?seg.p.slice(5):seg.p;
  for(let k=0;k<p.length;k+=2){minX=Math.min(minX,p[k]);maxX=Math.max(maxX,p[k]);minY=Math.min(minY,p[k+1]);maxY=Math.max(maxY,p[k+1]);}
 }
 return {minX,minY,maxX,maxY};
}
