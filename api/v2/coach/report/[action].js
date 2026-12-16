import {reportRoute} from '../../../../lib/server/report-route.mjs';
import {vercelRequest} from '../../../../lib/server/vercel-request.mjs';
export default async function handler(req,res){
 return reportRoute(vercelRequest(req),res);
}
