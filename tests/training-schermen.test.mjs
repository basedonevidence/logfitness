// De schermen van Training in versie 1.1 (22/12/2026): wat er niet meer op mag staan, het beeld naast een oefening, de
// vraag bij een set die niet af is, en het bestand met wat een oefening extra heeft. De regels zelf staan in
// set-regels.test.mjs, oefening-op-naam.test.mjs, volgende-training.test.mjs en open-training-model.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {beeldAdres,beeldjeHtml,volgBeeldjes} from '../assets/features/client/oefening-beeldje.js';
import {vraagHtml} from '../assets/features/client/set-vraag.js';
import {laadOefeningExtra,maakOefenzoeker,EXTRA_URL} from '../assets/features/client/oefening-op-naam.js';
import {leesVeld,prescriptionDetails} from '../assets/features/client/workout-validation.js';
import {gebruikTaal} from '../assets/ui/taal.js';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const zonderCommentaar=bron=>bron.replace(/<!--[\s\S]*?-->/g,'').replace(/\/\*[\s\S]*?\*\//g,'').replace(/(^|\s)\/\/[^\n]*/g,'$1');
const SCHERMEN=['app/programma.html','app/workout.html'];
const BRONNEN=[...SCHERMEN,...['pagina-programma.js','pagina-workout.js','mdktje-training.js','mdktje-actie.js','set-vraag.js','set-vraag.css','set-regels.js','volgende-training.js','workout-klaar.js','training.css','workout-klaar.css','oefening-beeldje.js','workout-validation.js','training-helpers.js'].map(naam=>`assets/features/client/${naam}`)];

test('geen emoji op de schermen van Training: overal lijnicoontjes of een beeld (nr. 35)',()=>{
 for(const pad of BRONNEN)assert.doesNotMatch(zonderCommentaar(lees(pad)),/\p{Extended_Pictographic}/u,pad);
});

// Nr. 17: de rusttijd komt nergens meer op een scherm. De coach kan hem nog in een schema hebben staan: die gegevens
// blijven, en een klant die zijn eigen schema bewaart, bewaart ze mee.
test('rust staat nergens meer, ook niet in de bouwer van Kompas of in het logpaneel van de coach; de gegevens blijven',()=>{
 const zichtbaar=/['"`>][^'"`<>\n]*\b(?:rust(?:tijd|timer|klok)?|rest timer)\b[^'"`<>\n]*['"`<]/i;
 for(const pad of [...BRONNEN,'assets/features/client/kompas.js','assets/features/coach/client.js','assets/features/coach/workout-entry-model.js'])for(const regel of zonderCommentaar(lees(pad)).split('\n'))assert.doesNotMatch(regel,zichtbaar,`${pad}: ${regel.trim().slice(0,160)}`);
 assert.equal(prescriptionDetails({rest_seconds:90}).restSeconds,90);
 assert.match(lees('assets/features/client/kompas.js')+lees('assets/features/coach/program-domain.js'),/rest_seconds/);
});

// Maxime, 23/12/2026: "er staat bij workouts nu ook overal bv 12 ipv "12" [...] ik wil enkel dat de cijfers er zoals de vorige workout staan".
test('in een leeg vak van een set staat enkel het cijfer, nooit "bv.": bij de klant, in de chat, in het logpaneel van de coach en in de bouwers',()=>{
 for(const pad of [...BRONNEN,'assets/features/client/kompas.js',...['client.js','programs.js','schema-gsm.js'].map(x=>`assets/features/coach/${x}`)])for(const regel of zonderCommentaar(lees(pad)).split('\n'))assert.doesNotMatch(regel,/bv\.\s*[\d$]/,`${pad}: ${regel.trim().slice(0,120)}`);
});
test('geen letters onder 13 pixels, invoer minstens 16, en een knop is minstens 44 hoog (nr. 11)',()=>{
 for(const pad of ['assets/features/client/training.css','assets/features/client/set-vraag.css','assets/features/client/workout-klaar.css']){
  const stijl=zonderCommentaar(lees(pad));
  for(const [,maat] of stijl.matchAll(/font-size:\s*([\d.]+)px/g))assert.ok(Number(maat)>=13,`${pad}: ${maat}px`);
  for(const [,maat] of stijl.matchAll(/font:\s*[^;]*?([\d.]+)px/g))assert.ok(Number(maat)>=13,`${pad}: ${maat}px`);
 }
 const stijl=zonderCommentaar(lees('assets/features/client/training.css'));
 for(const [,kiezer,blok] of stijl.matchAll(/([^{}]*(?:-knop|-link|oefenblad-voet button|modal-sluit|wissel-item|oefening-kaart|training-rij|set-num)[^{}]*)\{([^{}]*(?:min-)?height:[^{}]*)\}/g)){
  const hoogte=/(?:^|[;\s])(?:min-)?height:\s*(\d+)px/.exec(blok);
  if(hoogte&&!/svg|beeldje/.test(kiezer))assert.ok(Number(hoogte[1])>=44,`${kiezer.trim()}: ${hoogte[1]}px`);
 }
});

// Een klant op Android, 24/12/2026: het voorbeeld in een leeg vak leek al ingevuld, en vanaf het eerste cijfer in Herhalingen
// sprong de dikke gele rand naar Kg. Het web, de iPhone en Android volgen dezelfde drie regels; hoe het er echt uitziet, meet
// het harnas (controle-set-invullen.mjs) en op Android ook TrainingSchermTest.kt.
const SETVAK={web:'assets/features/client/training.css',chat:'assets/features/client/set-vraag.css',iphone:'ios/MDKLoggen/TrainingOefenBlad.swift',iphoneChat:'ios/MDKLoggen/ChatTraining.swift',android:'android/app/src/main/kotlin/com/mdkpersonalcoaching/loggen/OefenBlad.kt'};
const kleurUit=(pad,regel)=>{const m=regel.exec(zonderCommentaar(lees(pad)));assert.ok(m,`${pad}: ${regel}`);return `#${m[1].toLowerCase()}`;};
const contrast=(a,b)=>{const licht=k=>[1,3,5].map(i=>parseInt(k.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((som,v,i)=>som+v*[.2126,.7152,.0722][i],0),[x,y]=[licht(a),licht(b)].sort((m,n)=>n-m);return (x+.05)/(y+.05);};
test('in een set is het voorbeeld duidelijk zachter dan wat je typt, met dezelfde kleur op het web, de iPhone en Android',()=>{
 const voorbeeld=kleurUit(SETVAK.web,/\.set-rij input::placeholder \{ color: #([0-9a-f]{6});/i),vak=kleurUit(SETVAK.web,/\.set-rij input \{[^}]*background: #([0-9a-f]{6});/i);
 assert.equal(kleurUit(SETVAK.chat,/\.mdk-shell--client \.vraag-set-veld::placeholder \{ color: #([0-9a-f]{6});/i),voorbeeld,'de oefenkaart in de chat');
 assert.equal(kleurUit('ios/MDKLoggen/TrainingBouwstenen.swift',/let setVoorbeeld = Color\(hex: 0x([0-9a-f]{6})\)/i),voorbeeld,'de iPhone');
 assert.equal(kleurUit('android/app/src/main/kotlin/com/mdkpersonalcoaching/loggen/TrainingStukken.kt',/val setVoorbeeld = Color\(0xFF([0-9a-f]{6})\)/i),voorbeeld,'Android');
 assert.ok(contrast('#ffffff',voorbeeld)>=4,`wit tegenover ${voorbeeld}: ${contrast('#ffffff',voorbeeld).toFixed(1)}`);
 assert.ok(contrast(voorbeeld,vak)>=3,`${voorbeeld} blijft leesbaar op ${vak}: ${contrast(voorbeeld,vak).toFixed(1)}`);
 // Ook gewoon van dikte, naast een halfvet getypt cijfer.
 assert.match(lees(SETVAK.web),/\.set-rij input \{[^}]*font-weight: 600;/);assert.match(lees(SETVAK.web),/\.set-rij input::placeholder \{[^}]*font-weight: 400;/,'het web');
 assert.match(lees(SETVAK.iphone),/Text\(voorbeeld\)\.font\(\.tekst\(19\)\)/,'de iPhone');
 assert.match(lees(SETVAK.android),/if \(grijs\) Tekst\(voorbeeld, 19\.sp,(?!.*FontWeight)/,'Android');
});
// 28/12/2026: zonder verbinding verdween "Uitleg" in de iPhone-app bij een oefening zonder noot, en in de andere twee niet.
test('de knop "Uitleg" blijft staan zolang er een tekening bij de oefening hoort, ook als er niets laadt: web, iPhone en Android',()=>{
 assert.match(lees('assets/features/client/pagina-workout.js'),/if \(beeldAdres\(videoIndex, ex\.id\) \|\| ex\.art\) return `<button type="button" class="oefenblad-uitleg"/,'het web');
 const iphone=lees(SETVAK.iphone);
 assert.match(iphone,/var heeftUitleg: Bool \{ heeftBeeld \|\| heeftNoot \|\| !\(oefening\.art \?\? ""\)\.isEmpty \}/,'de iPhone');
 assert.match(iphone,/if heeftUitleg \|\| !gezocht \{/,'de iPhone: ze staat er');assert.match(iphone,/\.disabled\(!heeftUitleg\)/,'de iPhone: ze werkt');
 assert.match(lees(SETVAK.android),/if \(!venster && video == null && o\.tekening\.isNullOrEmpty\(\) && o\.noot\.isNullOrEmpty\(\)\) return\n/,'Android');
});
test('een getypt cijfer in een set staat even groot als het voorbeeld: de gedeelde regel van 16 pixels wint niet',()=>{
 // Hoe zwaar een kiezer weegt: eerst de klassen, attributen en pseudoklassen, dan de elementen.
 const gewicht=kiezer=>{const plat=kiezer.replace(/:(?:not|is|has)\(/g,' ').replace(/\)/g,' '),klassen=plat.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):[\w-]+/g)||[],rest=plat.replace(/\.[\w-]+|\[[^\]]*\]|::?[\w-]+/g,' ').match(/[a-z][\w-]*/gi)||[];return klassen.length*100+rest.length;};
 const maten=(pad,past)=>[...zonderCommentaar(lees(pad)).matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([,kiezers,blok])=>{const maat=/font-size:\s*(\d+)px\s*!important/.exec(blok);return maat?kiezers.split(/,(?![^(]*\))/).map(k=>k.trim()).filter(past).map(k=>[gewicht(k),Number(maat[1])]):[];});
 const gedeeld=maten('assets/stijl.css',k=>/^input:not/.test(k)),eigen=maten(SETVAK.web,k=>/^\.set-rij[^:]* input[^:]*$/.test(k));
 assert.ok(gedeeld.length&&eigen.length);
 const [,maat]=[...gedeeld,...eigen].sort((a,b)=>a[0]-b[0]).at(-1);
 assert.equal(maat,Number(/\.set-rij input::placeholder \{[^}]*font-size: (\d+)px/.exec(lees(SETVAK.web))[1]));
});
test('de dikke gele rand staat enkel op het vak waar je in typt; wat ontbreekt, krijgt een dunne, en pas als je uit de set bent',()=>{
 const regels=[...zonderCommentaar(lees(SETVAK.web)).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([,kiezer,blok])=>[kiezer.trim(),blok]).filter(([kiezer,blok])=>/^\.set-rij.* input/.test(kiezer)&&!kiezer.includes('::')&&/border(?:-width|-color)?:/.test(blok));
 assert.deepEqual(regels.filter(([,blok])=>/border(?:-width)?:\s*[2-9]px/.test(blok)).map(([kiezer])=>kiezer),['.set-rij input:focus']);
 assert.equal(regels.at(-1)[0],'.set-rij input:focus','de laatste regel, zodat geen andere rand eroverheen komt');
 assert.match(regels.at(-1)[1],/border:\s*2px solid var\(--accent\);\s*outline:\s*0/);
 for(const [pad,rij] of [[SETVAK.web,'.set-rij'],[SETVAK.chat,'.mdk-shell--client .vraag-set']])assert.ok(lees(pad).includes(`${rij}:has(input:focus) `),`${pad}: zolang je in de set typt, is er maar één vak geel`);
 assert.match(lees(SETVAK.iphone),/TrainingVakRand\(geel: actief \|\| \(mist && !typt\), dik: actief\)/);
 assert.match(lees(SETVAK.iphoneChat),/stroke\(actief \|\| \(mist && !typt\) \? Kleur\.accent : Kleur\.lijn, lineWidth: actief \? 2 : 1\)/);
 assert.match(lees(SETVAK.android),/\.vakRand\(actief \|\| \(mist && !typt\), actief\)/);
});

test('de pagina Training: één programma opent meteen de volgende training, meer programma\'s eerst de lijst (nr. 18)',()=>{
 const pagina=zonderCommentaar(metScript(lees('app/programma.html')));
 for(const zin of ['Je volgende training','Liever een andere?','Alle programma’s','Mijn training-data','Schema bouwen'])assert.ok(pagina.includes(zin),zin);
 assert.ok(!pagina.includes('Workoutschema'),'het heet Schema bouwen');
 assert.match(pagina,/trainingKeuze\(/);
});

test('een veld lezen: wat geen bruikbaar getal is, zegt wat je moet typen',()=>{
 assert.equal(leesVeld('reps','12'),12);assert.equal(leesVeld('kg','82,5'),82.5);assert.equal(leesVeld('kg','0'),0);assert.equal(leesVeld('min','12,5'),12.5);
 for(const [veld,waarden,zin] of [['reps',['','0','8,5','8-10','acht','1001'],/^Typ de herhalingen als een heel getal, bijvoorbeeld 10\.$/],['kg',['','-1','zwaar','1501'],/^Typ het gewicht in kg, bijvoorbeeld 42,5\.$/],['min',['','0','1441'],/^Typ het aantal minuten, bijvoorbeeld 20\.$/]])
  for(const waarde of waarden)assert.throws(()=>leesVeld(veld,waarde),fout=>fout.field===veld&&zin.test(fout.message),`${veld}: ${waarde}`);
});

const INDEX={versie:1,oefeningen:{ex_001:'mdk-bench',ex_002:'../kwaad'},videos:{'mdk-bench':{uitleg:true}}};
test('het beeld naast een oefening: uit de eigen video, anders een halter in lijnen',()=>{
 assert.equal(beeldAdres(INDEX,'ex_001'),'/data/oefening-beeld/mdk-bench.jpg');
 for(const zonder of ['ex_002','ex_404','constructor',null])assert.equal(beeldAdres(INDEX,zonder),null,String(zonder));
 assert.equal(beeldAdres(null,'ex_001'),null,'de index laadde niet');
 // De halter staat er altijd onder: laadt het beeld niet, dan blijft die over. Een schermlezer slaat beide over.
 const met=beeldjeHtml(INDEX,'ex_001'),zonder=beeldjeHtml(INDEX,'ex_404');
 assert.match(met,/^<span class="oefening-beeldje" aria-hidden="true"><svg [\s\S]*<img src="\/data\/oefening-beeld\/mdk-bench\.jpg" alt=""[^>]*loading="lazy"[^>]*><\/span>$/);
 assert.match(zonder,/^<span class="oefening-beeldje" aria-hidden="true"><svg [\s\S]*<\/svg><\/span>$/);
 let luister;volgBeeldjes({addEventListener(naam,fn,vangfase){assert.equal(naam,'error');assert.equal(vangfase,true);luister=fn;}});
 let weg=0;const beeld=(binnen,tagName='IMG')=>({target:{tagName,closest:()=>binnen,remove:()=>{weg++;}}});
 luister(beeld({}));assert.equal(weg,1);luister(beeld(null));luister(beeld({},'VIDEO'));assert.equal(weg,1,'andere beelden blijven af');
});
test('de beelden bestaan echt: elke oefening met een video heeft er een',()=>{
 const index=JSON.parse(lees('data/exercise-video/index.json'));
 const zonder=[...new Set(Object.keys(index.oefeningen).map(id=>beeldAdres(index,id)))].filter(adres=>!adres||!existsSync(new URL(`..${adres}`,import.meta.url)));
 assert.deepEqual(zonder,[]);
});

test('de vraag bij een set die niet af is: wat er ontbreekt, één vak, bewaren of weglaten (nr. 1)',async()=>{
 const rij=(set,veld,nummer=1,naam='Push-up')=>({oefening:{id:'ex_005',name_nl:naam},set,nummer,veld});
 const kg=vraagHtml(rij({reps:'15',kg:''},'kg'),{knop:'Bewaren en afronden',lichaamsgewicht:true});
 assert.match(kg,/<h2 id="set-vraag-titel">Set 1 heeft nog geen gewicht<\/h2>/);
 assert.match(kg,/<p class="set-vraag-regel">Push-up, 15 herhalingen\. Enkel je eigen gewicht\? Vul 0 in\.<\/p>/);
 assert.equal(kg.match(/<input/g).length,1);assert.match(kg,/<input type="text" inputmode="decimal"[^>]*aria-label="Set 1 gewicht in kilogram"/);
 assert.doesNotMatch(kg,/value=/,'het vak is leeg: nooit zelf 0 invullen');
 assert.match(kg,/<button type="submit" class="knop">Bewaren en afronden<\/button>\s*<button type="button" class="set-vraag-weg">Set weglaten<\/button>/);
 assert.doesNotMatch(vraagHtml(rij({reps:'8',kg:''},'kg',1,'Back Squat'),{knop:'x'}),/Vul 0 in/,'enkel bij een oefening op lichaamsgewicht');
 const reps=vraagHtml(rij({reps:'',kg:'82.5'},'reps',2,'Bench <b>'),{knop:'Bewaren'});
 assert.match(reps,/Set 2 heeft nog geen herhalingen/);assert.match(reps,/Bench &lt;b&gt;,\u00a082,5\u00a0kg\./);assert.match(reps,/inputmode="numeric"/);
 await gebruikTaal('en');
 try{
  const en=vraagHtml(rij({reps:'15',kg:''},'kg'),{knop:'Save',lichaamsgewicht:true});
  assert.match(en,/Set 1 has no weight yet/);assert.doesNotMatch(en,/herhalingen|gewicht|weglaten/);
 }finally{await gebruikTaal('nl');}
});

test('wat een oefening extra heeft: laadt het niet, dan werkt alles verder zonder',async()=>{
 const goed={versie:1,namen:{'pull-up':'ex_010'},lichaamsgewicht:['ex_010'],gelijk:{ex_001:['ex_002','ex_003','ex_004']}};
 const net=antwoord=>async url=>{assert.equal(url,EXTRA_URL);if(antwoord instanceof Error)throw antwoord;return antwoord;};
 const LIJST=[{id:'ex_001',name_nl:'Bench Press'},{id:'ex_002',name_nl:'Dumbbell Press'},{id:'ex_003',name_nl:'Push-up'},{id:'ex_010',name_nl:'Optrekken'}];
 const zoeker=maakOefenzoeker(LIJST,await laadOefeningExtra(net({ok:true,json:async()=>goed})));
 assert.deepEqual(zoeker.gelijkaardige('ex_001').map(o=>o.name_nl),['Dumbbell Press','Push-up'],'wat niet in de lijst staat, valt weg');
 assert.equal(zoeker.isLichaamsgewicht('ex_010'),true);assert.equal(zoeker.isLichaamsgewicht('ex_001'),false);
 assert.equal(zoeker.vind({exercise_name:'Pull-up'}).id,'ex_010');
 for(const stuk of [{ok:false},new Error('geen verbinding'),{ok:true,json:async()=>{throw new Error('geen JSON');}},{ok:true,json:async()=>null}]){
  const zoeker=maakOefenzoeker(LIJST,await laadOefeningExtra(net(stuk)));
  assert.deepEqual([zoeker.gelijkaardige('ex_001'),zoeker.isLichaamsgewicht('ex_010')],[[],false]);
  assert.equal(zoeker.vind({exercise_id:'ex_001'}).name_nl,'Bench Press','de oefenlijst zelf blijft werken');
 }
});
