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

Unit tests: **15 pass** (PKCE vector, verifier format, state check, error mapping incl. non-JSON bodies). `tsc --noEmit` (strict) is clean. Manual checklist A–K (spike README) done 2026-12-18 to 2026-12-20; results below.

### What Spotify's current docs say (affects the brief)

- **"Development Mode" is now the "Personal tier"** (Dec 2026). The app owner plus up to 5 users added in User Management. "The app owner needs Spotify Premium."
- **`GET /me` no longer returns `country`, `product`, `email`, `followers` or `explicit_content`** (removed Feb 2026, not restored as of Dec 2026). `account_id` was added in May 2026. **We can't read "premium/free" up front**: non-Premium only shows up when a player command fails.
- **Playlists:** the playlist `tracks` field is deprecated ("Use `items` instead"), so the track count is `items.total`. `GET /users/{id}/playlists` was removed (Feb 2026), and we don't use it.
- **Player error reasons** `NO_ACTIVE_DEVICE` and `PREMIUM_REQUIRED` are **not listed anywhere in the current docs**. Start/Resume and Pause document only 204/401/403/429. Our mapping was an expectation; **tests D and J confirmed Spotify still sends both reasons** (404 `NO_ACTIVE_DEVICE`, 403 `PREMIUM_REQUIRED`).
- **Rate limits:** window and limits "are not published and are subject to change". A plain 429 means rate limit; `reason: QUOTA_EXCEEDED` means quota. Since July 2026, Personal-tier quotas are counted **per developer account**, shared across all of the developer's apps.
- **Endpoint restrictions for new apps:** the Feb 2026 blog said newly created Development Mode apps get "a smaller set of supported endpoints". The Dec 2026 changelog restored some endpoints for Personal. No current page says which endpoints a new Personal app gets. **Q1 can only be answered by testing.**
- Player docs: "The order of execution is not guaranteed when you use this API with other Player API endpoints."

### Endpoints

| Endpoint | Worked? | Scope needed | Notes (status code, fields missing, quirks) |
|---|---|---|---|
| `GET /me` | **Yes** (2026-12-18) | none listed | Returned exactly the documented fields: id, account_id, display_name, images, uri, href, type, external_urls. **Missing: country, product, email, explicit_content, followers** (matches the Feb 2026 removal). 1 API call. |
| `GET /me/playlists` | **Yes** (2026-12-18) | `playlist-read-private` | Own **and** followed playlists returned (35 own + 1 followed by another user). Track count present for every playlist (incl. a 0-track one). **`total` said 37 but only 36 items came back**: an unavailable (deleted) playlist counts in `total` but isn't returned (see test C). 2 API calls at page size 50 (`/me` + 1 page). Pagination with `--limit 10`: 4 pages, no duplicates, `next: null` on the last; 5 API calls. |
| `GET /me/player/devices` | **Yes** (2026-12-18) | `user-read-playback-state` | Spotify running: the computer listed as `ACTIVE`. Spotify quit: empty list (test D). Fields: id (nullable), is_active, is_restricted, name, type, volume_percent, … "Some device models are not supported and will not be listed." `is_restricted: true` means no Web API commands accepted. |
| `GET /me/player` | **Yes** (2026-12-18) | `user-read-playback-state` | While playing: 200 with is_playing, device, playlist context, track, progress_ms, timestamp, shuffle/repeat and disallows all present (test E). Hours later, with no playback session: **204**, no body. 200 or **204** (204 not explained in docs; we treat it as "nothing playing"). Has is_playing, device, context (nullable), item, progress_ms, **timestamp** ("when playback state was last changed"), actions.disallows. Test F: `timestamp` changed on every manual pause, play and skip. |
| `PUT /me/player/play` | **Yes** (2026-12-18, Premium owner) | `user-modify-playback-state` | **Premium only.** Body `{ context_uri }`, optional `device_id` query ("If not supplied, the user's currently active device is the target"). Documented: 204/401/403/429. No device (D): **404, reason `NO_ACTIVE_DEVICE`** (undocumented). Idle device, no `device_id` (E): same 404. `device_id` on an inactive device (E): **works**, playback starts. Switch while playing (G): immediate. Same `context_uri` again (H): **restarts the playlist**. Free account (J): **403, reason `PREMIUM_REQUIRED`** (undocumented). |
| `PUT /me/player/pause` | **Yes** (2026-12-18, Premium owner) | `user-modify-playback-state` | Premium only. Documented 204/401/403/429. While playing: accepted, but with a **plain-text body** instead of an empty 204. While already paused (most likely): **403 "Restriction violated"**, with no reason field. |
| Token refresh (`POST /api/token`) | **Yes** (2026-12-18) | n/a | PKCE: `client_id` in body, no secret. Refresh token may rotate (we save the new one). 180-day lifetime. Test I: automatic refresh on 401 and manual refresh both worked; the refresh token was not rotated. |

