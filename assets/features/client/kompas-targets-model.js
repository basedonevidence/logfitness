// Pure helpers for Kompas nutrition targets: which fields a client may set and how input becomes a new version.
// The database trigger enforces the same rules; the coach-owned fields (fase, doel, adherence, anything else) are carried over unchanged.
export const KOMPAS_TARGET_FIELDS=[
 {key:'target_kcal',label:'Energie (kcal per dag)',max:15000,step:1,alias:null,unit:'kcal'},
 {key:'target_eiwit_g',label:'Eiwit (g per dag)',max:1500,step:0.1,alias:'target_eiwit',unit:'g'},
 {key:'target_kh_g',label:'Koolhydraten (g per dag)',max:3000,step:0.1,alias:'target_kh',unit:'g'},
 {key:'target_vet_g',label:'Vet (g per dag)',max:1000,step:0.1,alias:'target_vet',unit:'g'},
 {key:'target_vezels_g',label:'Vezels (g per dag)',max:300,step:0.1,alias:'target_vezels',unit:'g'},
];
export function currentTargetValue(data,field){
 if(data&&Object.hasOwn(data,field.key)&&data[field.key]!=null&&data[field.key]!=='')return data[field.key];
 if(data&&field.alias&&Object.hasOwn(data,field.alias)&&data[field.alias]!=null&&data[field.alias]!=='')return data[field.alias];
 return '';
}
export function validateKompasTargets(input={},previous={}){
 const data={...(previous&&typeof previous==='object'?previous:{})};
 delete data.authored_by;
 let any=false;
 for(const field of KOMPAS_TARGET_FIELDS){
  const raw=String(input[field.key]??'').trim().replace(',','.');
  const number=raw===''?null:Number(raw);
  if(number!==null&&(!Number.isFinite(number)||number<0||number>field.max||(field.step===1&&!Number.isInteger(number))))throw Error(`${field.label}: kies een getal tussen 0 en ${field.max}${field.step===1?' zonder decimalen':''}.`);
  const value=number===null?null:Math.round(number*10)/10;
  data[field.key]=value;
  if(field.alias&&Object.hasOwn(data,field.alias))data[field.alias]=value;
  if(value!==null)any=true;
 }
 if(!any)throw Error('Vul minstens één voedingsdoel in.');
 return data;
}
export function targetsAuthoredByClient(row){return String(row?.data?.authored_by||'')==='client';}
