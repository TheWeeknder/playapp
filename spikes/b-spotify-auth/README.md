# Spike B: Spotify auth and playback

Throwaway experiment for two design-doc questions:
**Q1** which Web API endpoints work for a new Personal-tier (formerly Development Mode) app, and
**Q2** what happens with no active device and for a non-Premium user.
Findings: [docs/spike-notes/spike-b-spotify.md](../../docs/spike-notes/spike-b-spotify.md).

## Setup

1. In the Spotify Developer Dashboard, the app's redirect URI must be exactly `http://127.0.0.1:8888/callback`.
2. Install and add your Client ID:

```sh
cd spikes/b-spotify-auth
npm install
copy .env.example .env      # then put your Client ID in .env
```

`.env` and `.tokens.json` are gitignored. Tokens are never printed in full (first 6 characters only).

## Commands

```sh
npm run spike -- login                    # PKCE login in the browser, saves .tokens.json
npm run spike -- whoami                   # GET /me, and which fields came back
npm run spike -- playlists [--limit <n>]  # GET /me/playlists (all pages; --limit 1-50 = page size)
npm run spike -- devices                  # GET /me/player/devices
npm run spike -- state                    # GET /me/player
npm run spike -- play spotify:playlist:<id> [--device <id>]
npm run spike -- pause [--device <id>]
npm run spike -- refresh                  # force a token refresh
npm test                                  # unit tests (PKCE, state check, error mapping); no network
```

Every command prints `API calls this run: N` at the end. A playlist URI is in the Spotify app under
Share → Copy link (`https://open.spotify.com/playlist/<id>` becomes `spotify:playlist:<id>`).

## Manual test checklist

For each step, write down the exact output (status codes, error names and messages) in the notes,
but **no personal data** (playlist names, emails, display names).

- [ ] **A. Fresh login.** Delete `.tokens.json` if present, run `login`, approve in the browser.
      Check: the tab says "You can close this tab", `.tokens.json` exists. Then run `whoami`: it works without logging in again.
- [ ] **B. whoami.** Record the "fields present" and "fields missing" lines. Is `product` (premium/free) there?
- [ ] **C. playlists.** Do your playlists list? Are both `mine` and `followed` rows there? If you have more than 50,
      is the page count > 1? Is the track count a number or `?`?
- [ ] **D. Spotify desktop app CLOSED.** Quit Spotify fully (also from the tray). Run `devices`, then `play <uri>`.
      Record the exact error line (class name, status, reason, message).
- [ ] **E. Spotify open but idle** (just started, nothing played). Run `devices`: is it listed, and `ACTIVE` or `inactive`?
      Run `play <uri>`: does it work? Then try `play <uri> --device <id>` with the id from `devices`.
- [ ] **F. Manual override detection.** Start music in the app. Run `state`. Pause in the app, run `state`.
      Resume and skip a track in the app, run `state`. Compare the `compare:` lines: what changed each time
      (is_playing, context uri, item id, progress, timestamp)?
- [ ] **G. Switch while playing.** With other music playing, run `play <playlist uri>`. Does it switch?
- [ ] **H. Play twice.** Run the same `play <uri>` twice (check `state` in between). Does the second call restart
      the playlist from the top, or continue?
- [ ] **I. Refresh.** After an hour (or now), run `refresh`. Does it work? Was the refresh token rotated?
      After an hour without `refresh`, run `state`: do you see the `401 ... refreshing` line, then a normal result?
- [ ] **J. Non-Premium tester** (allowlisted in User Management). On their machine: `login`, `whoami`, then `play <uri>`.
      Record the exact error.
- [ ] **K. Account NOT on the allowlist.** Log in with it. Record what happens: at the consent screen, at the
      token exchange, or on the first API call (`whoami`)? Exact message.

## Files

- `src/env.ts`: settings (scopes, redirect URI parts) and reading the Client ID from `.env`.
- `src/pkce.ts`: PKCE verifier/challenge and `state` generation and check (pure).
- `src/auth.ts`: login (local callback server on 127.0.0.1:8888, or a free port if busy) and token refresh.
- `src/token-store.ts`: reads/writes `.tokens.json`, masks tokens for printing.
- `src/open-browser.ts`: opens the login URL in the default browser.
- `src/spotify-fetch.ts`: the one API helper: bearer token, 204, refresh once on 401, wait once on 429.
- `src/errors.ts`: maps failures to readable error classes (pure).
- `src/call-counter.ts`: counts requests for the "API calls this run" line.
- `src/commands/*.ts`: one file per command. `src/cli.ts` picks the command.
- `tests/`: unit tests for the pure helpers only.
