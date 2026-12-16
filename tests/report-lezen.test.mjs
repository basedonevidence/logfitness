import test from 'node:test';
import assert from 'node:assert/strict';
import {leesAlleRijen} from '../lib/server/report-lezen.mjs';

// Nagebootste database die zich gedraagt als de gehoste API: hoogstens `maxRows` rijen per verzoek.
function nepClient(rijen,{maxRows=1000,foutBijVerzoek=0}={}){
 const verzoeken=[];
 return {verzoeken,from(tabel){
  const f={tabel,user:null,van:null,tot:null,na:null,limiet:Infinity,orde:null};
  const q={
   select(){return q;},eq(k,v){if(k==='user_id')f.user=v;return q;},order(k){f.orde=k;return q;},limit(n){f.limiet=n;return q;},
   gte(k,v){if(k==='log_date')f.van=v;return q;},lte(k,v){if(k==='log_date')f.tot=v;return q;},gt(k,v){if(k==='id')f.na=v;return q;},
   then(ok,nok){
    verzoeken.push({...f});
    if(foutBijVerzoek&&verzoeken.length===foutBijVerzoek)return Promise.resolve({data:null,error:{message:'timeout'}}).then(ok,nok);
    let uit=rijen.filter(r=>r.user_id===f.user&&(!f.van||r.log_date>=f.van)&&(!f.tot||r.log_date<=f.tot)&&(f.na===null||r.id>f.na));
    if(f.orde==='id')uit=[...uit].sort((a,b)=>a.id-b.id);
    return Promise.resolve({data:uit.slice(0,Math.min(f.limiet,maxRows)),error:null}).then(ok,nok);
   },
  };
  return q;
 }};
}
const rij=(id,log_date='2026-09-01',user_id='klant')=>({id,user_id,log_date});
// Bewust door elkaar: zonder order('id') zou bladeren rijen overslaan of dubbel tellen.
const veel=n=>Array.from({length:n},(_,i)=>rij(((i*7919)%n)+1));

test('een klant met meer rijen dan één verzoek teruggeeft, krijgt ze allemaal, elk één keer',async()=>{
 const client=nepClient(veel(1820));
 const {rijen,fout}=await leesAlleRijen(client,'nutrition_logs','klant');
 assert.equal(fout,null);assert.equal(rijen.length,1820);
 assert.equal(new Set(rijen.map(r=>r.id)).size,1820);
 assert.equal(client.verzoeken.length,4,'500 per blad: vier verzoeken voor 1820 rijen');
 assert.ok(client.verzoeken.every(v=>v.orde==='id'&&v.limiet===500));
});

test('de oude manier (één verzoek met limit 5000) had 820 rijen gemist',async()=>{
 const client=nepClient(veel(1820));
 const ene=await client.from('nutrition_logs').select('*').eq('user_id','klant').limit(5000);
 assert.equal(ene.data.length,1000,'het plafond van de API, niet de gevraagde 5000');
});

test('periode en klant worden op elk blad toegepast',async()=>{
 const rijen=[...Array.from({length:700},(_,i)=>rij(i+1,'2026-09-10')),...Array.from({length:300},(_,i)=>rij(701+i,'2026-07-01')),...Array.from({length:50},(_,i)=>rij(2000+i,'2026-09-10','andere'))];
 const client=nepClient(rijen);
 const uit=await leesAlleRijen(client,'workout_logs','klant',{van:'2026-08-21',tot:'2026-09-17'});
 assert.equal(uit.rijen.length,700);assert.ok(uit.rijen.every(r=>r.user_id==='klant'&&r.log_date==='2026-09-10'));
 assert.ok(client.verzoeken.every(v=>v.van==='2026-08-21'&&v.tot==='2026-09-17'&&v.user==='klant'));
 const zonder=await leesAlleRijen(nepClient(rijen),'weekly_summaries','klant');
 assert.equal(zonder.rijen.length,1000,'zonder periode: alles van deze klant');
});

test('precies een vol blad vraagt nog één keer na en stopt dan',async()=>{
 const client=nepClient(veel(500));
 const uit=await leesAlleRijen(client,'daily_logs','klant');
 assert.equal(uit.rijen.length,500);assert.equal(client.verzoeken.length,2);
 const leeg=await leesAlleRijen(nepClient([]),'daily_logs','klant');assert.deepEqual(leeg,{rijen:[],fout:null});
});

test('een fout halverwege of een te grote periode geeft een zichtbare fout, geen half resultaat',async()=>{
 const halverwege=await leesAlleRijen(nepClient(veel(1820),{foutBijVerzoek:3}),'nutrition_logs','klant');
 assert.deepEqual(halverwege,{rijen:[],fout:'Deze gegevens konden niet worden gelezen.'});
 const teGroot=await leesAlleRijen(nepClient(veel(1200)),'nutrition_logs','klant',{pagina:100,plafond:1000});
 assert.equal(teGroot.rijen.length,0);assert.match(teGroot.fout,/kortere periode/);
});
