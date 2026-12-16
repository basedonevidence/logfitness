import {accountRoute} from '../../../lib/server/account-route.mjs';
import {vercelRequest} from '../../../lib/server/vercel-request.mjs';
export default async function handler(req,res){return accountRoute(vercelRequest(req),res);}
