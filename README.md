# Texas Hold'em Poker

Texas Hold'em in the browser, with friends, bots or both. Free, with play money.

- Up to 8 players at a table, and 17 more who wait for a free seat
- Friends join with a link, bots in three strengths fill the other seats. Hard ones notice how you play and adjust
- Every bot has a character: some are reckless, some patient, some bluff a lot. They say what they think, and what they say never gives away their cards
- Bots bet like people do. Before the flop they mostly call or make a normal raise, and with plenty of chips left nobody goes all in without a very good hand
- Accounts with a unique username and a password, no email needed
- Whoever loses all their chips is out, bots and people alike. The last one with chips wins the game, and the host can start a new one
- The host can pause the game for everyone. Dealer, bots and all clocks stop, and later carry on exactly where they were
- The host can change the turn timer at any time, also during a hand. More time counts right away, less time from the next move on
- Rising blinds if the host wants them. They go up every five hands, so a game gets decided sooner
- Whoever wins because everyone folded can turn over one card, both or none
- Everyone's chances once all hands are open and nobody can bet any more. The server works them out from the visible cards only, so they help nobody
- Side pots, all-in run-outs, reactions, moves picked in advance, keyboard control
- Your poker face: 27 masked characters. You pick one of nine before you even have an account, and everything takes on its colour: the start page, your side of the table and the stage for whoever wins the game. The others come with gold and feats, and so do painted card backs for your own two cards and embroidered tables for everyone who sits down with you
- Gold for every hand you win, more for big pots and for knocking someone out. It buys things for the collection and never touches the game. The rarest pieces cannot be bought, they come with feats such as a bluff, four of a kind or a royal flush
- Four scenes to play in: the saloon, a night train in the rain, a riverboat at sunset and a lodge under the northern lights. Each has its own table, cards, colours and weather. Anyone at the table can pick one, and everyone goes there together
- An unhurried deal, card by card, with a lamp that shines on whoever has to decide
- The fourth board card spins in a beam of light. The last one is held up in the dark and smashed down so hard that the wind of it lifts every other card off the table
- A four-colour deck for telling suits apart, and a calm mode without camera moves and flashes

Made for desktop browsers. Tested in Chromium, Firefox and WebKit, the engine of Safari.

Use **EN** or **DE** on the start page, or switch languages in **Settings** during a hand. Each browser remembers its own choice. Quiet piano, bass and pedal steel continue from the start page through every hand. Music starts at 15%. Set it to zero to silence the score and thunder while keeping cards, chips, reminders and the big moments, which follow the Effects slider.

## Run it

You need Node 24 or newer. On macOS, double-click **Play Poker.command** in Finder. It starts the game and opens your browser. Leave the Terminal window open while playing. Press Control-C in that window to stop the game.

