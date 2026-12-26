import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startTik,tikDoel,TIK_DOEL,TIK_TIJDEN} from '../assets/ui/tik.js';

const lees=pad=>readFileSync(new URL(pad,import.meta.url),'utf8');

// --- nagebootst document met een klok die de test zelf vooruitzet -----------------------------------------
function knop({disabled=false,ariaDisabled=null,inert=false,past=true}={}){
 const klassen=new Set();
 const el={disabled,classList:{add:(...k)=>k.forEach(x=>klassen.add(x)),remove:(...k)=>k.forEach(x=>klassen.delete(x)),contains:k=>klassen.has(k)},
  getAttribute:naam=>naam==='aria-disabled'?ariaDisabled:null,
  closest:kiezer=>kiezer===TIK_DOEL?(past?el:null):kiezer==='[inert]'?(inert?{}:null):null,
  get klassen(){return [...klassen].sort().join(' ');}};
 return el;
}
function omgeving(){
 let tijd=0,volgnummer=0;const timers=new Map(),luisteraars={},html=new Set(),venster={};
 const doc={addEventListener:(soort,fn,opties)=>{luisteraars[soort]={fn,opties};},documentElement:{classList:{add:k=>html.add(k),remove:k=>html.delete(k)}},defaultView:{addEventListener:(soort,fn)=>{venster[soort]=fn;}},querySelectorAll:()=>doc.ingedrukt||[]};
 const opties={nu:()=>tijd,straks:(fn,ms)=>{const id=++volgnummer;timers.set(id,{fn,op:tijd+ms});return id;},stop:id=>timers.delete(id)};
 function verder(ms){
  const einde=tijd+ms;
  for(;;){const volgende=[...timers.entries()].filter(([,t])=>t.op<=einde).sort((a,b)=>a[1].op-b[1].op)[0];if(!volgende)break;timers.delete(volgende[0]);tijd=volgende[1].op;volgende[1].fn();}
  tijd=einde;
 }
 startTik(doc,opties);
 const stuur=(soort,extra={})=>luisteraars[soort].fn({button:0,isPrimary:true,pointerType:'mouse',...extra});
 return {doc,luisteraars,venster,html,verder,stuur,timers};
}

test('tikdoel: knoppen, links, pillen en rijen wel; uitgeschakeld of inert niet',()=>{
 assert.equal(TIK_DOEL,'a[href],button,summary,[role="button"],.pill,.zoek-rij');
 const gewoon=knop();
 assert.equal(tikDoel(gewoon),gewoon);
 assert.equal(tikDoel(knop({disabled:true})),null);
 assert.equal(tikDoel(knop({ariaDisabled:'true'})),null);
 assert.equal(tikDoel(knop({inert:true})),null);
 assert.equal(tikDoel(knop({past:false})),null);
 assert.equal(tikDoel(null),null);assert.equal(tikDoel({}),null);
 // Een label rond een keuzerondje of vinkje telt ook; een gewoon label niet.
 const metKeuze={disabled:undefined,getAttribute:()=>null,querySelector:()=>({}),closest:()=>null};
 assert.equal(tikDoel({closest:k=>k==='label'?metKeuze:null}),metKeuze);
 assert.equal(tikDoel({closest:k=>k==='label'?{querySelector:()=>null}:null}),null);
});

test('met de muis: meteen ingedrukt, na het loslaten veert de knop terug en blijft er niets hangen',()=>{
 const o=omgeving(),el=knop();
 assert.ok(o.html.has('tik-aan'),'de stijl weet dat de module loopt');
 for(const soort of ['pointerdown','pointerup','pointercancel'])assert.deepEqual(o.luisteraars[soort].opties,{passive:true,capture:true},soort);
 o.stuur('pointerdown',{target:el});
 assert.equal(el.klassen,'tik');
 o.verder(400);assert.equal(el.klassen,'tik','blijft ingedrukt zolang de knop vastgehouden wordt');
 o.stuur('pointerup');
 assert.equal(el.klassen,'tik-los');
 o.verder(TIK_TIJDEN.los);assert.equal(el.klassen,'');
 assert.equal(o.timers.size,0,'geen wachtende timers meer');
});

test('een heel korte tik blijft minstens even zichtbaar',()=>{
 const o=omgeving(),el=knop();
 o.stuur('pointerdown',{target:el});o.verder(20);o.stuur('pointerup');
 assert.equal(el.klassen,'tik','nog ingedrukt: de tik was te kort om te zien');
 o.verder(TIK_TIJDEN.zichtbaar-20);assert.equal(el.klassen,'tik-los');
 o.verder(TIK_TIJDEN.los);assert.equal(el.klassen,'');
});

