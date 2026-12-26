// Het keuzevenster voor de AI-functies (assets/ui/ai-keuze-eens.js, 26/11/2026) en de toestemming in de chat.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {moetVragen,teVragen,keuzeRegels,vraagAiKeuze,VENSTER_SLEUTELS,VENSTER_TEKST,KORTE_VRAAG} from '../assets/ui/ai-keuze-eens.js';
import {aiToestemmingUit,aiKeuze,AI_SCOPES,AI_VERSIE,AI_RONDE,MIN_AI_VERSIE} from '../assets/features/client/consent-model.js';
import {eisMaaltijdAi,eisFotoAi,vergeetAiToestemming,MAALTIJD_AI_UIT,FOTO_AI_UIT} from '../assets/features/client/ai-toestemming.js';
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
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
});

// --- wanneer het venster komt (22/12/2026, nr. 7 van de werklijst) ------------------------------------------------
test('het venster komt niet meer bij het openen van de app, maar bij de eerste foto of beschrijving van eten',async()=>{
 const schil=lees('assets/ui/shell.js');
 assert.doesNotMatch(schil,/import\('\.\/ai-keuze-eens\.js'\)|vraagAiKeuze/,'de schil opent het niet meer');
 // Wie nog nooit koos: de app vraagt het, en gaat pas door na een ja.
 const JA=[{created_at:'2026-12-22T10:00:00Z',data:{...aiKeuze('ai_maaltijd',true,'e1')}}],NEE=[{created_at:'2026-12-22T10:00:00Z',data:{...aiKeuze('ai_maaltijd',false,'e1')}}];
 const klant=rijen=>{const staat={rijen,lezingen:0,gevraagd:0};staat.lees=async()=>{staat.lezingen++;return staat.rijen;};staat.kies=nieuw=>async()=>{staat.gevraagd++;if(nieuw)staat.rijen=nieuw;};return staat;};
 vergeetAiToestemming();let k=klant([]);
 await eisMaaltijdAi('u1',k.lees,k.kies(JA));
 assert.deepEqual([k.gevraagd,k.lezingen],[1,2],'één keer gevraagd, en daarna opnieuw gelezen wat er bewaard is');
 await eisMaaltijdAi('u1',k.lees,k.kies(null));assert.equal(k.gevraagd,1,'de volgende foto vraagt niets meer');
 // Nee, of geen keuze (het venster lukte niet): niets gaat door, met de zin van de server.
 vergeetAiToestemming();k=klant([]);await assert.rejects(()=>eisMaaltijdAi('u1',k.lees,k.kies(NEE)),{message:MAALTIJD_AI_UIT});assert.equal(k.gevraagd,1);
 vergeetAiToestemming();k=klant([]);await assert.rejects(()=>eisMaaltijdAi('u1',k.lees,k.kies(null)),{message:MAALTIJD_AI_UIT});
 // Een foto naar het MDK'tje: dezelfde schakelaar, met de zin van de chatroute.
 vergeetAiToestemming();k=klant([]);await assert.rejects(()=>eisFotoAi('u1',k.lees,k.kies(NEE)),{message:FOTO_AI_UIT});
 assert.ok(lees('lib/server/vraag-handler.mjs').includes(`'${FOTO_AI_UIT}'`),'dezelfde zin als de server');
 // Zette de klant het intussen op een ander toestel aan, dan gaat de foto door zonder dat hij opnieuw kiest.
 vergeetAiToestemming();k=klant([]);await assert.rejects(()=>eisMaaltijdAi('u1',k.lees,k.kies(null)));k.rijen=JA;await eisMaaltijdAi('u1',k.lees,k.kies(null));
 vergeetAiToestemming();
 // In de chat gebeurt dat voor de foto klaarstaat, dus voor er iets verkleind of verstuurd wordt.
 const chat=lees('assets/features/client/vraag.js'),kies=chat.slice(chat.indexOf('async function kiesFoto('),chat.indexOf('function openVoeding('));
 assert.ok(kies.indexOf('await eisFotoAi(gebruiker,listAllRecords);')>0&&kies.indexOf('await eisFotoAi(')<kies.indexOf('await verkleinFoto('));
});
test('het venster vraagt niets aan wie al koos, aan een coach of als de keuze niet te lezen is; mislukt het, dan staat er geen keuze',async()=>{
 const diensten=(sessie,rijen)=>({getSession:async()=>sessie,listAllRecords:async()=>{if(rijen instanceof Error)throw rijen;return rijen;},saveRecord:async()=>assert.fail('er valt niets te bewaren')});
 const alles=[...VENSTER_SLEUTELS].map((k,i)=>({created_at:`2026-12-0${i+1}T10:00:00Z`,data:aiKeuze(k,true,`e${i}`)}));
 for(const [naam,d] of [['alles aan',diensten(KLANT,alles)],['coach',diensten({...KLANT,profile:{role:'coach'}},[])],['niet aangemeld',diensten(null,[])],['niet te lezen',diensten(KLANT,new Error('geen verbinding'))]]){
  vergeetAiToestemming();assert.equal(await vraagAiKeuze({diensten:d,doc:null}),false,naam);
 }
 // Zonder document lukt het tonen niet: geen keuze, en de volgende keer opnieuw.
 vergeetAiToestemming();assert.equal(await vraagAiKeuze({diensten:diensten(KLANT,[]),doc:null}),false);vergeetAiToestemming();
});

