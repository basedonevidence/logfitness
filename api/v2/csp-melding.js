import {createCspMeldingHandler} from '../../lib/server/csp-melding.mjs';
import {vercelRequest} from '../../lib/server/vercel-request.mjs';
const meld=createCspMeldingHandler();
export default async function handler(req,res){return meld(vercelRequest(req),res);}