### Manual test results

Checklist A–K from the spike README (exact errors, no personal data). Owner account (Premium), Windows 11, 2026-12-18.

- **A. Fresh login: passed.** Browser consent, callback on `127.0.0.1:8888`, state check and code exchange worked in **1 token request, 0 API calls**. Spotify granted exactly the 3 requested scopes. Access token valid 1 hour. `.tokens.json` created and gitignored (`git status --ignored`). The next command (`whoami`) worked without logging in again.
- **B. whoami: passed, fields confirmed.** Present: `id, account_id, display_name, images, uri, href, type, external_urls`. Missing: `country, product, email, explicit_content, followers`. **Confirms the app can't tell Premium from Free via `/me`.**
- **C. playlists: mostly passed.** 36 playlists listed: 35 owned, 1 followed but owned by someone else, so followed playlists **are** included. Every playlist had a track count. **`total` was 37 but 36 items came back** on one page with `next: null`. **Explained:** the Spotify app shows one entry as "This playlist is not available" (deleted, or a shared playlist its owner deleted), at the same position as the gap. Unavailable playlists count in `total` but aren't returned. **For playapp:** never rely on `total`; count the items; a linked playlist can disappear (handle it when `play` fails). **Pagination (`--limit 10`): passed.** 4 pages (10, 10, 10, 6), `next` set on pages 1–3 and `null` on page 4; 36 unique, 0 duplicates; 5 API calls (`/me` + 4 pages). On this run **`total` was 36**, matching the items: the unavailable entry no longer counted (cause not confirmed).
- **D. Spotify closed: confirmed.** With Spotify fully quit, `devices` returned an empty list (1 API call). `play` then failed with **404 and reason `NO_ACTIVE_DEVICE`**, mapped to `NoActiveDeviceError` (1 API call, no retry). **So the undocumented reason is still sent**, but since the docs don't list it, playapp should also treat an empty device list as "no device". Earlier the same day, before Spotify was fully quit, the computer was still listed as `ACTIVE`.
- **E. Spotify open, idle: passed.** `devices` listed the computer as `inactive`. `play` without `--device` failed with the same **404 `NO_ACTIVE_DEVICE`** as test D, so **an open but idle app counts as no device**. After the user pressed play once in the Spotify app, the same `play` was accepted (204). **Retest after quitting and reopening Spotify, no manual press:** the device was `inactive`, and `play --device <id>` was accepted. `state` then showed `is_playing: true` on that device with the requested playlist as context, and music started. **So `device_id` wakes an inactive device.** **For playapp:** when there's no active device, get the device list and pass the computer's id (no manual press needed; call counts under Open questions). An empty list means Spotify isn't running. 1 API call per `play`.
- **F. Manual changes visible in `state`: passed.** Starting from playing (after E), three `state` calls, one after each manual action in the Spotify app (1 API call each):

  | After | is_playing | context | item | progress_ms | timestamp |
  |---|---|---|---|---|---|
  | (start, from E) | true | playlist P | track 1 | 5 246 | T0 |
  | Pause | **false** | P | track 1 | 70 033 | **T0 + 70 135** |
  | Play | **true** | P | track 1 | 76 447 | **T0 + 86 278** |
  | Skip | true | P | **track 2** | 7 469 | **T0 + 95 058** |

  - **`timestamp` changed on every manual action** (pause, play, skip), and it behaves as "time of the last change", as documented. Check: playback started at T0, so the pause should land at T0 + 70 033 ms of progress; the pause timestamp is T0 + 70 135, only 0.1 s off.
  - `actions.disallows` follows the state: `pausing` while paused, `resuming` while playing.
  - Context stayed the same through pause and skip, as expected. Picking a different playlist manually wasn't tried.
