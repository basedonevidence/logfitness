import {coachRoute} from '../../../lib/server/coach-route.mjs';
import {vercelRequest} from '../../../lib/server/vercel-request.mjs';
export default async function handler(req,res){
 return coachRoute(vercelRequest(req),res);
}
