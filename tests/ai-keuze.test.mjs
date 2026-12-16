// Het eenmalige keuzevenster voor de AI-functies (assets/ui/ai-keuze-eens.js, 26/11/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {moetVragen,teVragen,keuzeRegels,VENSTER_SLEUTELS,VENSTER_TEKST} from '../assets/ui/ai-keuze-eens.js';
import {aiToestemmingUit,aiKeuze,AI_VERSIE,AI_RONDE,MIN_AI_VERSIE} from '../assets/features/client/consent-model.js';
const KLANT={user:{id:'u1'},profile:{role:'client'}};
const regel=(k,w,versie=AI_VERSIE,created_at='2026-11-26T10:00:00Z')=>({created_at,data:{[k]:w,versie}});

// `regel` is een keuze van voor de nieuwe ronde (zonder `ronde`); `nu` is een keuze sinds 27/11/2026.
const nu=(k,w,created_at='2026-11-27T18:00:00Z')=>({created_at,data:{[k]:w,versie:AI_VERSIE,ronde:AI_RONDE}});
test('het venster komt bij een klant bij wie een functie uit staat en die sinds deze ronde nog niet koos',()=>{
 // Nooit gekozen: beide functies.
 assert.equal(moetVragen(KLANT,aiToestemmingUit([])),true);assert.deepEqual(teVragen(aiToestemmingUit([])),['ai_maaltijd','ai_vraag']);
 assert.equal(moetVragen({...KLANT,profile:{role:'coach'}},aiToestemmingUit([])),false);
 // Alles aan (ook van voor deze ronde): niets, en geen nieuwe keuze nodig.
 const allesAan=aiToestemmingUit([regel('ai_maaltijd','ja'),regel('ai_vraag','ja')]);
 assert.equal(moetVragen(KLANT,allesAan),false);assert.deepEqual(teVragen(allesAan),[]);
 // Vroeger "nee" gezegd in het venster of iets uitgezet op Meer: het venster komt één keer terug, alleen voor wat uit staat.
 assert.deepEqual(teVragen(aiToestemmingUit([regel('ai_maaltijd','nee'),regel('ai_vraag','nee')])),['ai_maaltijd','ai_vraag']);
 assert.deepEqual(teVragen(aiToestemmingUit([regel('ai_maaltijd','ja'),regel('ai_vraag','nee')])),['ai_vraag']);
 assert.deepEqual(teVragen(aiToestemmingUit([regel('ai_vraag','ja')])),['ai_maaltijd'],'alleen de chat aangezet: de foto is nooit gekozen');
 // Een keuze van voor de overstap telt niet: die functie staat uit.
 assert.equal(moetVragen(KLANT,aiToestemmingUit([regel('ai_vraag','ja','2026-11-13')])),true);
 // Sinds deze ronde nee gezegd (in het venster of op Meer): het venster komt niet meer.
 assert.equal(moetVragen(KLANT,aiToestemmingUit([nu('ai_maaltijd','nee'),nu('ai_vraag','nee')])),false);
 assert.deepEqual(teVragen(aiToestemmingUit([nu('ai_maaltijd','nee'),regel('ai_vraag','nee')])),['ai_vraag']);
 // De recentste keuze telt: een oude nee na... een nieuwe ja blijft ja; een nieuwe nee na een oude ja vraagt niet opnieuw.
 assert.equal(moetVragen(KLANT,aiToestemmingUit([regel('ai_maaltijd','ja'),regel('ai_vraag','ja','2026-11-26-anthropic','2026-11-26T09:00:00Z'),nu('ai_vraag','nee')])),false);
 const onbekend=Object.fromEntries(VENSTER_SLEUTELS.map(k=>[k,{aan:true,gekozen:false,onbekend:true}]));
 assert.equal(moetVragen(KLANT,onbekend),false,'niet te lezen: niet vragen');assert.deepEqual(teVragen(null),[]);
});
test('Aanzetten zet aan wat uit staat, Laat uit bewaart een nee voor wat uit staat; wat aan staat blijft, en daarna komt het venster niet meer',()=>{
 let n=0;const id=()=>`id${++n}`;
 const ja=keuzeRegels('u1',true,id),nee=keuzeRegels('u1',false,id);
 assert.deepEqual(ja.map(r=>Object.keys(r.data).filter(k=>VENSTER_SLEUTELS.includes(k))),[['ai_maaltijd'],['ai_vraag']]);
 assert.ok(ja.every(r=>r.user_id==='u1'&&r.data.bron==='app-keuzevenster'&&r.data.versie===AI_VERSIE&&r.data.ronde===AI_RONDE&&r.data.venster_tekst===VENSTER_TEKST));
 assert.deepEqual(ja.map(r=>r.data.ai_maaltijd??r.data.ai_vraag),['ja','ja']);
 assert.deepEqual(nee.map(r=>r.data.ai_maaltijd??r.data.ai_vraag),['nee','nee']);
 assert.ok(!ja.some(r=>'mdktje_bewaren' in r.data),'de gesprekskopie zonder naam blijft een aparte keuze');
 const stand=aiToestemmingUit(ja.map((r,i)=>({created_at:`2026-11-27T19:00:0${i}Z`,data:r.data})));
 assert.equal(stand.ai_maaltijd.aan,true);assert.equal(stand.ai_vraag.aan,true);
 assert.equal(moetVragen(KLANT,stand),false);
 assert.equal(moetVragen(KLANT,aiToestemmingUit(nee.map(r=>({created_at:'2026-11-27T19:00:00Z',data:r.data})))),false);
 // De foto staat aan, de chat uit: het venster vraagt alleen de chat. Laat uit raakt de foto niet aan.
 const voor=[regel('ai_maaltijd','ja'),regel('ai_vraag','nee')],vraag=teVragen(aiToestemmingUit(voor));
 const alleenChat=keuzeRegels('u1',false,id,vraag);
 assert.deepEqual(alleenChat.map(r=>Object.keys(r.data).filter(k=>VENSTER_SLEUTELS.includes(k))),[['ai_vraag']]);
 const na=aiToestemmingUit([...voor,...alleenChat.map(r=>({created_at:'2026-11-27T20:00:00Z',data:r.data}))]);
 assert.equal(na.ai_maaltijd.aan,true,'wat aan stond, blijft aan');assert.equal(na.ai_vraag.aan,false);assert.equal(moetVragen(KLANT,na),false);
 const naJa=aiToestemmingUit([...voor,...keuzeRegels('u1',true,id,vraag).map(r=>({created_at:'2026-11-27T20:00:00Z',data:r.data}))]);
 assert.equal(naJa.ai_maaltijd.aan,true);assert.equal(naJa.ai_vraag.aan,true);
 // De schakelaar op Meer en de knop in de chat schrijven dezelfde ronde: wie daar kiest, krijgt het venster niet meer.
 assert.equal(aiKeuze('ai_maaltijd',false,'x').ronde,AI_RONDE);
 // De versie van de toestemming is niet verhoogd: een eerdere ja blijft gelden.
 assert.equal(AI_VERSIE,'2026-11-26-anthropic');assert.equal(MIN_AI_VERSIE.ai_maaltijd,AI_VERSIE);
});
test('de tekst in het venster is dezelfde als de bewaarde tekst, en noemt Anthropic',()=>{
 const bron=readFileSync(new URL('../assets/ui/ai-keuze-eens.js',import.meta.url),'utf8');
 assert.ok(bron.includes(`t('${VENSTER_TEKST}')`));assert.match(VENSTER_TEKST,/Anthropic \(VS\)/);
 assert.match(bron,/addEventListener\('cancel',ev=>ev\.preventDefault\(\)\)/,'Escape sluit het venster niet');
 // Twee gelijkwaardige knoppen, niets vooraf aangevinkt.
 assert.match(bron,/id="ai-keuze-ja" autofocus>\$\{e\(t\('Aanzetten'\)\)\}<\/button><button type="button" class="knop knop--stil" id="ai-keuze-nee">\$\{e\(t\('Laat uit'\)\)\}/);assert.doesNotMatch(bron,/checked/);
 assert.match(readFileSync(new URL('../assets/ui/shell.js',import.meta.url),'utf8'),/if\(klant\)import\('\.\/ai-keuze-eens\.js'\)/);
});