- **G. Switch while playing: passed.** With playlist P playing, `play` with playlist Q was accepted (1 call). `state` showed Q as the context, Q's first track at 7.5 s, and a new `timestamp`, so the switch is immediate with no fade or queue. **Shuffle went from `true` (on P) to `false` (on Q)** without the user touching it. The cause isn't confirmed; it may be a per-playlist shuffle setting. playapp shouldn't assume shuffle carries over between playlists.
- **H. Same playlist twice: it restarts.** About 115 s after G, the same `play` with Q was sent again. If playback had continued, progress would have been about 122 s. Instead `state` showed Q's first track again at **5.7 s**, with a new `timestamp`: **the playlist restarted from the top.** **For playapp:** before sending `play`, check `context.uri`. If it's already the target playlist, don't send `play`, or the music restarts. This costs a `GET /me/player` first (+1 call).
- **Pause command: works; 403 when already paused.** First try: `pause` failed with **`403 (UNKNOWN): Player command failed: Restriction violated`**: no `reason` field, 1 call, no retry. The `state` call right after showed `is_playing: false` with `pausing` in `disallows`, and a pause `timestamp` that matches continuous playback since H (to within 0.1 s). So either music was already paused when the command was sent, and the 403 is Spotify refusing a disallowed action, or the pause took effect and Spotify still answered 403. **Retest with music definitely playing: pause works.** The request was accepted (2xx) and `state` showed `is_playing: false` with a new `timestamp`. **But the response had a body:** a short opaque plain-text string (about 27 characters, not JSON), not the empty 204 the docs list. The CLI didn't print the exact status code. So the first 403 was most likely Spotify refusing to pause music that was already paused. **For playapp:** treat any 2xx as success without parsing the body. Treat `403 Restriction violated` as "the action isn't allowed in the current state", and check `actions.disallows` before sending a command.
- **I. Token refresh: passed.**
  - **Automatic, on 401:** after the access token expired (1 hour, no proactive refresh), `state` got a 401, refreshed and retried once: **2 API calls + 1 token request**. The retry returned 204 (nothing playing).
  - **Manual `refresh`:** new access token, **refresh token unchanged** (not rotated this time), new expiry 1 hour later, 1 token request.
  - The 401 path of `spotifyFetch`, which unit tests don't cover, is now exercised.
  - Side note: a `login` while the old tokens were still valid replaced them without trouble (1 token request). The PC's time-zone setting differed from the wall clock by an hour. That doesn't matter, because expiry is stored as epoch ms.
- **K. Account not on the allowlist: blocked on the first API call, not at login.** This used a separate Spotify Free test account that wasn't in User Management.
  - **Login succeeded fully:** the account signed in, Spotify returned the callback page, the token exchange worked (1 token request) and all 3 scopes were granted.
  - **Every API call then failed:** `whoami` and `playlists` each got **403** with the message *"The user is not registered for this application. Please check your settings on https://developer.spotify.com/dashboard."*, with no `reason` field. Mapped to `NotAllowlistedError` (1 call each, no retry).
  - **For playapp:** a successful login doesn't mean the account can use the app. Call `GET /me` right after login and show "ask the app owner to add you" on this 403.
- **J. Allowlisted Spotify Free account: passed. Reading works; playback needs Premium.** Same test account as K, now added in User Management (dashboard showed 1/5).
  - After a fresh `login`, **`whoami` worked**: the same field set as the owner, so nothing shows the account is Free. `playlists` listed its 1 playlist (2 calls). So the 403 from K went away within minutes of adding the account.
  - `devices` listed the computer as `inactive` with **the same device id the owner account saw**, so the id seems to belong to the Spotify install, not the account.
  - **`play --device <id>` with its own playlist failed with 403, reason `PREMIUM_REQUIRED`**, mapped to `PremiumRequiredError` (1 call, no retry). `state` afterwards: 204, nothing playing. **So this undocumented reason is still sent too.**
  - **For playapp:** a Free account can log in and read playlists, devices and state. It only finds out it needs Premium on the first `play`. The app should show "Spotify Premium is needed for playback" on that error.
  - Adding the account first failed in the dashboard with "permission denied". This was most likely because the browser was still signed in to Spotify as the test account from K; it worked on a later attempt.

## Problems found

