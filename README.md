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

## Hosting

Deploy the built Worker with ChatGPT Sites and the D1 binding named `DB`. The schema migration is in `drizzle/0000_login.sql`. Use owner-only site access. The setup route relies on trusted identity headers supplied by Sites. Never trust user-supplied identity headers.

Set these secrets in the hosting environment before deployment.

- `OWNER_EMAIL` matches the owner’s signed-in email in lowercase.
- `CONFIG_KEY` is a base64-encoded random 32-byte encryption key. Preserve it across deployments so existing configuration stays readable.

Visit `/setup` as the owner and connect a dedicated Twilio API key. Verify your phone number by SMS. The first approved verification locks the site to that number. Twilio charges may apply.

Quiz progress stays in each browser. Pushing to GitHub does not redeploy the live site.

## Vercel

Use Node 24 and install dependencies with npm ci. Run node vercel-build.mjs and node tests/vercel.mjs. The Vercel build exposes only public/ and serves protected content from api/index.mjs. Never configure the repository root or worker/ as the static output directory.

Connect a private Vercel Blob store for production authentication state. Set CONFIG_KEY to a random 32-byte base64 value and SETUP_HASH to the base64 SHA-256 digest of a long random owner setup key. Keep the key outside Git. Register via /setup with that key, your mobile number, and a dedicated Twilio API key. The first successful code disables setup. Vercel has separate storage and does not trust ChatGPT identity headers.
