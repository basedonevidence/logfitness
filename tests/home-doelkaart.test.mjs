import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {doelkaartHtml,doelkaartPlek,bewaardeHoogte,watTekst,teGaan,achterTekst,HOOGTE_SLEUTEL,HOOGTE_EERST} from '../assets/features/client/home-doelkaart.js';
import {beginschermStand} from '../assets/services/beginscherm-doelen.js';
import {gebruikTaal} from '../assets/ui/taal.js';

// De kaart "Jouw hoofddoel" (23/12/2026, gelijk aan de twee apps). Op het web staat ze achter een schakelaar in today.js:
// daar staat de knop naar Skool.
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const kaal=html=>html.replace(/<svg[\s\S]*?<\/svg>/g,'').replace(/<[^>]+>/g,'|').replace(/\|+/g,'|').replace(/&nbsp;/g,' ').trim();
const gewicht={soort:'gewicht',eenheid:'kg',huidig:81.4,doel:78.2,rest:3.2,richting:'omlaag',deel:.6,datum:'2026-12-22'};
const klein=[{soort:'stappen',huidig:6420,doel:9000,deel:.71},{soort:'voeding',huidig:851,doel:2300,deel:.37},{soort:'workouts',huidig:2,doel:3,deel:.67}];

test('het hoofddoel: het cijfer groot met Huidig eronder, ernaast het doel en wat er nog te gaan is, zonder datum',()=>{
 const html=doelkaartHtml({hoofddoel:gewicht,klein});
 assert.match(html,/<span class="doelkaart-cijfer">81,4 kg<\/span><span class="doelkaart-wat">Huidig<\/span>/);
 assert.match(html,/<span class="doelkaart-doel"><i>Doel<\/i> 78,2 kg<\/span><span class="doelkaart-rest">-3,2 kg te gaan<\/span>/);
 assert.match(html,/doelkaart-balk--hoofd"><i style="width:60%">/);
 assert.doesNotMatch(kaal(html),/gelogd|december|22/);
 assert.equal((html.match(/<a /g)||[]).length,1);assert.match(html,/href="\/app\/progressie\.html"/);
});

test('de drie kleine doelen: het icoontje voor de waarde, eronder waarvan; de woorden staan er niet, een schermlezer hoort ze wel',()=>{
 const html=doelkaartHtml({hoofddoel:gewicht,klein});
 assert.equal((html.match(/<span class="doelkaart-waarde"><svg/g)||[]).length,3,'het icoontje staat voor de waarde');
 for(const [waarde,achter] of [['6.420','van 9.000'],['851','van 2.300 kcal'],['2','van 3 deze week']])assert.match(html,new RegExp(`<b>${waarde.replace('.','\\.')}</b></span><span class="doelkaart-achter">${achter.replace('.','\\.')}</span>`));
 assert.doesNotMatch(kaal(html),/Stappen|Voeding|Training/);
 assert.equal(html.match(/aria-label="([^"]+)"/)[1],'Jouw hoofddoel, 81,4 kg, Huidig, Doel 78,2 kg, -3,2 kg te gaan, Stappen, 6.420, van 9.000, Voeding, 851, van 2.300 kcal, Training, 2, van 3 deze week');
});

test('randgevallen: niets gelogd, gehaald, een oefening, geen doel, en een klein doel zonder streefgetal',()=>{
 assert.equal(watTekst({...gewicht,huidig:null}),'Gewicht: nog niets gelogd');assert.equal(teGaan({...gewicht,huidig:null}),'');
 assert.equal(teGaan({...gewicht,richting:'gehaald',rest:0}),'Doel gehaald');assert.equal(teGaan({...gewicht,richting:'omhoog'}),'+3,2 kg te gaan');
 assert.equal(watTekst({soort:'oefening',naam:'Squat',huidig:100}),'Squat');assert.equal(watTekst({soort:'workouts',huidig:90}),'Trainingen dit jaar');assert.equal(watTekst({soort:'vet',huidig:20}),'Vetpercentage');
 assert.deepEqual([{soort:'stappen'},{soort:'voeding'},{soort:'workouts'},{soort:'checkin'}].map(achterTekst),['vandaag','kcal vandaag','deze week','deze week']);
 const zonder=doelkaartHtml({hoofddoel:null,klein:[{soort:'stappen',huidig:null,doel:null,deel:null}]});
 assert.match(kaal(zonder),/Je hebt nog geen doel\. Zet er een bij Progressie\./);assert.match(kaal(zonder),/Nog niets\|vandaag/);assert.doesNotMatch(zonder,/doelkaart-balk/,'zonder streefgetal geen balkje');
 // Niets gelogd is geen nul, en een nul is wel een nul.
 assert.match(kaal(doelkaartHtml({hoofddoel:null,klein:[{soort:'workouts',huidig:0,doel:3,deel:0}]})),/\|0\|van 3 deze week/);
 assert.doesNotThrow(()=>doelkaartHtml(null));assert.doesNotThrow(()=>doelkaartHtml({}));
});

test('de kcal van de tegel Voeding tellen ook op de kaart, en tekst van buiten wordt ontsnapt',()=>{
 const html=doelkaartHtml({hoofddoel:gewicht,klein},{kcal:1150});
 assert.match(html,/<b>1\.150<\/b>/);assert.match(html,/doelkaart-balk--klein"><i style="width:50%"/);
 assert.match(doelkaartHtml({hoofddoel:{soort:'oefening',naam:'<img src=x>',eenheid:'kg',huidig:1,doel:2,rest:1,richting:'omhoog',deel:0}}),/&lt;img src=x&gt;/);
});

test('ze leest wat de server geeft (beginschermStand)',()=>{
 const stand=beginschermStand([{valid_from:'2026-11-01',data:{doel_gewicht_kg:78,target_kcal:2300,beginscherm:{hoofddoel:'gewicht',klein:['stappen','voeding','workouts']}}}],{metingen:[{log_date:'2026-11-01',data:{gewicht_kg:82}},{log_date:'2026-12-20',data:{gewicht_kg:80}}],dagboek:[],trainingen:[],voeding:[],programmas:[]},'2026-12-23');
 const tekst=kaal(doelkaartHtml(stand));
 assert.match(tekst,/Jouw hoofddoel.*\|80 kg\|Huidig\|Doel\| 78 kg\|-2 kg te gaan\|/);assert.match(tekst,/Nog niets\|van 2\.300 kcal/);
});

test('zolang ze laadt houdt de kaart de plaats van vorige keer vrij',()=>{
 const plek=waarde=>({getItem:()=>waarde});
 assert.equal(HOOGTE_SLEUTEL,'mdk2-begin-kaart-hoogte');
 assert.equal(bewaardeHoogte(plek('231')),231);
 for(const raar of [null,'','abc','12','9000'])assert.equal(bewaardeHoogte(plek(raar)),HOOGTE_EERST,String(raar));
 assert.equal(bewaardeHoogte(null),HOOGTE_EERST);assert.equal(bewaardeHoogte({getItem(){throw new Error('dicht');}}),HOOGTE_EERST);
 const html=doelkaartPlek(231);assert.match(html,/style="min-height:231px"/);assert.match(html,/aria-hidden="true"/);assert.match(html,/Jouw hoofddoel/);
});

test('in het Engels, met de woorden van de iPhone-app',async()=>{
 await gebruikTaal('en');
 try{assert.equal(kaal(doelkaartHtml({hoofddoel:gewicht,klein})),'|Your main goal |›|81.4 kg|Current|Goal| 78.2 kg|-3.2 kg to go|6,420|of 9,000|851|of 2,300 kcal|2|of 3 this week|');}
 finally{await gebruikTaal('nl');}
});

test('op het web staat de kaart uit, achter één schakelaar; dan wordt er niets extra opgehaald en blijft de knop naar Skool',()=>{
 const vandaag=lees('assets/features/client/today.js');
 assert.match(vandaag,/^const DOELKAART_OP_BEGINSCHERM=false;$/m);
 assert.match(vandaag,/DOELKAART_OP_BEGINSCHERM\?leesStand\('doelen'/);assert.match(vandaag,/DOELKAART_OP_BEGINSCHERM\?import\('\.\/home-doelkaart\.js'\)/);
 assert.doesNotMatch(vandaag,/^import .*home-doelkaart/m);assert.doesNotMatch(lees('app/index.html'),/home-doelkaart/);
 assert.ok(existsSync(new URL('../assets/features/client/home-doelkaart.css',import.meta.url)));
 // De balkjes van de drie kleine doelen staan op één lijn, ook als maar één van de drie regels omslaat.
 const stijl=lees('assets/features/client/home-doelkaart.css');
 assert.match(stijl,/\.doelkaart-rij\{[^}]*align-items:stretch/);assert.match(stijl,/\.doelkaart-balk--klein\{[^}]*margin-top:auto/);
 assert.match(stijl,/\.doelkaart-cijfer\{[^}]*font-family:var\(--font-editorial\);font-size:74px/);
});
