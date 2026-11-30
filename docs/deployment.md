# Deployment

- Frontend (React + Vite): Vercel, root directory `frontend`.
- Backend (FastAPI + uv): Render, from `render.yaml` at the repo root.
- Database and auth: the existing hosted Supabase project.

Both services redeploy automatically on every push to `main`.

## Backend on Render

1. Render → New → Blueprint → pick this repo. It reads `render.yaml`.
2. Fill the secret values Render asks for, copied from `backend/.env`.
   `CORS_ORIGINS` is a JSON array with the Vercel URL, e.g. `["https://rihla.vercel.app"]`.
3. Check `https://<service>.onrender.com/health` returns `{"status":"ok"}`.
4. Emails: set `GMAIL_ADDRESS`, `GMAIL_APP_PASSWORD` (a Google app password) and
   `TRIP_APP_URL` (the Vercel URL), then switch `TRIP_EMAILS_ENABLED` to `true`.
   Every email already queued is sent then, including older ones.

## Frontend on Vercel

1. Vercel → Add New → Project → this repo, Root Directory `frontend`.
2. Environment variables:
   - `VITE_API_BASE_URL` = the Render URL
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` = same as `frontend/.env.local`
3. `vercel.json` sends every path to `index.html`, so page refreshes work.

## Supabase

- Authentication → URL Configuration: set Site URL and Redirect URLs to the Vercel URL.
- Make sure every migration in `supabase/` is applied to the hosted project.

## Rules for keys

- Only `VITE_` variables reach the browser. Never put `SUPABASE_SECRET_KEY`,
  `OPENROUTER_API_KEY` or any other API key in a `VITE_` variable.
- Real keys live only in local `.env` files (git-ignored) and the Render/Vercel dashboards.
- Set a spending limit on the OpenRouter key.

## Known limits on the free plan

- The Render service sleeps when idle; the first request after that is slow.
- The disk is temporary: the login-limit and search-cache SQLite files reset on
  each deploy or restart.
