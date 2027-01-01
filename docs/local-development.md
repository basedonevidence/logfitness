# Local development

Requires Node 22 or newer, npm and Docker Desktop. Work only in this isolated v2 checkout. The local schema is a fresh development baseline, not a production upgrade.

```sh
npm ci
npx supabase start --exclude realtime,imgproxy,studio,edge-runtime,logflare,vector,supavisor
npm run db:configure
npm run db:seed
npm run dev
```

The app runs at `http://127.0.0.1:4173`, local Supabase at port 54321 and local Mailpit at port 54324. Seed uses fixed synthetic `.example.test` accounts; obtain local OTP messages in Mailpit. Coach/admin logins require MFA. `scripts/fixture-mfa.mjs` is restricted to synthetic local fixture accounts. Never use it with real users.

`db:configure` writes only the local URL and public key to ignored `.env.local`. Server media code reads the local service key internally from the fixed local stack; it is never sent in runtime configuration. Staging requires explicit server-only `MDK_SUPABASE_SERVICE_ROLE_KEY` plus its own validated URL/public key. Known production configuration is rejected.

```sh
npm test
npm run test:integration
npm run test:db
npm run check
npm run build
```

Integration tests need access to the local Docker socket, HTTP services and temporary listener ports. They create and clean up synthetic fixtures; migration tests use disposable databases. SQL RLS scenarios roll back their fixtures. Do not run these suites against production.

`dist/` is a static artifact only. Private media also needs `lib/server`, the authenticated `/api/v2/media/*` routes and Sharp on a Node backend. `scripts/serve.mjs` is a loopback development host, not an internet deployment setup. Restart it after server-module changes; reload the browser after frontend changes.

The service worker caches five public files when it installs. After that it goes to the network first and keeps a copy for offline use of the static files under `/assets/` and `/data/` (not the exercise videos), of `/runtime-config.json` and of the pages under `/app` and `/coach` that were opened. Those files are the same for everyone. API data, photos and signed URLs are never put in that cache. Registrations that could not be sent are separate per-user local drafts; the app sends them when the connection is back.

If stopping the local stack, target this project alone and keep its backup:

```sh
npx supabase stop --project-id mdk-loggen2
```

Do not stop unrelated Docker projects or remove volumes. `.local/`, `.env*` secrets, `work/` SQL iterations and generated outputs are ignored.