The game stores accounts and tables in [Convex](https://convex.dev), a hosted database. On a computer that has not run the game before, connect it once:

```sh
npm install
cd apps/server
npx convex dev --once --configure existing --project texas-holdem-poker
echo "SERVER_SECRET=$(npx convex env get SERVER_SECRET)" >> .env.local
cd ../..
```

This signs you in to Convex, picks your development database and saves the connection in `apps/server/.env.local`, which stays out of Git. In a new Convex project, the first command stops because the secret is missing. Create one with `openssl rand -hex 32 | tr -d '\n' | npx convex env set SERVER_SECRET`, then run the commands again.

From then on, run this in the project directory:

```sh
npm run dev
```

Once the terminal prints the address, open http://localhost:5173/. You can also run `npm run play` to open the browser automatically. The local server listens on this computer only. An invite link works in a second browser on the same computer. For friends on other computers, use the hosting setup below.

After changing anything in `apps/server/convex`, run `npx convex dev --once` in `apps/server` to send it to the development database. `npx convex dashboard` shows the stored data.

## Check it

```sh
npx playwright install chromium firefox   # once
npm run check                             # lint, types, unit tests, then a build and browser tests
```

`npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` run the parts one by one. Tests run the Convex functions in memory, so they need no account and leave no data behind.

## Put it online

```sh
npm ci
npm run build
(cd apps/server && npx convex deploy)
NODE_ENV=production CONVEX_URL=https://... SERVER_SECRET=... node apps/server/src/index.ts
```

Start Node directly on a host. `npm start` does not pass on the signal to stop, so the server would not get to finish saving.

`npx convex deploy` sends the functions to the live database. It has its own address and secret, separate from development: `npx convex env get SERVER_SECRET --prod` prints the secret, and the address is in the Convex dashboard. Both databases are in Europe (Ireland). A Convex database cannot change its region later, so pass `--region eu` when creating another one.

One Node process serves the website, the API and the live connection, so it needs a host that supports WebSockets. Tables that are being played live in memory, so run a single instance.

| Variable | Default | Meaning |
| --- | --- | --- |
| `CONVEX_URL` | none | Address of the Convex database. Required |
| `SERVER_SECRET` | none | Lets the server call the database functions. Required, and the same as `SERVER_SECRET` in Convex |
| `PORT` | `3000` | Port to listen on |
| `HOST` | `0.0.0.0` | Address to listen on |
| `SITE_HOST` | none | The one address of the game, such as `poker.example.com`. Every link to another address of the same server is sent there |
| `PROXIES` | `1` in production, otherwise `0` | Number of proxies in front of the server. Rate limits need the visitor's real address. Railway has `2` |
| `AUTH_LIMIT` | `10` | Sign-in and sign-up attempts per address and minute, and sign-in attempts per account and minute |
| `GAME_PACE` | `1` | Speed of dealing and of the bots. Smaller is faster |

Without an email address there is no way to reset a forgotten password. That also makes a guessed one final, so the server refuses passwords that are easy to guess.

### On Railway

The game runs on [Railway](https://railway.com) in Amsterdam, as the service `game` in the project `texas-holdem-poker`. Merging does not publish anything. To send a new version, pull `main` and run this in the project directory:

```sh
railway link --project texas-holdem-poker --environment production --service game   # once
(cd apps/server && npx convex deploy)
railway up
```

`railway up` uploads the folder as it is. Games in progress carry on after about a second. A hand that was being played is dealt again and everyone gets their bets back.

The service has these settings, besides the variables above:

| Setting | Value | Why |
| --- | --- | --- |
| Build command | `npm run build` | Builds the website |
| Start command | `node apps/server/src/index.ts` | Lets the server save every table before it stops |
| Region and replicas | EU West, 1 | Tables live in memory, so two instances would not know about each other |
| Health check | `/api/health` | A version that cannot reach its database never goes live |
| Overlap and draining | 0 and 30 seconds | The old version stops at once and has time to save |
| Restart policy | Always | |
| `RAILPACK_NODE_VERSION` | `26` | |

## How it is built

| Folder | What it does |
| --- | --- |
| `packages/engine` | The rules: cards, hand values, pots, betting rounds and the bots. No network, no clock |
| `packages/protocol` | Messages between browser and server, with checks for everything a browser sends. `collection.ts` lists everything there is to earn and what it costs. `pace.ts` holds the timing of the deal, so both agree on how long everything takes |
| `apps/server` | Accounts, tables and turn clocks (Fastify, Socket.IO) |
| `apps/server/convex` | The database: what is stored and the functions that read and change it (Convex) |
| `apps/web` | The website (React, Vite). `src/scene` draws the picture, `src/ui` holds menus and buttons |
| `tools/sound` | The recordings and scripts behind every sound in `apps/web/public/sounds` |
| `e2e` | Browser tests |

The server decides everything. A browser only ever receives the cards its player may see, and gold is counted and spent on the server alone.

## Keys

| Key | Move |
| --- | --- |
| F | Fold |
| C | Check or call |
| R | Bet or raise by the chosen amount |
| Up, down | Change the amount by one big blind |
