import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kleineLijn,kleineStaaf,kleineGrafiek,groteLijn,waardeVlak,groteStaven,langeLijnen,onderhoudRegel,kiesbaar,leesPunt,keuzeLaag} from '../assets/features/client/progressie-grafiek.js';
import {gewichtVlak} from '../assets/features/client/progressie-detail-model.js';

// De grafieken van Progressie (22/12/2026, werklijst nrs. 16 en 11): één kleur, een doel altijd als stippellijn, en
// geen letter in de tekening zelf. Sinds 23/12/2026 is elke staaf en elke lijn tikbaar, zoals in de iPhone-app.
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
// Wat er bij een grafiek te lezen valt, zoals progressie-tik.js het uit de pagina haalt.
const gegevensVan=beeld=>JSON.parse(beeld.match(/data-punten="([^"]+)"/)[1].replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));

test('de kleine lijn: van links naar rechts, hoger is hoger, met de laatste waarde als punt',()=>{
 const lijn=kleineLijn([75,80,87.5]);
 const punten=[...lijn.match(/class="mini-lijn" d="([^"]+)"/)[1].matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map(m=>[Number(m[1]),Number(m[2])]);
 assert.equal(punten.length,3);assert.ok(punten[0][0]<punten[1][0]&&punten[1][0]<punten[2][0]);assert.ok(punten[0][1]>punten[1][1]&&punten[1][1]>punten[2][1]);
 assert.ok(lijn.includes(`<circle class="mini-punt" cx="${punten[2][0]}" cy="${punten[2][1]}"`));
 for(const [x,y] of punten)assert.ok(x>=0&&x<=104&&y>=0&&y<=46,`${x} ${y}`);
 // Een doel erbij: de stippellijn past altijd in het vlak, ook als het ver weg ligt.
 const metDoel=kleineLijn([83,82,81.4],{doel:60}),hoogte=Number(metDoel.match(/class="mini-doel" d="M2 ([\d.]+)H102"/)[1]);
 assert.ok(hoogte>=0&&hoogte<=46,String(hoogte));
 assert.doesNotMatch(kleineLijn([83,82],{doel:null}),/mini-doel/);assert.doesNotMatch(kleineLijn([83,82],{doel:0}),/mini-doel/);
 // Altijd dezelfde waarde: een vlakke lijn in het midden, geen deling door nul.
 assert.match(kleineLijn([80,80]),/M4 23L96 23/);
});
test('kleine staven: de laatste is die van nu, en een lege week blijft zichtbaar',()=>{
 const staven=kleineStaaf([3,3,0,2],{doel:3});
 assert.equal(staven.match(/<rect /g).length,4);assert.equal(staven.match(/mini-staaf--nu/g).length,1);assert.ok(staven.lastIndexOf('mini-staaf--nu')>staven.lastIndexOf('<rect '));
 assert.match(staven,/mini-doel--staaf/);assert.deepEqual([...staven.matchAll(/height="([\d.]+)"/g)].map(m=>Number(m[1])),[38,38,2,25.33]);
});
test('één punt is nog geen verloop: dan staat er geen kleine grafiek op de kaart',()=>{
 for(const grafiek of [null,undefined,{},{vorm:'lijn',punten:[]},{vorm:'lijn',punten:[80]},{vorm:'staaf',punten:[3]},{vorm:'staaf',punten:[0,0,0]},{vorm:'lijn',punten:[80,'x',null]}])assert.equal(kleineGrafiek(grafiek),'',JSON.stringify(grafiek));
 assert.match(kleineGrafiek({vorm:'lijn',punten:[80,81],doel:null}),/^<svg class="prog-mini" viewBox="0 0 104 46" aria-hidden="true">/);
 assert.match(kleineGrafiek({vorm:'staaf',punten:[1,2],doel:3}),/mini-staaf/);
});
test('de grote lijn: het doel als stippellijn met zijn tekst, de datums eronder, en elk punt te lezen',()=>{
 const vlak=gewichtVlak([{datum:'2026-09-24',kg:83.1,gemiddelde:83},{datum:'2026-12-22',kg:81.1,gemiddelde:81.4}],{doel:78.2}),lezen=[{lees:'83 kg',bij:'24 sep'},{lees:'81,4 kg',bij:'22 dec'}];
 const beeld=groteLijn(vlak,{label:'Je gewicht in 90 dagen',doelTekst:'doel 78,2',links:'24 september',rechts:'vandaag',lees:lezen});
 // Een schermlezer hoort de naam van de grafiek en de laatste waarde, en stapt met de pijltjes naar de andere.
 assert.match(beeld,/<span class="prog-stap" role="slider" tabindex="0" aria-label="Je gewicht in 90 dagen" aria-valuemin="1" aria-valuemax="2" aria-valuenow="2" aria-valuetext="81,4 kg, 22 dec"><\/span>/);
 assert.match(beeld,/<path class="prog-stippel" d="M0 [\d.]+H100"\/>/);assert.match(beeld,/>doel 78,2<\/span>/);
 assert.match(beeld,/<figcaption aria-hidden="true"><span>24 september<\/span><span>vandaag<\/span><\/figcaption>/);assert.match(beeld,/class="prog-wegingen"/);
 const {bij,x,reeksen}=gegevensVan(beeld);
 assert.deepEqual(bij,['24 sep','22 dec']);assert.deepEqual(x,vlak.lijn.map(p=>p.x));assert.equal(reeksen.length,1);
 assert.deepEqual(reeksen[0].tekst,['83 kg','81,4 kg']);assert.deepEqual(reeksen[0].y,vlak.lijn.map(p=>p.y));
 assert.doesNotMatch(beeld,/<text|NaN|undefined|null/,'letters staan nooit in de tekening: die krimpt mee en dan zakken ze onder 13 px');
 assert.doesNotMatch(groteLijn({...vlak,doel:null},{doelTekst:'doel',lees:lezen}),/prog-stippel|>doel</);
 assert.equal(groteLijn(null),'');assert.equal(groteLijn({lijn:[]}),'');
});
test('een reeks per keer: gelijke stappen, met de eerste en de laatste waarde erbij',()=>{
 const vlak=waardeVlak([80,82.5,85]);assert.deepEqual(vlak.lijn.map(p=>p.x),[0,50,100]);
 for(const p of vlak.lijn)assert.ok(p.y>=0&&p.y<=100);assert.ok(vlak.lijn[0].y>vlak.lijn[2].y);
 const beeld=groteLijn(vlak,{waarden:['80 kg','85 kg'],lees:['80 kg','82,5 kg','85 kg'].map(lees=>({lees,bij:''}))});assert.match(beeld,/prog-waarde--links[^>]*>80 kg<\/b>/);assert.match(beeld,/prog-waarde--rechts[^>]*>85 kg<\/b>/);
 assert.equal(waardeVlak([80]),null);assert.equal(waardeVlak([]),null);assert.equal(waardeVlak(null),null);
 const metDoel=waardeVlak([80,85],{doel:120});for(const p of [...metDoel.lijn,metDoel.doel])assert.ok(p.y>=0&&p.y<=100,JSON.stringify(p));
});
test('grote staven: de hoogste vult het vlak, boven je doel is anders, en wat niet gelogd is blijft leeg',()=>{
 const beeld=groteStaven([{waarde:0,lees:'niets gelogd',bij:'20 dec'},{waarde:2000,lees:'2.000 kcal',bij:'21 dec'},{waarde:2500,over:true,lees:'2.500 kcal',bij:'22 dec'},{waarde:1000,nu:true,lees:'1.000 kcal',bij:'vandaag'}],{lijnen:[{waarde:2300,soort:'doel'},{waarde:null,soort:'onderhoud'}],label:'Calorieën per dag',links:'23 november',rechts:'vandaag'});
 for(const [naam,aantal] of [['prog-staaf--leeg',1],['prog-staaf--over',1],['prog-staaf--nu',1]])assert.equal(beeld.split(naam).length-1,aantal,naam);
 assert.deepEqual([...beeld.matchAll(/--deel:([\d.]+)/g)].map(m=>Number(m[1])),[0,0.8,1,0.4,0.92],'vier staven en één doel');
 assert.match(beeld,/prog-staaflijn--doel/);assert.doesNotMatch(beeld,/prog-staaflijn--onderhoud|prog-toppen/);
 assert.match(groteStaven([{waarde:3,tekst:'3'}]),/prog-staven--tekst[\s\S]*<b>3<\/b>/);
 assert.equal(groteStaven([]),'');assert.equal(groteStaven([{waarde:0},{waarde:0}]),'');assert.equal(groteStaven(null),'');
 // Elke staaf is te lezen, ook een dag zonder log: die zegt dat er niets gelogd is.
 assert.deepEqual(kiesbaar(gegevensVan(beeld)),[0,1,2,3]);assert.equal(leesPunt(gegevensVan(beeld),0),'niets gelogd, 20 dec');assert.match(beeld,/aria-valuenow="4" aria-valuetext="1\.000 kcal, vandaag"/);
});
test('staven in de kleur van een stof: vol voor de gekozen staaf, half voor de rest; zonder kleur blijft het geel',()=>{
 const staven=[{waarde:1,lees:'1 g',bij:'1 dec'},{waarde:2,lees:'2 g',bij:'2 dec',nu:true}];
 assert.match(groteStaven(staven,{kleur:'#3a8df0'}),/<figure class="prog-grafiek prog-grafiek--staven" data-punten="[^"]+" style="--kleur:#3a8df0;--gedempt:#3a8df080">/);
 assert.doesNotMatch(groteStaven(staven).split('<div')[0],/style=/);
});
test('de stippellijn over de toppen: in het midden van elke kolom, op de hoogte van haar staaf',()=>{
 const beeld=groteStaven([{waarde:50},{waarde:100},{waarde:0},{waarde:75}],{toppen:true});
 // Vier kolommen: middens op 12,5, 37,5, 62,5 en 87,5. Een lege staaf is drie van de 138 punten hoog: 2,17 procent.
 assert.match(beeld,/<path d="M12\.5 50L37\.5 0L62\.5 97\.83L87\.5 25"\/>/);assert.equal(beeld.match(/class="prog-top"/g).length,4);
 assert.doesNotMatch(groteStaven([{waarde:50}],{toppen:true}),/prog-toppen/,'één staaf heeft geen verloop');
});
test('de regel onder de staven staat er enkel voor je onderhoud, en tekst van buiten wordt veilig gemaakt',()=>{
 assert.equal(onderhoudRegel('onderhoud 2.500 kcal'),'<p class="prog-onderhoud">onderhoud 2.500 kcal</p>');
 const beeld=groteStaven([{waarde:1,lees:'<b>1</b>',bij:'"nu"'}],{label:'Push & <i>pull</i>',links:'<u>',rechts:'>'});
 assert.doesNotMatch(beeld,/<b>|<i>|<u>/);assert.match(beeld,/aria-label="Push &amp; &lt;i&gt;pull&lt;\/i&gt;"/);assert.deepEqual(gegevensVan(beeld).reeksen[0].tekst,['<b>1</b>']);
 assert.match(keuzeLaag(gegevensVan(beeld),0),/<b>&lt;b&gt;1&lt;\/b&gt;<\/b><span>&quot;nu&quot;<\/span>/);
});
test('lange lijnen: dunne hulplijnen met hun getal, en een dag zonder log onderbreekt de lijn',()=>{
 const reeks=(id,waarden)=>({id,naam:id,kleur:'#3a8df0',waarden}),keuze={bij:['1 jan','1 feb','1 mrt','1 apr','1 mei'],eenheid:'g',schrijf:w=>`${w} g`};
 const beeld=langeLijnen([reeks('eiwit',[100,null,120,140,null]),reeks('vet',[60,70,80,null,50])],keuze);
 // De schaal van 0 tot 140 stapt per 50 (progressie-grafiek-model.js), dus het vlak loopt van 0 tot 150.
 assert.deepEqual([...beeld.matchAll(/<span style="top:([\d.]+)%">(\d+)<\/span>/g)].map(m=>[Number(m[1]),m[2]]),[[100,'0'],[66.67,'50'],[33.33,'100'],[0,'150']]);
 assert.equal(beeld.match(/class="prog-hulp"/g).length,4);assert.ok(beeld.indexOf('prog-hulp')<beeld.indexOf('prog-reeks'),'de hulplijnen liggen onder de lijnen');
 assert.match(beeld,/data-reeks="eiwit" style="--kleur:#3a8df0" d="M0 33\.33M50 20L75 6\.67"/);assert.match(beeld,/data-reeks="vet" style="--kleur:#3a8df0" d="M0 60L25 53\.33L50 46\.67M100 66\.67"/);
 // Een punt zonder buren krijgt een bolletje, en het laatste punt van elke lijn altijd.
 assert.deepEqual([...beeld.matchAll(/class="prog-punt" data-reeks="(\w+)" style="left:([\d.]+)%/g)].map(m=>[m[1],Number(m[2])]),[['eiwit',0],['eiwit',75],['vet',100]]);
 // Met `verbind` loopt de lijn door over wat ontbreekt.
 assert.match(langeLijnen([reeks('eiwit',[100,null,120,140,null])],{...keuze,verbind:true}),/d="M0 33\.33L50 20L75 6\.67"/);
 assert.equal(langeLijnen([],keuze),'');assert.equal(langeLijnen([reeks('a',[null,null])],{bij:['1','2']}),'');assert.equal(langeLijnen([reeks('a',[1])],{bij:['1']}),'');
});
test('vier lijnen samen: één kaartje met de dag en elke waarde, aan de kant waar de vinger niet staat',()=>{
 const reeks=(id,naam,waarden)=>({id,naam,kleur:'#3a8df0',waarden}),beeld=langeLijnen([reeks('eiwit','Eiwit',[100,null,140]),reeks('vet','Vet',[60,null,null])],{bij:['1 jan','1 feb','1 mrt'],schrijf:w=>`${w} g`}),gegevens=gegevensVan(beeld);
 assert.deepEqual(kiesbaar(gegevens),[0,2],'een dag zonder enige waarde kan je niet kiezen');
 assert.equal(leesPunt(gegevens,0),'1 jan, Eiwit 100 g, Vet 60 g');assert.equal(leesPunt(gegevens,2),'1 mrt, Eiwit 140 g');
 const links=keuzeLaag(gegevens,0),rechts=keuzeLaag(gegevens,2);
 assert.match(links,/<span class="prog-kaartje"><span>1 jan<\/span>/);assert.match(rechts,/<span class="prog-kaartje prog-kaartje--links"><span>1 mrt<\/span>/);
 assert.equal(links.match(/prog-punt--gekozen/g).length,2);assert.equal(links.match(/prog-kaartje-rij/g).length,2);assert.equal(rechts.match(/prog-kaartje-rij/g).length,1);
 assert.match(links,/^<span class="prog-gekozen" style="--x:0%"><i class="prog-wijzer"><\/i>/);
});
test('het vakje bij een staaf: de waarde en de dag, in het midden van de kolom, zonder streep',()=>{
 const beeld=keuzeLaag(gegevensVan(groteStaven([{waarde:1,lees:'1 training',bij:'week van 5 okt'},{waarde:3,lees:'3 trainingen',bij:'deze week'}])),1);
 assert.equal(beeld,'<span class="prog-gekozen" style="--x:calc((100% + 2px)*0.75 - 1px)"><span class="prog-wolk"><b>3 trainingen</b><span>deze week</span></span></span>');
});
test('roze staat enkel bij calorieën boven het doel, en geen letter is kleiner dan 13 px',()=>{
 const stijl=lees('assets/features/client/progress.css');
 for(const naam of ['hoofd','onder','gewicht','kracht','spieren','training'])assert.doesNotMatch(lees(`assets/features/client/progressie-${naam}.js`),/\bover:|is-boven/,naam);
 assert.match(lees('assets/features/client/progressie-voeding.js'),/\bover:/);
 // Ook bij een grens (min(.8125rem,18px) of min(1rem,6vw)): die mag op het smalste scherm, 320 px, niet onder 13 px komen.
 let grenzen=0;
 for(const [,waarde] of stijl.matchAll(/font-size:([^;}]+)/g)){
  const maten=[...waarde.matchAll(/([\d.]+)(rem|px|vw)/g)].map(([,getal,eenheid])=>Number(getal)*{rem:16,px:1,vw:3.2}[eenheid]);
  assert.ok(maten.length&&maten.every(maat=>maat>=13),waarde);if(maten.length>1)grenzen++;
 }
 assert.ok(grenzen>5);
});