test('met de vinger: de indruk wacht even, zodat scrollen geen knoppen laat flikkeren',()=>{
 const o=omgeving(),el=knop();
 // Scrollen: de aanraking wordt geannuleerd voor de indruk er is.
 o.stuur('pointerdown',{target:el,pointerType:'touch'});
 assert.equal(el.klassen,'');
 o.verder(TIK_TIJDEN.wachtAanraking-10);o.stuur('pointercancel');
 o.verder(1000);assert.equal(el.klassen,'','scrollen toont niets');assert.equal(o.timers.size,0);
 // Vasthouden: na de korte wachttijd is de knop ingedrukt.
 o.stuur('pointerdown',{target:el,pointerType:'touch'});o.verder(TIK_TIJDEN.wachtAanraking);
 assert.equal(el.klassen,'tik');
 // Daarna toch scrollen: meteen loslaten, zonder de minimumtijd af te wachten.
 o.stuur('pointercancel');assert.equal(el.klassen,'tik-los');
 o.verder(TIK_TIJDEN.los);assert.equal(el.klassen,'');
 // Een snelle tik met de vinger: bij het loslaten alsnog tonen.
 o.stuur('pointerdown',{target:el,pointerType:'touch'});o.verder(15);o.stuur('pointerup');
 assert.equal(el.klassen,'tik');
 o.verder(TIK_TIJDEN.zichtbaar);assert.equal(el.klassen,'tik-los');
 o.verder(TIK_TIJDEN.los);assert.equal(el.klassen,'');assert.equal(o.timers.size,0);
});

test('wat niet reageert: uitgeschakelde knop, rechtermuisknop, tweede vinger, lege plek',()=>{
 const o=omgeving();
 for(const gebeurtenis of [{target:knop({disabled:true})},{target:knop(),button:2},{target:knop(),isPrimary:false},{target:knop({past:false})}]){
  o.stuur('pointerdown',gebeurtenis);o.verder(200);
  assert.equal(gebeurtenis.target.klassen,'');
  o.stuur('pointerup');o.verder(500);assert.equal(gebeurtenis.target.klassen,'');
 }
 o.stuur('pointerup');o.stuur('pointercancel');   // loslaten zonder indruk doet niets
 assert.equal(o.timers.size,0);
});

test('vangnetten: een gemist loslaten, een tweede indruk en terugkomen uit de geschiedenis',()=>{
 const o=omgeving(),eerste=knop(),tweede=knop();
 // Het loslaten bereikt de pagina nooit: na hoogstens drie seconden gaat de knop zelf terug.
 o.stuur('pointerdown',{target:eerste});o.verder(TIK_TIJDEN.hoogstens);
 assert.equal(eerste.klassen,'tik-los');o.verder(TIK_TIJDEN.los);assert.equal(eerste.klassen,'');
 // Een nieuwe indruk terwijl de vorige nog vastzit: de vorige gaat los.
 o.stuur('pointerdown',{target:eerste});o.stuur('pointerdown',{target:tweede});
 assert.equal(eerste.klassen,'tik-los');assert.equal(tweede.klassen,'tik');
 o.stuur('pointerup');o.verder(TIK_TIJDEN.zichtbaar+TIK_TIJDEN.los);
 assert.equal(eerste.klassen,'');assert.equal(tweede.klassen,'');assert.equal(o.timers.size,0);
 // Pagina terug uit de geschiedenis van de browser: geen ingedrukte knop.
 const blijver=knop();blijver.classList.add('tik');o.doc.ingedrukt=[blijver];
 o.venster.pageshow({persisted:false});assert.equal(blijver.klassen,'tik');
 o.venster.pageshow({persisted:true});assert.equal(blijver.klassen,'');
});

test('de gele rand is er voor het toetsenbord: na een tik of een veeg is hij weg, met Tab of een pijl komt hij terug',()=>{
 const o=omgeving(),heeft=()=>o.html.has('met-vinger');
 assert.equal(heeft(),false,'wie nog niets aanraakte, ziet de rand');
 // Ook een veeg over een lege plek telt, en een tweede vinger.
 o.stuur('pointerdown',{target:null,pointerType:'touch'});assert.equal(heeft(),true);
 o.stuur('keydown',{key:'a'});o.stuur('keydown',{key:'Enter'});assert.equal(heeft(),true,'typen op het scherm is geen toetsenbord');
 o.stuur('keydown',{key:'Tab'});assert.equal(heeft(),false);
 o.stuur('pointerdown',{target:knop(),isPrimary:false});assert.equal(heeft(),true);
 o.stuur('keydown',{key:'ArrowDown'});assert.equal(heeft(),false);
 assert.match(lees('../assets/stijl.css'),/\n\.met-vinger \.mdk-shell--client :is\([^)]*\):focus-visible\{outline:0!important\}/);
});

