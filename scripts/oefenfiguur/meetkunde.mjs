// Meetkunde voor de eigen oefenfiguren (scripts/maak-oefenfiguren.mjs).
// Alles staat in centimeters, x naar rechts en y omhoog, met de grond op y = 0. Hoeken in graden: 0 = naar
// rechts, 90 = omhoog. Een vorm is een gesloten veelhoek (lijst van punten), een lijn een open lijst van punten.
export const rad=g=>g*Math.PI/180;
export const graden=r=>r*180/Math.PI;
export const plus=(a,b)=>[a[0]+b[0],a[1]+b[1]];
export const min=(a,b)=>[a[0]-b[0],a[1]-b[1]];
export const maal=(a,k)=>[a[0]*k,a[1]*k];
export const stap=(p,h,l)=>[p[0]+l*Math.cos(rad(h)),p[1]+l*Math.sin(rad(h))];
export const hoek=(a,b)=>graden(Math.atan2(b[1]-a[1],b[0]-a[0]));
export const afstand=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
export const tussen=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
// Een punt op fractie t van a naar b, met een afwijking d dwars op die richting (positief = links ervan).
export function naast(a,b,t,d=0){return stap(tussen(a,b,t),hoek(a,b)+90,d);}
// Een punt in het eigen assenstelsel van een as: u langs de richting h, v dwars erop (positief = links).
export const lokaal=(p,h,u,v=0)=>stap(stap(p,h,u),h+90,v);

const boog=(c,r,van,tot,stapGraden=7)=>{
 const n=Math.max(2,Math.ceil(Math.abs(tot-van)/stapGraden)),uit=[];
 for(let i=0;i<=n;i++)uit.push(stap(c,van+(tot-van)*i/n,r));
 return uit;
};
export const boogLijn=boog;
export function cirkel(c,r){return boog(c,r,0,360,6).slice(0,-1);}
export function ovaal(c,rx,ry,draai=0,n=48){
 const uit=[],co=Math.cos(rad(draai)),si=Math.sin(rad(draai));
 for(let i=0;i<n;i++){const t=2*Math.PI*i/n,x=rx*Math.cos(t),y=ry*Math.sin(t);uit.push([c[0]+x*co-y*si,c[1]+x*si+y*co]);}
 return uit;
}
// Twee cirkels met hun raaklijnen: een ledemaat dat dunner wordt.
export function capsule(a,b,ra,rb=ra){
 const d=afstand(a,b);
 if(d<1e-6||d+Math.min(ra,rb)<=Math.max(ra,rb))return cirkel(ra>=rb?a:b,Math.max(ra,rb));
 const th=hoek(a,b),phi=graden(Math.acos(Math.max(-1,Math.min(1,(ra-rb)/d))));
 return [...boog(a,ra,th+phi,th+360-phi),...boog(b,rb,th-phi,th+phi)];
}
// Rechthoek rond een middelpunt, eventueel gedraaid en met ronde hoeken.
export function rechthoek(c,b,h,draai=0,ronding=0){
 const r=Math.min(ronding,b/2,h/2),uit=[];
 const hoeken=[[b/2-r,h/2-r,0],[-(b/2-r),h/2-r,90],[-(b/2-r),-(h/2-r),180],[b/2-r,-(h/2-r),270]];
 for(const [x,y,start] of hoeken){if(r>0)uit.push(...boog([x,y],r,start,start+90,15));else uit.push([x+(x>0?0:0),y]);}
 const co=Math.cos(rad(draai)),si=Math.sin(rad(draai));
 return (r>0?uit:[[b/2,h/2],[-b/2,h/2],[-b/2,-h/2],[b/2,-h/2]]).map(([x,y])=>[c[0]+x*co-y*si,c[1]+x*si+y*co]);
}
// Rechthoek tussen twee punten (de as) met een breedte: een plank, een stang van opzij, een kussen.
export function balk(a,b,dikte,ronding=0){
 return rechthoek(tussen(a,b,0.5),afstand(a,b),dikte,hoek(a,b),ronding);
}
// Een vloeiende gesloten kromme door de gegeven punten (Catmull-Rom).
export function glad(punten,per=6){
 const n=punten.length,uit=[];
 for(let i=0;i<n;i++){
  const p0=punten[(i-1+n)%n],p1=punten[i],p2=punten[(i+1)%n],p3=punten[(i+2)%n];
  for(let k=0;k<per;k++){
   const t=k/per,t2=t*t,t3=t2*t;
   uit.push([0,1].map(j=>0.5*((2*p1[j])+(-p0[j]+p2[j])*t+(2*p0[j]-5*p1[j]+4*p2[j]-p3[j])*t2+(-p0[j]+3*p1[j]-3*p2[j]+p3[j])*t3)));
  }
 }
 return uit;
}
// Een vloeiende open kromme door de punten.
export function gladLijn(punten,per=6){
 const n=punten.length,uit=[];
 for(let i=0;i<n-1;i++){
  const p0=punten[Math.max(0,i-1)],p1=punten[i],p2=punten[i+1],p3=punten[Math.min(n-1,i+2)];
  for(let k=0;k<per;k++){
   const t=k/per,t2=t*t,t3=t2*t;
   uit.push([0,1].map(j=>0.5*((2*p1[j])+(-p0[j]+p2[j])*t+(2*p0[j]-5*p1[j]+4*p2[j]-p3[j])*t2+(-p0[j]+3*p1[j]-3*p2[j]+p3[j])*t3)));
  }
 }
 uit.push(punten[n-1]);
 return uit;
}

// Twee botten van een vast punt naar een doel: waar komt het gewricht ertussen? buig = +1 legt het gewricht
// links van de lijn van begin naar doel (tegen de klok in), -1 rechts ervan. Ligt het doel te ver, dan strekt
// het ledemaat zich in die richting en haalt het het doel niet.
export function tweeBotten(begin,doel,l1,l2,buig=1){
 const echt=afstand(begin,doel),d=Math.max(Math.abs(l1-l2)+0.01,Math.min(l1+l2-0.01,echt));
 const basis=echt<1e-6?-90:hoek(begin,doel);
 const a=graden(Math.acos(Math.max(-1,Math.min(1,(l1*l1+d*d-l2*l2)/(2*l1*d)))));
 const gewricht=stap(begin,basis+buig*a,l1),eind=stap(begin,basis,d);
 return {gewricht,eind};
}

export function grenzen(puntenlijsten){
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const lijst of puntenlijsten)for(const [x,y] of lijst){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;}
 return {minX,minY,maxX,maxY};
}
