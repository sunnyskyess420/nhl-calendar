# NHL Calendar

A free, no-login NHL calendar PWA: every game of the current NHL season on a
real calendar grid, with live scores, favorite teams, and a sortable standings
tab. Hosted on Vercel, data straight from the NHL's public web API — no ads,
no trackers, no mock data. The season is detected automatically from the NHL's
published schedule, so the app never needs seasonal rebranding.

Live site: **https://nhl-calendar26-27.vercel.app**

> **Not affiliated with the NHL.** This is an unofficial, fan-made project. It
> is not endorsed by, sponsored by, or affiliated with the National Hockey
> League or any of its member clubs. "NHL", team names, and team marks are the
> property of their respective owners. All game data is retrieved from the
> NHL's publicly accessible web API.

## Features

- **Month view** — desktop-style calendar grid with team-colored game pills,
  home/away layout, and live in-game updates (scores, period and clock badges)
  that refresh adaptively every 15 s while a favorite team is live, else 30 s.
- **My Teams view** — your favorited teams' games for the displayed month, plus
  a next-game countdown in the header and gold highlights everywhere favorites
  appear.
- **Standings tab** — League / By Division / Wild Card tables from the NHL's
  live standings, sortable by every stat column, with the sorting header and
  grouping buttons pinned below the sticky page header. Wild-card spots are
  labeled, favorite teams glow gold, official rank always visible.
- **Playoffs tab** — the postseason bracket grouped by round (1st Round →
  Conference Finals → Stanley Cup Final). Each series card shows the seed
  matchup with live series wins, and every game row opens the full game
  detail modal. Appears automatically once April games are scheduled.
- **Rich game detail** — tapping any game shows the final/live score, goals
  with scorers/assists/highlight links, a full penalty list, and a
  collapsible box score (skaters by points + goalie lines).
- **Refresh button** — the ⟳ in the header re-reads the current view straight
  from the NHL, bypassing the in-page caches and the serverless TTL caches
  (`?fresh=1`), so a finished game or a standings change shows up on demand
  instead of up to 30 minutes later. The icon spins while it runs and turns
  into a check when it succeeds.
- **Shareable links** — every view has a hash route (`#/month/2026-11`,
  `#/myteams/2026-11`, `#/standings/wildcards`, `#/playoffs`, `#/game/<id>`),
  so the exact month, standings grouping, or game you're looking at can be
  copied with the share button and reopened by anyone. Back/forward buttons
  work.
- **Persistent goal alerts** — "Notify me of goals" subscriptions survive
  page reloads (localStorage), and goals scored while the tab was closed
  still notify on the next poll.
- **Offline data** — the service worker keeps the last good `/api/*`
  responses, so previously-viewed months, standings, and game details still
  render without a connection.
- **Keyboard shortcuts** — `←`/`→` navigate months, `T` jumps to today,
  `1`–`4` switch views, `Esc` closes popups.
- **On load** — the page opens at the top of **today's cell** (calendar views)
  using the measured sticky-header height, so today's games are the first thing
  you see on every visit.
- **PWA** — installable, works offline for cached code via a network-first
  service worker (code always refreshes on deploy; only images cache hard).

## Architecture

```
nhl-calendar/
├── index.html              ← single page; five views switched by header tabs
├── app.js                  ← all view logic + rendering + favorites (localStorage)
├── styles.css              ← theming; responsive down to 600px (compact dots mode)
├── sw.js                   ← service worker (network-first for code, cache-first for images)
├── manifest.webmanifest    ← PWA install metadata
├── icons/favicon.svg
├── api/
│   ├── schedule.js         ← /api/schedule?year=YYYY&month=MM (+ ?bounds=1 for season dates)
│   ├── game.js             ← /api/game?id=…    (live detail: goals, penalties, box score)
│   ├── standings.js        ← /api/standings     (grouped league/division/wild-card tables)
│   └── playoffs.js         ← /api/playoffs?year=YYYY  (bracket by round, series wins)
├── lib/
│   └── nhl.js              ← shared NHL API client (timeout, headers) for all functions
├── scripts/
│   └── dev-server.js       ← zero-dep local server: statics + /api/* routing
├── vercel.json             ← /api/* rewrite + no-store headers
└── README.md
```

All three serverless functions talk to `api-web.nhle.com` server-side through
`lib/nhl.js`, so the browser never hits CORS issues, and each caches upstream
responses in module memory (schedule bounds 6 h, standings 30 min) to stay
friendly to the NHL API on Vercel's Hobby tier, without ever exposing it to
the browser.

## Development

No build step, no dependencies to install. Node 18+ only:

```bash
npm run dev     # serves statics + /api/* via scripts/dev-server.js
npm run check   # syntax-checks all JS
```

Then open http://localhost:3000. The dev server routes `/api/*` to the real
`api/*.js` functions, so the app works fully locally — no Vercel CLI or
login needed. (`vercel dev` also works if you prefer it.)

## Deployment

Push to `main` → Vercel redeploys automatically (~60 s). Nothing to configure;
vercel.json routes `/api/*` to the serverless functions and serves the static
files from the root.

## Troubleshooting

- **Stale layout after a deploy** — the service worker is network-first for
  code, so a normal reload gets the newest version. If something is stuck,
  DevTools → Application → Service Workers → Unregister, then reload.
- **"Could not load NHL schedule / standings"** — check the Vercel Functions
  tab for logs; the NHL API occasionally hiccups, and the functions
  time out cleanly after 12 s.
- **Games from the wrong season** — the app derives official season bounds
  (`/api/schedule?bounds=1`) and gates month navigation to them; a stale
  bounds cache self-refreshes daily (localStorage TTL 24 h).

## Data

All data is fetched server-side from the NHL's public web API
(`api-web.nhle.com`). No third-party services, no API keys, no databases.

## License

MIT — see [LICENSE](LICENSE).