// --- de stijl en de inhaakpunten ----------------------------------------------------------------------------
test('de beweging staat alleen in de klant-scope en valt weg bij minder beweging',()=>{
 const css=lees('../assets/stijl.css'),start=css.indexOf('/* Beweging in de klant-app (11/11)');
 assert.ok(start>0,'het blok bestaat');
 const blok=css.slice(start).replace(/\/\*[\s\S]*?\*\/\n?/g,'');
 assert.equal(css.slice(0,start).split('\n').length-1,74,'de gedeelde regels erboven zijn niet aangeraakt (74 regels)');
 // Elke regel is een klantregel, een @keyframes met eigen voorvoegsel, of de uitzondering voor minder beweging.
 const regels=blok.split('\n').filter(Boolean);
 for(const regel of regels){
  if(regel.startsWith('@keyframes')){assert.match(regel,/^@keyframes mdk-kl-[a-z]+\{/);continue;}
  if(regel.startsWith('@media')){assert.match(regel,/^@media \((prefers-reduced-motion:reduce|hover:hover|hover:none)\)\{/);
   for(const selector of regel.slice(regel.indexOf('{')+1).split('}').filter(s=>s.includes('{')).map(s=>s.slice(0,s.indexOf('{'))))assert.match(selector,/^\.mdk-shell--client /,selector);
   continue;}
  for(const selector of regel.slice(0,regel.indexOf('{')).split(/,(?![^(]*\))/))assert.match(selector.trim(),/^((\.(tik-aan|met-vinger) )?\.mdk-shell--client |:root:has\(\.mdk-shell--client\)::view-transition-(old|new)\(root\)$)/,`buiten de klant-scope: ${selector}`);
 }
 assert.doesNotMatch(blok,/mdk-shell--coach|:root(?!:has\(\.mdk-shell--client\))|\bbody\b/);
 assert.match(blok,/\.mdk-shell--client \.tik\.tik\{scale:\.96;filter:brightness\(1\.12\)/);
 assert.match(blok,/@media \(prefers-reduced-motion:reduce\)\{\.mdk-shell--client \.tik\.tik\{scale:none\}\.mdk-shell--client dialog\[open\]::backdrop\{animation:none\}\}/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\*\{scroll-behavior:auto!important;transition:none!important;animation:none!important\}\}/,'de algemene regel waar dit blok op steunt staat er nog');
 // Een blad dat zelf het toetsenbord volgt, mag alleen vervagen: geen beweging op de transform van een dialog.
 assert.doesNotMatch(blok,/dialog[^{]*\{[^}]*(translate|transform|mdk-kl-blad|mdk-kl-in)/);
 assert.doesNotMatch(blok,/(?<![-\w])transform:(?!none)/,'geen nieuwe transform: scale en translate laten bestaande transforms met rust');
 assert.match('a{text-transform:uppercase}',/transform:/);assert.doesNotMatch('a{text-transform:uppercase}',/(?<![-\w])transform:(?!none)/,'text-transform is een andere eigenschap');assert.match('a{transform:scale(2)}',/(?<![-\w])transform:(?!none)/);
 // De gele knop blijft leesbaar bij hover; het venster Toevoegen en het inlogscherm houden hun eigen knoppen.
 assert.match(blok,/\.mdk-shell--client \.knop:not\(\.knop--stil\):not\(\.acties \.knop\):not\(\.inlog \.knop\):hover:not\(:disabled\)\{background:var\(--accent\);border-color:transparent\}/);
});

test('de module laadt alleen in de klant-app en de chat merkt alleen nieuwe berichten',()=>{
 const shell=lees('../assets/ui/shell.js');
 assert.match(shell,/\n if\(!coach\)import\('\.\/tik\.js'\)\.then\(\(\{startTik\}\)=>startTik\(\)\)\.catch\(\(\)=>\{\}\);\n/);
 assert.equal(shell.match(/tik\.js/g).length,1);
 assert.doesNotMatch(lees('../assets/ui/tik.js'),/^import /m,'de module heeft zelf niets nodig');
 const vraag=lees('../assets/features/client/vraag.js');
 assert.match(vraag,/berichten\.map\(\(b,i\)=>bericht\(b,false,i>=getoond,nrVan\(i\)\)\)/);assert.match(vraag,/getoond=berichten\.length;wachtGetoond=bezig;/);
});
