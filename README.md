# Baseball Triple-A Aggregator

Finds every player on [Baseball-Reference](https://www.baseball-reference.com) whose **first and last names** together contain exactly **three** letter `a`'s (case-insensitive).

Examples:
- **Tal Abernathy** — match (3 a's)
- **David Aardsma** — not a match (4 a's)

## Stack

- **Next.js** (`client/`) — UI with API rewrites to the backend
- **Express** (`server/`) — scrapes `/players/{a-z}/` index pages and filters names

## Setup

```bash
npm install
npm run dev
```

- Frontend: http://localhost:3000 (Next.js — must be this app, not another server)
- API: http://localhost:3001 (Express only; visiting it in the browser shows `Cannot GET /`, which is normal)

Start both from the repo root: `npm run dev`

**Server logs:** The Express process logs every API hit and background work (index scrape, FAQ fetch/parse, disk writes). Poll endpoints (`/api/*/status`, `/api/health`) are `debug` level. Set `LOG_LEVEL=debug` on the server to see those too, e.g. `LOG_LEVEL=debug npm run dev -w server`.

**Wrong app on port 3000?** If you see JSON like `{"message":"Route GET:/ not found","statusCode":404}`, something else (often another Node API) is using port 3000. Free it, then restart:

```bash
lsof -ti :3000 | xargs kill
npm run dev
```

If Next cannot bind to 3000, check the terminal — do not use 3001 for the UI; that port is reserved for the Express API.

## API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/players/triple-a` | Load matches (from saved index or scrape if needed) |
| GET | `/api/aggregate/status` | Scrape progress |
| POST | `/api/aggregate/refresh` | Force a new scrape of all index pages |
| POST | `/api/aggregate/recheck` | Re-apply the triple-a filter on `server/data/all-players.json` (no network) |
| GET | `/api/faq/aggregate` | Unique FAQ questions across triple-a players (from cache or scrape) |
| GET | `/api/faq/aggregate/status` | FAQ job progress (`fetching` = downloading pages, `parsing` = local) |
| POST | `/api/faq/aggregate/refresh` | Re-fetch every triple-a profile HTML, then parse and aggregate |
| POST | `/api/faq/aggregate/reparse` | Parse **only players with saved HTML** (no network; works with a partial cache) |

FAQ work is two phases, like the player index: **(1)** fetch profile pages into `server/data/faq-html/` (one file per player, saved immediately after each successful fetch), **(2)** parse FAQ JSON-LD locally and aggregate. If phase 1 stops on a 429 or other error, run **Fetch pages & aggregate** again — it skips players that already have a saved `.html` file. Questions are normalized by replacing each player’s name with `{player}`. Final counts go in `server/data/faq-aggregation.json`.

## Notes

- The player index is scraped from public `/players/{letter}/` pages only.
- FAQ phase 1 fetches each triple-a profile page (~1.5s between requests); phase 2 is offline parsing.
- After a full scrape, **every** indexed player is written to `server/data/all-players.json`; matches are derived from that file.
- On restart, the server loads the saved index and re-checks matches without scraping unless you refresh.
- Index letter scrapes are spaced ~350ms apart; FAQ profile fetches use ~1.5s to reduce 429 rate limits.
- Name suffixes (`Jr.`, `Sr.`, `II`, etc.) are stripped before counting.
