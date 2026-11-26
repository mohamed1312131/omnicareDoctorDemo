# Deploy the doctor demo on Railway

The demo is a static Angular build served by `server-demo.mjs` (Express, already a dependency).
It needs no environment variable, database or backend.

## Check it locally first

```bash
cd OmniCare-DoctorDemo
npm ci                      # only the first time (this folder has its own package-lock.json)
npm run build:doctor-demo   # → dist/doctor-demo
npm run start:doctor-demo   # → http://localhost:8080 opens straight on the dashboard
```

## Option A: Railway CLI, no git repository needed

```bash
npm i -g @railway/cli
cd OmniCare-DoctorDemo
railway login
railway init                # new project, e.g. "omnicare-doctor-demo"
railway up                  # uploads the folder; Railway runs railway.json
railway domain              # creates the public https://…up.railway.app link
```

## Option B: from a GitHub repository

```bash
cd OmniCare-DoctorDemo
git init
git add .
git commit -m "OmniCare doctor demo (static, no login)"
git branch -M main
git remote add origin git@github.com:<your-account>/omnicare-doctor-demo.git
git push -u origin main
```

Then in Railway: New Project → Deploy from GitHub repo → pick the repo. In Settings →
Networking, click **Generate Domain**.

## What Railway runs (`railway.json`, `nixpacks.toml`)
- Node 22. Railway runs `npm ci` itself (install step), then `npm run build:doctor-demo`, then `npm run start:doctor-demo`. Do not add `npm ci` to the build command: it fails with `EBUSY … node_modules/.cache`.
- Health check: `GET /healthz`.
- `PORT` is provided by Railway.

## Good to know before sending the link
- HTTPS is required (the consultation screen uses `crypto.randomUUID`); Railway domains are HTTPS.
- Each visitor gets their own copy of the data in their browser. Changes stay for the day in that
  browser.
- `https://<domain>/?reset` starts the visitor's demo over from fresh data.
- The site sends `X-Robots-Tag: noindex`, so search engines don't list it.
