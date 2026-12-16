// Alle rijen van één klant uit één logtabel, bladerend op id.
// De API geeft hoogstens 1000 rijen per verzoek terug (instelling van het gehoste project). Een trouwe
// logger heeft er in een kwartaal meer, en zonder bladeren rekent een rapport dan stil op een deel.
// Daarom: bladeren tot alles binnen is, en bij een fout of een te grote periode een zichtbare fout
// in plaats van een afgekapt rapport.
export const RAPPORT_PAGINA=500,RAPPORT_PLAFOND=60000;
export async function leesAlleRijen(serverClient,tabel,klantId,{van=null,tot=null,pagina=RAPPORT_PAGINA,plafond=RAPPORT_PLAFOND}={}){
 const rijen=[];let na=null;
 for(;;){
  let vraag=serverClient.from(tabel).select('*').eq('user_id',klantId).order('id').limit(pagina);
  if(van)vraag=vraag.gte('log_date',van);
  if(tot)vraag=vraag.lte('log_date',tot);
  if(na!==null)vraag=vraag.gt('id',na);
  const uit=await vraag;
  if(uit?.error)return {rijen:[],fout:'Deze gegevens konden niet worden gelezen.'};
  const blad=uit?.data||[];
  rijen.push(...blad);
  if(blad.length<pagina)return {rijen,fout:null};
  na=blad.at(-1).id;
  if(rijen.length>plafond)return {rijen:[],fout:'Deze periode bevat te veel gegevens voor één rapport. Kies een kortere periode.'};
 }
}
