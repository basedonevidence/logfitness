// De feestdagen van het MDK'tje (25/11/2026, vraag van Maxime: "voor elke feestdag een scenario"). Zuivere
// gegevens en rekenwerk, geen DOM. Per feestdag: wat hij die dag draagt (`op`: op zijn hoofd of gezicht) of bij
// zich heeft (`los`: naast of boven hem), en de animatie die hij één keer speelt op het beginscherm (`stand`).
// `rustig` = een dag van herdenken: dan geen tussendoortjes (geen sprongen of dansjes naast het kaarsje).
//
// De lijst: de tien wettelijke feestdagen in België, plus de dagen die bijna iedereen viert of kent (Driekoningen,
// Valentijn, carnaval, Pasen, Moederdag, Vaderdag, Halloween, Sinterklaas, kerstavond, oudejaarsavond).
// Niet opgenomen: 11 juli (de leeuwenvlag is op deze maat niet te tekenen) en feestdagen van andere
// geloofsgemeenschappen (de app weet niet wie wat viert).
//
// Sinds 26/11/2026 heeft elke feestdag twee animaties (`standen`; `stand` is de eerste). Welke van de twee speelt,
// volgt uit de datum (het jaar plus de dag): een feest van één dag wisselt zo van jaar tot jaar, een feest van
// meer dagen (Kerstmis, Sinterklaas) van dag tot dag. Zo hangt het niet af van wat de browser onthoudt.
const tweeCijfers=n=>String(n).padStart(2,'0');
const iso=(jaar,maand,dag)=>`${jaar}-${tweeCijfers(maand)}-${tweeCijfers(dag)}`;
const plus=(dag,n)=>new Date(Date.parse(`${dag}T12:00:00Z`)+n*86400000).toISOString().slice(0,10);
// Paaszondag (gregoriaanse kalender, de rekenwijze van Meeus, Jones en Butcher).
export function pasen(jaar){
 const a=jaar%19,b=Math.floor(jaar/100),c=jaar%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
 const maand=Math.floor((h+l-7*m+114)/31),dag=((h+l-7*m+114)%31)+1;
 return iso(jaar,maand,dag);
}
// De n-de zondag van een maand.
export function zondag(jaar,maand,n){
 const eerste=new Date(Date.UTC(jaar,maand-1,1,12)).getUTCDay();
 return iso(jaar,maand,1+((7-eerste)%7)+7*(n-1));
}
export const FEESTDAGEN=Object.freeze({
 nieuwjaar:{naam:'Nieuwjaar en oudejaarsavond',op:['feesthoed'],los:[],stand:'feest-nieuwjaar',standen:['feest-nieuwjaar','feest-nieuwjaar-sterretje']},
 driekoningen:{naam:'Driekoningen',op:['kroon'],los:[],stand:'feest-driekoningen',standen:['feest-driekoningen','feest-driekoningen-ster']},
 valentijn:{naam:'Valentijn',op:[],los:['hartje'],stand:'feest-valentijn',standen:['feest-valentijn','feest-valentijn-armen']},
 carnaval:{naam:'Carnaval',op:['feesthoed'],los:[],stand:'feest-carnaval',standen:['feest-carnaval','feest-carnaval-toeter']},
 pasen:{naam:'Pasen en paasmaandag',op:[],los:['paasei'],stand:'feest-pasen',standen:['feest-pasen','feest-pasen-mand']},
 mei:{naam:'Dag van de Arbeid',op:[],los:['meiklokje'],stand:'feest-mei',standen:['feest-mei','feest-mei-ruik']},
 moederdag:{naam:'Moederdag',op:[],los:['hartje'],stand:'feest-moederdag',standen:['feest-moederdag','feest-moederdag-boeket']},
 hemelvaart:{naam:'Hemelvaart',op:[],los:['ballon'],stand:'feest-hemelvaart',standen:['feest-hemelvaart','feest-hemelvaart-zweef']},
 pinksteren:{naam:'Pinksteren en pinkstermaandag',op:['zonnebril'],los:[],stand:'feest-pinksteren',standen:['feest-pinksteren','feest-pinksteren-vlieger']},
 vaderdag:{naam:'Vaderdag',op:[],los:['hartje'],stand:'feest-vaderdag',standen:['feest-vaderdag','feest-vaderdag-das']},
 nationaal:{naam:'Nationale feestdag',op:[],los:['vlag'],stand:'feest-nationaal',standen:['feest-nationaal','feest-nationaal-vlaggetje']},
 zomer:{naam:'O.L.V.-Hemelvaart',op:['zonnebril'],los:[],stand:'feest-zomer',standen:['feest-zomer','feest-zomer-bal']},
 halloween:{naam:'Halloween',op:['heksenhoed'],los:[],stand:'feest-halloween',standen:['feest-halloween','feest-halloween-spook']},
 allerheiligen:{naam:'Allerheiligen en Allerzielen',op:[],los:['kaars'],stand:'feest-stil',standen:['feest-stil','feest-stil-neig'],rustig:true},
 wapenstilstand:{naam:'Wapenstilstand',op:[],los:['klaproos'],stand:'feest-stil',standen:['feest-stil','feest-stil-neig'],rustig:true},
 sinterklaas:{naam:'Sinterklaas',op:['mijter'],los:[],stand:'feest-sinterklaas',standen:['feest-sinterklaas','feest-sinterklaas-strooi']},
 kerst:{naam:'Kerstavond en Kerstmis',op:['kerstmuts'],los:['sneeuw'],stand:'feest-kerst',standen:['feest-kerst','feest-kerst-bel']},
});
// De dagen van één jaar, in volgorde van voorrang: valt er meer dan één feestdag op een dag, dan telt de eerste.
export function feestkalender(jaar){
 const p=pasen(jaar);
 return [
  [iso(jaar,1,1),'nieuwjaar'],[iso(jaar,12,31),'nieuwjaar'],
  [iso(jaar,1,6),'driekoningen'],[iso(jaar,2,14),'valentijn'],
  [p,'pasen'],[plus(p,1),'pasen'],
  [iso(jaar,5,1),'mei'],[zondag(jaar,5,2),'moederdag'],[zondag(jaar,6,2),'vaderdag'],
  [plus(p,39),'hemelvaart'],[plus(p,49),'pinksteren'],[plus(p,50),'pinksteren'],
  [iso(jaar,7,21),'nationaal'],[iso(jaar,8,15),'zomer'],
  [iso(jaar,10,31),'halloween'],[iso(jaar,11,1),'allerheiligen'],[iso(jaar,11,2),'allerheiligen'],[iso(jaar,11,11),'wapenstilstand'],
  [iso(jaar,12,5),'sinterklaas'],[iso(jaar,12,6),'sinterklaas'],
  [iso(jaar,12,24),'kerst'],[iso(jaar,12,25),'kerst'],[iso(jaar,12,26),'kerst'],
  // Carnaval: de zondag, maandag en dinsdag voor Aswoensdag.
  [plus(p,-49),'carnaval'],[plus(p,-48),'carnaval'],[plus(p,-47),'carnaval'],
 ];
}
// Welke animatie van een feestdag op een datum speelt.
export const feestStand=(f,datum)=>{const lijst=Array.isArray(f?.standen)&&f.standen.length?f.standen:[f.stand];return lijst[(Number(datum.slice(0,4))+Number(datum.slice(8,10))+1)%lijst.length];};
// De feestdag van een datum (JJJJ-MM-DD), of null. Geeft {sleutel, naam, op, los, stand, standen, rustig}; `stand`
// is de animatie die op die datum speelt.
export function feestdagOp(datum){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(datum||'')))return null;
 const sleutel=feestkalender(Number(datum.slice(0,4))).find(([dag])=>dag===datum)?.[1];
 if(!sleutel)return null;
 const f=FEESTDAGEN[sleutel];
 return {sleutel,naam:f.naam,op:[...f.op],los:[...f.los],stand:feestStand(f,datum),standen:[...(f.standen||[f.stand])],rustig:f.rustig===true};
}
// De datum van een toestel als JJJJ-MM-DD (de plaatselijke dag, niet die van Brussel: het is feest waar de klant is).
export const lokaleDag=(nu=new Date())=>iso(nu.getFullYear(),nu.getMonth()+1,nu.getDate());