- None at setup. Install: 0 vulnerabilities; dev dependencies only (typescript 7.1.2, tsx, vitest, @types/node 22, the last one approved).
- The intermittent Vitest `reading 'config'` error did **not** appear in this spike's runs so far.
- Not covered by unit tests: the 401-refresh and 429-wait paths of `spotifyFetch` (they need the network; the brief limits tests to pure helpers). Test I exercised the 401 path manually, and it worked. A real 429 is unlikely to happen on purpose, so that path is still untested.

## Decision (which library, why)

**No library.** Built-in `fetch` + `node:http` + `node:crypto` cover PKCE, the loopback callback and the API calls (about 600 lines including comments and the eight CLI commands). Use PKCE with a loopback redirect on `127.0.0.1` (a dynamic port is allowed), and store tokens with `safeStorage` in the real app.

**Q1, which endpoints work for a new Personal-tier app:** every one playapp needs. `GET /me`, `GET /me/playlists`, `GET /me/player/devices`, `GET /me/player`, `PUT /me/player/play`, `PUT /me/player/pause` and token refresh all worked (owner on Premium).

**Q2, no device and non-Premium:**
- **Spotify closed:** the device list is empty, and `play` fails with 404 `NO_ACTIVE_DEVICE`.
- **Spotify open but idle:** the same 404 without `device_id`, but **`play` with the device's id starts playback**, with no manual press needed.
- **Non-Premium:** login and every read work. `play` fails with 403 `PREMIUM_REQUIRED`, and nothing can be detected up front.

**Rules for playapp's Spotify layer** (from the tests):
1. After login, call `GET /me`. A 403 "not registered" means the account isn't on the allowlist (K).
2. Before switching, read `GET /me/player`. If `context.uri` is already the target, don't send `play`, or it restarts (H).
3. With no active device, list devices and `play` with the computer's `device_id` (E). An empty list means "open Spotify" (D).
4. On 403 `PREMIUM_REQUIRED`, tell the user that playback needs Premium (J).
5. Don't rely only on the undocumented reasons: also treat an empty device list as no device. Treat any 2xx as success without parsing the body, since pause returned plain text. Treat `403 Restriction violated` as "not allowed in the current state", and check `actions.disallows` first.
6. Detect manual changes by polling `GET /me/player` and comparing `timestamp`. Store the new value after each of playapp's own commands (F).
7. Don't trust a playlist's `total`, and expect a linked playlist to disappear (C).

## Open questions

- **How can the app detect a manual pause or track change?** `GET /me/player` has `is_playing`, `context.uri`, `item.id`, `progress_ms` and a `timestamp` of the last state change. A pause flips `is_playing`; a different `context.uri` means the user picked other music. A skip within the same playlist only changes `item.id`, which also happens when a track ends naturally, so telling the two apart may need `progress_ms`. But the Web API has no push events: **detection means polling**, which costs API calls (see next). **Test F: the response is enough.** Pause, play and skip each changed `timestamp`, so a poll only needs to compare it with the last one seen. playapp's own `play` changes it too, so after each of its own commands the app should store the new `timestamp` as its baseline. Still open: whether a skip can be told apart from a track ending naturally.
- **How many API calls does one profile switch cost?**
  - Best case: **1** (`PUT /me/player/play` on an active device).
  - Confirming it took effect: **+1** `GET /me/player` (order of player commands isn't guaranteed).
  - No active device: a failed play (1) + `GET /me/player/devices` (1) + play with `device_id` (1) = **3** (confirmed in tests D/E). Listing devices first and always passing `device_id` makes every switch **2**.
  - Expired access token: **+1** (the 401) **+1 token request**. Refreshing before expiry would save the wasted 401 call. Confirmed in test I: 2 calls + 1 token request.
  - **Polling for manual override** dominates: one `GET /me/player` per poll, i.e. **360 calls/hour at one poll every 10 s**. Quotas are per developer account and unpublished, so the poll interval needs thought.
- ~~**What does a non-allowlisted user see** (consent screen, token exchange, or a 403 on the first call)?~~ **Answered (test K):** consent and token exchange succeed; the first API call gets a 403 "The user is not registered for this application".
- ~~Does `play` with `--device` wake an **inactive** but listed device, or is a transfer (`PUT /me/player`) needed first?~~ **Answered (test E):** `device_id` alone wakes it; no transfer needed.
- ~~Does playing the same `context_uri` again restart it or continue?~~ **Answered (test H): it restarts from the first track.** The playback layer must check state first (Spike C leaves resume-vs-restart to it).
