# ♠ BLUFF — multiplayer Cheat / I Doubt It

A real-time, 3–6 player web game of **Bluff**. Lay your cards face down, declare a
rank, and lie with a straight face — or call someone's bluff and make them eat
the pile. The server is the single source of truth and never reveals hidden cards.

**Made by Vijender.**

Read the [After Hours implementation plan](docs/AFTER_HOURS_IMPLEMENTATION_PLAN.md) for the 3D bar, all 13 character skins, camera controls, multiplayer safeguards and release tests.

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

## Preview the table

See the [first-person](docs/previews/table-first-person.jpg) and [overhead](docs/previews/table-overhead.jpg) camera views with the controls hidden. Inspect Meera’s [seated model](docs/previews/meera-angles.jpg) and [expressions](docs/previews/meera-expressions.jpg) under studio lighting.

With Node 22 or newer, run `npm run preview` and open
[practice mode](http://127.0.0.1:3000/?practice=1). Open a table to seat
three bots. The preview binds to loopback and uses the same game rules
as a regular room. If the practice host disconnects midgame, the bots pause
for up to 90 seconds so the host can rejoin.
For multiplayer use `npm start` and the normal room link.

Choose a portrait before creating or joining. Each character occupies
one seat per room. Use **Release** in the lobby to give up your character.
Both players can release before choosing if they want to swap. The host
can deal once all players have characters and at least three are seated.

Move the mouse across the table or hold the left and right arrow keys to
look around. Click or tap another player to send them a gesture. Everyone
can see who sent it and who received it. Idle players breathe and glance
around the table. Press **C** to switch cameras or **V** to look down in
first person. Streamer mode hides the room code on screen and in the URL.

Losing a challenge adds one bar of anger, up to three. Winning one removes
a bar. Anger changes expressions and the speed and force of card throws.
It resets when the next game starts and never changes the rules.

Run `npm test` to check the multiplayer rules with three local clients.

## Add 3D art

The game serves small built files from `public/bar`. Raw exports stay in `assets`.

1. Put a character in `assets/3d/incoming` as `NN-name.glb` and `NN-name-rigged.fbx`, where `NN` is the character number. Props use `prop-`, `bottle-`, `glass-` or `clutter-` names. Surfaces go in `assets/textures/incoming` as `tex-brick.png` and so on.
2. For a character, add its eye position, fur and lid colors to `tools/cast.json`.
3. Run `npm --prefix tools install` once, then `npm --prefix tools run build`.

Characters without a model sit at the table as their painted portrait. A new model replaces the portrait after the next build.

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
├── preview.js         # loopback practice opponents and live refresh
├── tools/             # turns raw art exports into the files the game serves
├── test/              # multiplayer regression tests
├── package.json
├── render.yaml        # optional Render blueprint
└── public/
    ├── index.html     # home / lobby / table / overlays
    ├── art/           # local scenes, seating poses, faces and hand gestures
    ├── style.css      # layout, theme and motion
    ├── lounge.js      # lobby poses
    ├── world.js       # 3D table, cameras and card flights
    ├── bar.js         # After Hours room, lights and furniture
    ├── figure.js      # skinned 3D characters
    ├── standee.js     # painted characters without a model yet
    ├── bar/           # built art, generated by tools/
    ├── table.js       # cast, reactions and card flights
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
4. The next player can challenge a final play. A successful challenge puts
   the cards back in the player's hand. Otherwise, the finish is confirmed
   and that player watches the rest of the match.
5. Play continues until two players remain unplaced. A five-player table
   awards first, second and third place. A six-player table also awards fourth.

The host can set **Turn timer** in the lobby or open **Table log** during
play to change it. The default is **Off**. A new duration gives the current
player the full new time and applies to future turns. **Off** cancels the
countdown immediately. If the game is paused, the timer starts on resume.
When the countdown expires the server passes automatically. If the turn
was an opening lead, the next player chooses the rank. A timeout also
accepts an outstanding final play. The timer pauses when fewer than two
unfinished players are connected.

### Disconnects & host

After an interaction, the game requests the browser’s standard confirmation
before refreshing or closing the tab. Support depends on the browser.

- A player who drops mid-game keeps their seat and hand; they can **rejoin with
  the same name**. Everyone is notified when a player leaves or returns.
- If the host leaves, the crown automatically transfers to another player.
- The host can **wait** for a disconnected player or **remove** them to continue.
