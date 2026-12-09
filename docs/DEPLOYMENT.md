# Deployment — Vercel (frontend) + Render (backend) + MongoDB Atlas

## 1. MongoDB Atlas
Create a cluster and a database user, then copy the `mongodb+srv://` connection string (database name `ipl_auction`).

## 2. Backend on Render
- New → **Blueprint** → select this repo (uses `render.yaml`), or create a Web Service manually:
  - Root directory: repository root
  - Build: `npm install --omit=dev --workspace server --include-workspace-root`
  - Start: `npm start -w server`
  - Health check: `/api/health`
- Environment variables:
  - `NODE_ENV=production`
  - `MONGODB_URI` = Atlas URI
  - `JWT_SECRET` = 32+ random chars (Blueprint generates one)
  - `CLIENT_ORIGIN` = your Vercel URL, e.g. `https://ipl-auction.vercel.app` (comma-separate several)
  - optional `ADMIN_EMAIL` / `ADMIN_PASSWORD` for the first admin
- Use an always-on instance for real play: free instances sleep, which drops WebSocket connections and
  in-memory timers (state is still restored from MongoDB, paused, on wake).
- Run a **single instance**. Live auction runtimes live in process memory; horizontal scaling would need
  sticky sessions plus a Socket.IO adapter (e.g. Redis) and a distributed lock — not implemented.

## 3. Frontend on Vercel
- Import the repo. Root directory: repository root (the root `vercel.json` sets
  `buildCommand: npm run build -w client`, `outputDirectory: client/dist` and SPA rewrites).
- Environment variable: `VITE_API_URL=https://<your-render-service>.onrender.com`
- Redeploy after changing env vars (Vite inlines them at build time).

## 4. Verify
1. `https://<render>/api/health` → `{ "ok": true }`
2. Open the Vercel URL → Player Database lists players.
3. Create a Solo auction and start it; AI bids should appear within ~2 seconds.
4. Create a Friends room and join from a second browser with the code.

## Secrets
Never commit `.env` files (they are git-ignored). The frontend only ever receives `VITE_API_URL`.
