# Spike B: Spotify

## Goal

Answer two blocking design-doc questions for a new Spotify app owned by a Premium account:

- **Q1.** Which Web API endpoints work for us: listing my playlists, reading playback state, starting playback?
- **Q2.** What happens when there is no active Spotify device, and for a non-Premium user?

Date: 2026-12-18. Code: `spikes/b-spotify-auth/` (CLI, Node 22 + TypeScript + tsx, no runtime dependencies). Doc facts below were checked against developer.spotify.com on this date.

## Design

- **Auth:** Authorization Code with **PKCE (S256)**, system browser, loopback redirect. No client secret, no implicit grant.
  - Authorize: `https://accounts.spotify.com/authorize` with `client_id`, `response_type=code`, `redirect_uri`, `state`, `scope`, `code_challenge_method=S256`, `code_challenge`.
  - Token: `POST https://accounts.spotify.com/api/token`, form-encoded, with `client_id` + `code_verifier` ("No Client Secret and no `Authorization` header are needed").
  - Verifier: 86 base64url chars from 64 random bytes (docs: 43–128 chars). Challenge checked against the RFC 7636 test vector.
  - `state`: random, checked with a constant-time compare on the callback. A mismatch aborts the login.
- **Redirect:** a local server on `http://127.0.0.1:8888/callback` (the registered URI). If 8888 is busy, a free port with the same path. The docs confirm: "In a PKCE request, Spotify accepts any port on a loopback address, as long as the path matches a registered loopback URI", and "`localhost` is not allowed".
- **Scopes:** `playlist-read-private user-read-playback-state user-modify-playback-state`.
- **Tokens:** `{ accessToken, refreshToken, expiresAt, scope }` in `spikes/b-spotify-auth/.tokens.json` (gitignored). Printed masked (first 6 chars). **The real app will store them with Electron `safeStorage`, not a plain file.**
- **Refresh:** `grant_type=refresh_token` + `client_id`, no secret. Spotify **may rotate** the refresh token: "If it is [included], store the new refresh token... because the old one stops working." We keep the old one if none comes back. Refresh tokens last 180 days from authorization, and refreshing doesn't extend that. `invalid_grant` means log in again.
- **`spotifyFetch`** (the one API helper):
  - Adds the bearer token. Empty body (204) returns `null`.
  - **401:** refresh once, retry once.
  - **429:** log it, wait `Retry-After` seconds, retry **once**, then give up. A 429 with `reason: QUOTA_EXCEEDED` is not waited on, because its Retry-After "can be much longer than for a rate limit".
  - Errors map to `NoActiveDeviceError` (404 `NO_ACTIVE_DEVICE`), `PremiumRequiredError` (403 `PREMIUM_REQUIRED`), `NotAllowlistedError` (403 "…not registered…"), `QuotaExceededError`, `RateLimitedError`, or `SpotifyApiError` (status + reason + Spotify's message).
  - Counts requests; every run prints `API calls this run: N (+ M token requests)`.

## Results

Unit tests: **15 pass** (PKCE vector, verifier format, state check, error mapping incl. non-JSON bodies). `tsc --noEmit` (strict) is clean. Everything that needs a real account is **to test** (checklist A–K in the spike README).

### What Spotify's current docs say (affects the brief)

- **"Development Mode" is now the "Personal tier"** (Dec 2026). The app owner plus up to 5 users added in User Management. "The app owner needs Spotify Premium."
- **`GET /me` no longer returns `country`, `product`, `email`, `followers` or `explicit_content`** (removed Feb 2026, not restored as of Dec 2026). `account_id` was added in May 2026. **We can't read "premium/free" up front**: non-Premium only shows up when a player command fails.
- **Playlists:** the playlist `tracks` field is deprecated ("Use `items` instead"), so the track count is `items.total`. `GET /users/{id}/playlists` was removed (Feb 2026), and we don't use it.
- **Player error reasons** `NO_ACTIVE_DEVICE` and `PREMIUM_REQUIRED` are **not listed anywhere in the current docs**. Start/Resume and Pause document only 204/401/403/429. Our mapping is an expectation that tests D and J must confirm.
- **Rate limits:** window and limits "are not published and are subject to change". A plain 429 means rate limit; `reason: QUOTA_EXCEEDED` means quota. Since July 2026, Personal-tier quotas are counted **per developer account**, shared across all of the developer's apps.
- **Endpoint restrictions for new apps:** the Feb 2026 blog said newly created Development Mode apps get "a smaller set of supported endpoints". The Dec 2026 changelog restored some endpoints for Personal. No current page says which endpoints a new Personal app gets. **Q1 can only be answered by testing.**
- Player docs: "The order of execution is not guaranteed when you use this API with other Player API endpoints."

### Endpoints

| Endpoint | Worked? | Scope needed | Notes (status code, fields missing, quirks) |
|---|---|---|---|
| `GET /me` | **Yes** (2026-12-18) | none listed | Returned exactly the documented fields: id, account_id, display_name, images, uri, href, type, external_urls. **Missing: country, product, email, explicit_content, followers** (matches the Feb 2026 removal). 1 API call. |
| `GET /me/playlists` | **Yes** (2026-12-18) | `playlist-read-private` | Own **and** followed playlists returned (35 own + 1 followed by another user). Track count present for every playlist (incl. a 0-track one). **`total` said 37 but only 36 items came back**: an unavailable (deleted) playlist counts in `total` but isn't returned (see test C). Pagination not exercised: fewer than 50 playlists. 2 API calls (`/me` + 1 page). |
| `GET /me/player/devices` | to test | `user-read-playback-state` | Fields: id (nullable), is_active, is_restricted, name, type, volume_percent, … "Some device models are not supported and will not be listed." `is_restricted: true` means no Web API commands accepted. |
| `GET /me/player` | to test | `user-read-playback-state` | 200 or **204** (204 not explained in docs; we treat it as "nothing playing"). Has is_playing, device, context (nullable), item, progress_ms, **timestamp** ("when playback state was last changed"), actions.disallows. Test F: is it enough to detect a manual pause/skip? |
| `PUT /me/player/play` | to test | `user-modify-playback-state` | **Premium only.** Body `{ context_uri }`, optional `device_id` query ("If not supplied, the user's currently active device is the target"). Documented: 204/401/403/429. No-device (D/E), non-Premium (J), play-twice (H) to test. |
| `PUT /me/player/pause` | to test | `user-modify-playback-state` | Premium only. 204/401/403/429. |
| Token refresh (`POST /api/token`) | to test | n/a | PKCE: `client_id` in body, no secret. Refresh token may rotate (we save the new one). 180-day lifetime. Test I. |

### Manual test results

Checklist A–K from the spike README (exact errors, no personal data). Owner account (Premium), Windows 11, 2026-12-18.

- **A. Fresh login: passed.** Browser consent, callback on `127.0.0.1:8888`, state check and code exchange worked in **1 token request, 0 API calls**. Spotify granted exactly the 3 requested scopes. Access token valid 1 hour. `.tokens.json` created and gitignored (`git status --ignored`). The next command (`whoami`) worked without logging in again.
- **B. whoami: passed, fields confirmed.** Present: `id, account_id, display_name, images, uri, href, type, external_urls`. Missing: `country, product, email, explicit_content, followers`. **Confirms the app can't tell Premium from Free via `/me`.**
- **C. playlists: mostly passed.** 36 playlists listed: 35 owned, 1 followed but owned by someone else, so followed playlists **are** included. Every playlist had a track count. **`total` was 37 but 36 items came back** on one page with `next: null`. **Explained:** the Spotify app shows one entry as "This playlist is not available" (deleted, or a shared playlist its owner deleted), at the same position as the gap. Unavailable playlists count in `total` but aren't returned. **For playapp:** never rely on `total`; count the items; a linked playlist can disappear (handle it when `play` fails). Pagination wasn't exercised (36 < page size 50): rerun with `--limit 10`.
- D–K: to test.

## Problems found

- None at setup. Install: 0 vulnerabilities; dev dependencies only (typescript 7.1.2, tsx, vitest, @types/node 22, the last one approved).
- The intermittent Vitest `reading 'config'` error did **not** appear in this spike's runs so far.
- Not covered by unit tests: the 401-refresh and 429-wait paths of `spotifyFetch` (they need the network; the brief limits tests to pure helpers). Test I exercises the 401 path; a real 429 is unlikely to happen on purpose.

## Decision (which library, why)

**Pending the manual tests.** Already settled by the docs and this spike: no library is needed. Built-in `fetch` + `node:http` + `node:crypto` cover PKCE, the loopback callback and the API calls (about 600 lines including comments and the eight CLI commands). Use PKCE with a loopback redirect on `127.0.0.1` (a dynamic port is allowed), and store tokens with `safeStorage` in the real app.

## Open questions

- **How can the app detect a manual pause or track change?** `GET /me/player` has `is_playing`, `context.uri`, `item.id`, `progress_ms` and a `timestamp` of the last state change. A pause flips `is_playing`; a different `context.uri` means the user picked other music. A skip within the same playlist only changes `item.id`, which also happens when a track ends naturally, so telling the two apart may need `progress_ms`. But the Web API has no push events: **detection means polling**, which costs API calls (see next). Test F decides whether the response is enough.
- **How many API calls does one profile switch cost?**
  - Best case: **1** (`PUT /me/player/play` on an active device).
  - Confirming it took effect: **+1** `GET /me/player` (order of player commands isn't guaranteed).
  - No active device: a failed play (1) + `GET /me/player/devices` (1) + play with `device_id` (1) = **3**.
  - Expired access token: **+1** (the 401) **+1 token request**. Refreshing before expiry would save the wasted 401 call.
  - **Polling for manual override** dominates: one `GET /me/player` per poll, i.e. **360 calls/hour at one poll every 10 s**. Quotas are per developer account and unpublished, so the poll interval needs thought.
- **What does a non-allowlisted user see** (consent screen, token exchange, or a 403 on the first call)? The docs don't say (test K).
- Does `play` with `--device` wake an **inactive** but listed device, or is a transfer (`PUT /me/player`) needed first (test E)?
- Does playing the same `context_uri` again restart it or continue (test H)? Affects whether the playback layer must check state first (Spike C leaves resume-vs-restart to it).
