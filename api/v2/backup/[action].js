import {OAuth2Client} from 'google-auth-library';
import {serverDependencies} from '../../../lib/server/runtime.mjs';
import {createBackupHandler} from '../../../lib/server/backup-handler.mjs';
import {vercelRequest} from '../../../lib/server/vercel-request.mjs';
const google=new OAuth2Client();let handler;
export default async function(req,res){
 try{handler??=createBackupHandler({...serverDependencies(),coachId:process.env.MDK_BACKUP_COACH_ID,googleSubject:process.env.MDK_BACKUP_GOOGLE_SUB,googleAudience:process.env.MDK_BACKUP_GOOGLE_AUDIENCE,verifyIdentity:async(idToken,audience)=>(await google.verifyIdToken({idToken,audience})).getPayload()});}
 catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:'Google-back-up nog niet beschikbaar.'}));return;}
 return handler(vercelRequest(req),res);
}
