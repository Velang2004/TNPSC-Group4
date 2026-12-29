# TNPSC Group4

Tamil and English Group IV practice with 15 timed papers, 2,000 original questions, explanations, light and dark themes, and a mobile layout. Days 6–10 reuse the first five papers for revision.

The source contains all questions and answers. Keep the repository private for restricted access. Deploy only the server-side Worker. Serving the worker source directory directly would bypass the SMS login.

## Build and test

Use Node.js 24. No third-party packages are required. From the project root, copy `.openai/hosting.example.json` to `.openai/hosting.json` and replace the placeholder with your Sites project ID. Then run

```sh
node build.mjs
node --check dist/server/index.js
node tests/login.mjs
```

The test uses in-memory SQLite and simulated Twilio responses. It sends no SMS.

## SMS login

Set these once in Vercel Project Settings → Environment Variables for Production, mark them sensitive, then redeploy. For local development copy .env.example to .env.local. Never commit real credentials. Vercel does not automatically receive local secret files.

- OWNER_PHONE holds the only allowed phone number in international format, including +91 for India.
- TWILIO_API_KEY_SID begins with SK.
- TWILIO_API_KEY_SECRET is the secret for that API key.
- TWILIO_VERIFY_SERVICE_SID begins with VA. Use a Twilio Verify service in the same account with six-digit SMS codes.

Both / and /setup display the mobile login. The former setup key has no role in this version. Indian mobile numbers can be entered as ten digits or with the +91 prefix. Only the server contacts Twilio. Trial accounts may require recipient verification. SMS charges may apply. Changing the configured credentials or phone invalidates existing sessions.

## Vercel

Run npm ci, node vercel-build.mjs and node tests/vercel.mjs. Connect a private Blob store for production login state. Only public/ is static. The server function gates quiz content and stores session hashes, challenge references and rate limits. Quiz progress stays in the browser.

## Sites

For the alternate Sites build, configure the same four runtime secrets and bind DB to D1. Use the migration in drizzle/. GitHub pushes do not redeploy Sites.
