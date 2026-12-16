import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminServices} from '../assets/services/admin-core.js';
const userId='11111111-1111-4111-8111-111111111111',coachId='22222222-2222-4222-8222-222222222222',requestId='33333333-3333-4333-8333-333333333333';
function setup({role='admin',aal='aal1',session=true,results=[]}={}){const calls=[];const services=createAdminServices({client:{rpc:async(name,args)=>{calls.push({name,args});return results.shift()||{data:{items:[],total:0}};}},getSession:async()=>session?{user:{id:userId},role,aal}:null});return {services,calls};}
// Sinds 26/11/2026 kan een coach platformbeheerder zijn (vlag in de databank): de dienst laat een coach door en de
// databank (require_admin) beslist. Een klant of iemand zonder sessie komt nooit tot bij de databank.
test('administrative services reject absent and client before RPC',async()=>{
 for(const options of [{session:false},{role:'client'}]){const {services,calls}=setup(options);await assert.rejects(()=>services.listAdminProfiles());await assert.rejects(()=>services.assignCoach({requestId,userId,coachId,expectedVersion:1}));assert.equal(calls.length,0);}
});
test('admin list validates query and pagination and retains truthful zero page total',async()=>{
 const {services,calls}=setup({results:[{data:{items:[],total:120}}]});assert.deepEqual(await services.listAdminProfiles({query:' Alex ',role:'client',offset:150,limit:25}),{items:[],total:120});assert.deepEqual(calls[0].args,{p_query:'Alex',p_role:'client',p_offset:150,p_limit:25});
 for(const options of [{limit:101},{offset:-1},{query:'a'.repeat(121)},{role:'owner'}])await assert.rejects(()=>services.listAdminProfiles(options),{code:'VALIDATION'});
});
test('eligible coaches paginate past one API page',async()=>{
 const {services,calls}=setup({results:[{data:{items:Array.from({length:100},(_,id)=>({id})),total:101}},{data:{items:[{id:101}],total:101}}]});assert.equal((await services.listEligibleCoaches()).length,101);assert.equal(calls[1].args.p_offset,100);
});
test('mutations send exact UUIDs and optimistic version, returning confirmed profile',async()=>{
 const profile={id:userId,version:2,coach_id:coachId};const {services,calls}=setup({results:[{data:{profile}},{data:{profile:{...profile,role:'coach'}}}]});
 assert.deepEqual(await services.assignCoach({requestId,userId,coachId,expectedVersion:1}),profile);
 assert.deepEqual(calls[0],{name:'admin_assign_coach',args:{p_request_id:requestId,p_user_id:userId,p_expected_version:1,p_coach_id:coachId}});
 await services.changeProfileRole({requestId,userId,role:'coach',expectedVersion:2});assert.equal(calls[1].args.p_role,'coach');
 await assert.rejects(()=>services.changeProfileRole({requestId,userId,role:'admin',expectedVersion:2}),{code:'VALIDATION'});
 await assert.rejects(()=>services.assignCoach({requestId:'bad',userId,coachId,expectedVersion:2}),{code:'VALIDATION'});
});
test('server conflicts have actionable Dutch errors without backend details',async()=>{
 for(const code of ['VERSION_CONFLICT','COACH_HAS_CLIENTS','SELF_ROLE_CHANGE','LAST_ADMIN','REQUEST_CONFLICT']){const {services}=setup({results:[{error:{code:'PT409',message:code,details:'private'}}]});await assert.rejects(()=>services.assignCoach({requestId,userId,coachId:null,expectedVersion:1}),error=>error.code===code&&!error.message.includes('private'));}
 const {services}=setup({results:[{error:{code:'XX000',message:'secret connection string'}}]});await assert.rejects(()=>services.listAdminProfiles(),error=>error.code==='ADMIN_SERVICE_ERROR'&&!error.message.includes('secret'));
});

test('een coach gaat door naar de databank, die zelf beslist of hij platformbeheerder is',async()=>{
 const {services,calls}=setup({role:'coach',results:[{data:null,error:{message:'ADMIN_REQUIRED',code:'PT403'}}]});
 await assert.rejects(()=>services.listAdminProfiles(),{code:'ADMIN_REQUIRED'});
 assert.equal(calls.length,1);
});
