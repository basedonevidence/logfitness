import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createLogHandler} from '../lib/server/log-handler.mjs';
import {nepDatabank,vraagRoute} from './helpers/nep-databank.mjs';
import {klantSam} from './helpers/klant-sam.mjs';

// De voorbeelden in docs/api-app11.md zijn de echte antwoorden voor Sam, een verzonnen klant. De bouwers van de apps
// gaan daarop af, dus een veld dat hier verandert, moet ook daar veranderen. Opnieuw zetten:
//   SCHRIJF_DOCS=1 node --test tests/api-app11-docs.test.mjs
const pad=new URL('../docs/api-app11.md',import.meta.url),ik='11111111-1111-4111-8111-111111111111',vandaag='2026-12-22';
const VERZOEKEN={
 'dagboek-kaart':{adres:`dagboek-kaart?datum=${vandaag}&vandaag=${vandaag}`},
 dagboek:{adres:'dagboek',body:{log_date:vandaag,velden:{energie:8,notities:'Goed geslapen.'}}},
 progressie:{adres:`progressie?vandaag=${vandaag}&taal=nl`},
 'progressie-gewicht':{adres:`progressie-gewicht?vandaag=${vandaag}&taal=nl`},
 opening:{adres:`opening?vandaag=${vandaag}&uur=13&taal=nl`},
 'eten-vaak':{adres:`eten-vaak?datum=${vandaag}&maaltijd=lunch&vandaag=${vandaag}&taal=nl`},
 'progressie-kracht':{adres:`progressie-kracht?vandaag=${vandaag}&taal=nl`},
};

// Kort en leesbaar: wat op één regel past, staat op één regel, en van een lange lijst staan er twee.
const BREED=190;
function kort(waarde,inspring=''){
 const regel=JSON.stringify(waarde,null,1).replace(/\n\s*/g,' ').replace(/([[{]) /g,'$1 ').replace(/\[ ([^[\]{}]*) \]/g,'[$1]');
 if(waarde===null||typeof waarde!=='object'||inspring.length+regel.length<=BREED)return regel;
 const dieper=`${inspring}  `;
 if(Array.isArray(waarde)){
  const toon=waarde.length>3?waarde.slice(0,2):waarde,stukken=toon.map(w=>`${dieper}${kort(w,dieper)}`);
  if(toon.length<waarde.length)stukken.push(`${dieper}… nog ${waarde.length-toon.length}`);
  return `[\n${stukken.join(',\n')}\n${inspring}]`;
 }
 return `{\n${Object.entries(waarde).map(([sleutel,w])=>`${dieper}${JSON.stringify(sleutel)}: ${kort(w,dieper)}`).join(',\n')}\n${inspring}}`;
}

test('docs/api-app11.md toont de echte antwoorden',async()=>{
 const sam=nepDatabank({ik,metadata:{},tabellen:{...klantSam({vandaag,userId:ik}),profiles:[{id:ik,role:'client',voornaam:'Sam'}]}});
 const handler=createLogHandler({userClientForToken:sam.userClientForToken,now:()=>Date.parse(`${vandaag}T11:00:00Z`)});
 let tekst=readFileSync(pad,'utf8');
 const blokken=[...tekst.matchAll(/<!-- voorbeeld: ([\w-]+) -->\n```json\n([\s\S]*?)```/g)];
 assert.deepEqual(blokken.map(b=>b[1]).sort(),Object.keys(VERZOEKEN).sort(),'elk verzoek heeft een voorbeeld in het document');
 for(const [blok,naam,staat] of blokken){
  const {adres,body=null}=VERZOEKEN[naam],antwoord=await vraagRoute(handler,`/api/v2/log/${adres}`,{body});
  assert.equal(antwoord.status,200,`${naam}: ${JSON.stringify(antwoord.body)}`);
  const hoort=`${kort(antwoord.body.data)}\n`;
  if(process.env.SCHRIJF_DOCS)tekst=tekst.replace(blok,()=>`<!-- voorbeeld: ${naam} -->\n\`\`\`json\n${hoort}\`\`\``);
  else assert.equal(staat,hoort,`${naam}: het voorbeeld klopt niet meer; zet het opnieuw met SCHRIJF_DOCS=1`);
 }
 if(process.env.SCHRIJF_DOCS)writeFileSync(pad,tekst);
});
