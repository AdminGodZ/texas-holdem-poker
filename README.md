# Texas Hold'em Poker

Texas Hold'em in the browser, with friends, bots or both. Free, with play money.

- Up to 8 players at a table, and 17 more who wait for a free seat
- Friends join with a link, bots in three strengths fill the other seats. Hard ones notice how you play and adjust
- Accounts with a unique username and a password, no email needed
- Side pots, all-in run-outs, reactions, moves picked in advance, keyboard control
- A four-colour deck for telling suits apart, and a calm mode without camera moves and flashes

Made for desktop browsers. Tested in Chromium and Firefox.

Use **EN** or **DE** on the home screen, or switch languages in **Settings** during a hand. Each browser remembers its own choice. Quiet piano, bass and pedal steel continue from the home screen through every hand. Music starts at 15%. Set it to zero to silence the score and thunder while keeping card sounds, chips and turn reminders.

## Run it

You need Node 24 or newer. On macOS, double-click **Play Poker.command** in Finder. It starts the game and opens your browser. Leave the Terminal window open while playing. Press Control-C in that window to stop the game.

From a terminal in the project directory, run

```sh
npm install
npm run dev
```

Once the terminal prints the address, open http://localhost:5173/. You can also run `npm run play` to open the browser automatically. The local server listens on this computer only. An invite link works in a second browser on the same computer. For friends on other computers, use the hosting setup below.

No database setup is needed. Without `DATABASE_URL`, the server keeps its data in a small built-in Postgres in `apps/server/.data`.

## Check it

```sh
npx playwright install chromium firefox   # once
npm run check                             # lint, types, unit tests, then a build and browser tests
```

`npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` run the parts one by one.

## Put it online

```sh
npm ci
npm run build
NODE_ENV=production DATABASE_URL=postgres://... npm start
```

One Node process serves the website, the API and the live connection, so it needs a host that supports WebSockets. It creates its database tables by itself. Tables that are being played live in memory, so run a single instance.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | none | Postgres connection. Required when `NODE_ENV` is `production` |
| `PORT` | `3000` | Port to listen on |
| `HOST` | `0.0.0.0` | Address to listen on |
| `PROXIES` | `1` in production, otherwise `0` | Number of proxies in front of the server. Rate limits need the visitor's real address |
| `AUTH_LIMIT` | `10` | Sign-in and sign-up attempts per address and minute |
| `DATA_DIR` | `apps/server/.data/postgres` | Folder of the built-in database |
| `GAME_PACE` | `1` | Speed of dealing and of the bots. Smaller is faster |

Without an email address there is no way to reset a forgotten password.

## How it is built

| Folder | What it does |
| --- | --- |
| `packages/engine` | The rules: cards, hand values, pots, betting rounds and the bots. No network, no clock |
| `packages/protocol` | Messages between browser and server, with checks for everything a browser sends |
| `apps/server` | Accounts, tables, turn clocks and storage (Fastify, Socket.IO, Postgres) |
| `apps/web` | The website (React, Vite). `src/scene` draws the picture, `src/ui` holds menus and buttons |
| `tools/sound` | The scripts that generated every sound in `apps/web/public/sounds` |
| `e2e` | Browser tests |

The server decides everything. A browser only ever receives the cards its player may see.

## Keys

| Key | Move |
| --- | --- |
| F | Fold |
| C | Check or call |
| R | Bet or raise by the chosen amount |
| Up, down | Change the amount by one big blind |
