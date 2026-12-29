# ♠ BLUFF — multiplayer Cheat / I Doubt It

A real-time, 3–6 player web game of **Bluff**. Lay your cards face down, declare a
rank, and lie with a straight face — or call someone's bluff and make them eat
the pile. The server is the single source of truth and never reveals hidden cards.

**Made by Vijender.**

## Tech stack

- **Node.js + Express** — HTTP server + serves the frontend
- **Socket.IO** — real-time, two-way events over WebSocket
- **Vanilla HTML / CSS / JS** — no build step, no framework

> This is already a **single deployment**: one Node process serves both the
> website (`/public`) and the live game socket on the same port. There is no
> separate backend to host.

## Run locally

```bash
npm install
npm start
# open http://localhost:3000
```

Create a room, share the 4-letter code or the invite link, and play. To test a
rejoin: join a game, refresh the tab, then click **Join table** with the same
name — your hand and seat are restored.

## Deploy free on the internet

Bluff needs a host that keeps a **long-running Node process with WebSockets**.
Serverless platforms (Vercel/Netlify functions) are **not** suitable for
Socket.IO, because each request is short-lived and stateless. Use a host that
runs a persistent server:

### Recommended — Render.com (free, zero code changes)

1. Push this folder to a **GitHub** repo (the repo root should contain
   `package.json` and `server.js`).
2. On [render.com](https://render.com): **New + → Web Service** → connect the repo.
3. Settings:
   - **Build command:** `npm install`
   - **Start command:** `node server.js`
   - Render provides the `PORT` env var automatically (the server reads it).
4. Deploy. You get a public `https://<your-app>.onrender.com` URL.

This repo also includes [`render.yaml`](render.yaml), so you can instead pick
**New + → Blueprint** for a one-click setup.

> Free Render instances sleep after ~15 min idle and cold-start in ~30–60s on
> the next visit — fine for casual play.

### Other free options (same idea, all support WebSockets)

| Host | Notes |
|------|-------|
| **Railway** | `railway up`; generous starter usage |
| **Fly.io** | `fly launch`; runs a small always-on VM |
| **Koyeb** | Free web service, Git deploy |
| **Glitch / Replit** | Easiest for quick demos; may sleep when idle |

### About Next.js / Vercel

Converting to Next.js does **not** simplify this — Socket.IO still needs a
persistent server, which Vercel's serverless functions don't provide. You would
end up running a custom Next.js server on Render/Railway anyway, with more
moving parts. Keep the current single-process stack.

## Project layout

```
Bluff/
├── server.js          # game engine + Socket.IO (server is source of truth)
├── package.json
├── render.yaml        # optional Render blueprint
└── public/
    ├── index.html     # home / lobby / table / overlays
    ├── style.css      # the "casino parlour" design
    └── client.js      # rendering + interaction
```

## How a round works

Each play can contain 1–4 cards with one deck or 1–8 cards with two decks.
On your turn, tap individual cards or drag across several to select them.
Start a drag on a selected card to deselect cards instead. Your hand dims
while another player is taking their turn.

1. The leader lays cards face down and **declares a rank**.
2. Going clockwise, each player may **Play** more cards (claiming that rank —
   truthfully or not), **Pass**, or **Call Bluff** on the previous player.
3. On a bluff call the cards flip: a liar picks up the whole pile; a wrong
   challenger picks it up instead. The winner of the exchange leads next.
4. First player to empty their hand wins.

### Disconnects & host

- A player who drops mid-game keeps their seat and hand; they can **rejoin with
  the same name**. Everyone is notified when a player leaves or returns.
- If the host leaves, the crown automatically transfers to another player.
- The host can **wait** for a disconnected player or **remove** them to continue.
