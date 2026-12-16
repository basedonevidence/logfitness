// Local synthetic fixture provisioning only. Never use for a person's account.
import {createClient} from '@supabase/supabase-js';
import {createHmac} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {localSettings} from './local-db.mjs';
const email=process.argv[2];
if(!['admin@mdk.example.test','coach.a@mdk.example.test','coach.b@mdk.example.test'].includes(email))throw Error('Only the fixed local synthetic fixtures are supported.');
function totp(secret){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='';for(const c of secret.replaceAll('=','').toUpperCase())bits+=alphabet.indexOf(c).toString(2).padStart(5,'0');
 const bytes=[];for(let i=0;i+8<=bits.length;i+=8)bytes.push(parseInt(bits.slice(i,i+8),2));
 const time=Buffer.alloc(8);time.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const digest=createHmac('sha1',Buffer.from(bytes)).update(time).digest(),offset=digest.at(-1)&15;
 return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
const settings=localSettings();const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}},admin=createClient(settings.url,settings.serverKey,options);
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const {users}=check(await admin.auth.admin.listUsers({page:1,perPage:100}));const user=users.find(u=>u.email===email);
if(!user||user.user_metadata?.synthetic!==true)throw Error('Fixture missing or not marked synthetic.');
const filename=`.local/${email}.mfa.json`;
let record;try{record=JSON.parse(await readFile(filename,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
if(process.argv.includes('--code')){if(!record||record.userId!==user.id)throw Error('Provision fixture first.');console.log(`Synthetic local fixture TOTP: ${totp(record.secret)}`);}
else if(record){console.log('Synthetic fixture already provisioned.');}
else{
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const client=createClient(settings.url,settings.publicKey,options);
 check(await client.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'}));
 try{
  const factor=check(await client.auth.mfa.enroll({factorType:'totp',friendlyName:'Local synthetic browser QA'}));
  check(await client.auth.mfa.challengeAndVerify({factorId:factor.id,code:totp(factor.totp.secret)}));
  await mkdir('.local',{recursive:true,mode:0o700});await writeFile(filename,JSON.stringify({userId:user.id,factorId:factor.id,secret:factor.totp.secret}),{mode:0o600});
  console.log('Synthetic fixture MFA provisioned; secret stays in ignored .local/.');
 }finally{await client.auth.signOut({scope:'local'});}
}
