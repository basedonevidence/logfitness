import {aiRoute} from '../../../lib/server/ai-route.mjs';
import {vercelRequest} from '../../../lib/server/vercel-request.mjs';
export default async function handler(req,res){return aiRoute(vercelRequest(req),res);}
