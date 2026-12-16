import {logRoute} from '../../../lib/server/log-route.mjs';
import {vercelRequest} from '../../../lib/server/vercel-request.mjs';
export default async function handler(req,res){return logRoute(vercelRequest(req),res);}