// --- de toestemming in de chat (nr. 13) --------------------------------------------------------------------------------
test('in de chat vraagt het MDK’tje de toestemming in één korte zin, met de volledige uitleg achter Lees meer; versie en bewijs blijven wat ze waren',()=>{
 const chat=lees('assets/features/client/vraag.js'),blok=chat.slice(chat.indexOf('function toonAanzetten('),chat.indexOf('\nasync function start('));
 assert.ok(blok.includes("t('Mag ik je logboek lezen? Dan denk ik mee over je training en je eten. Je logboek gaat daarvoor naar Anthropic, in de VS. Je kan dit altijd weer uitzetten bij Meer.')"));
 assert.equal(KORTE_VRAAG,false,'de korte vraag gaat pas live als Maxime ze nagelezen heeft');
 assert.match(blok,/t\('Lees meer'\)/);assert.match(blok,/t\(VENSTER_TEKST\)/);assert.match(blok,/t\(scope\.title\)/);assert.match(blok,/privacy\.href=privacyAdres\(\);/);
 // De keuze zelf: alleen de chat, met de versie van voordien en de volledige uitleg als bewijs.
 assert.match(blok,/aiKeuze\('ai_vraag',true,crypto\.randomUUID\(\),\{bron:'app-chat',context:'MDK Personal Coaching · Jouw MDK’tje',vensterTekst:VENSTER_TEKST\}\)/);
 const uit=aiKeuze('ai_vraag',true,'e1',{bron:'app-chat',context:'MDK Personal Coaching · Jouw MDK’tje',vensterTekst:VENSTER_TEKST});
 assert.deepEqual(uit,{type:'ai-toestemming',ai_vraag:'ja',versie:'2026-11-26-anthropic',ronde:2,bron:'app-chat',standaard:'uit',client_event_id:'e1',context:'MDK Personal Coaching · Jouw MDK’tje',scope_text:{ai_vraag:AI_SCOPES.find(s=>s.key==='ai_vraag').title},venster_tekst:VENSTER_TEKST});
 assert.equal('ai_maaltijd' in uit,false,'de korte zin zegt niets over foto’s: die toestemming komt bij de eerste foto');
 // Wie de chat al aanzette, kiest niet opnieuw: de server zegt het bij de status, en alleen `false` toont de vraag.
 assert.match(chat,/if\(beschikbaar&&isKlant&&status\.toestemming===false\)\{toonAanzetten\(sessie\);return;\}/);
});
