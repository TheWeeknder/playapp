<img src="assets/icon.svg" alt="" width="72">

# playapp

**Switch apps, and your Spotify playlist switches too.**

playapp is a Windows tray app. You link apps to a playlist once, for example your code editor to a focus playlist and your games to something louder. When you move from one to the other, the music follows.

![playapp's Now playing page, with a profile for each activity in the sidebar](docs/images/now-playing.png)

## What it does

- **Profiles:** group the apps you use for one activity and give them a playlist.
- **No accidental switches:** an app has to stay in front for 5 seconds (adjustable) before the music changes, so a quick Alt-Tab does nothing.
- **Your choice wins:** if you change the music yourself in Spotify, playapp notices and leaves it alone for a while.
- **Keep current music:** stop all switching for 30 minutes, 1 hour, 2 hours or until you turn it off.
- **Player controls:** play, pause, skip and volume, in the same window.

![Adding apps to a profile](docs/images/add-app.png)

## Try it

You need Windows 10 or 11 and Node.js 22 (tested on 22.19). The first start also downloads Electron, so it takes a little longer.

```
git clone https://github.com/TheWeeknder/playapp.git
cd playapp
npm install
npm start
```

This runs in **mock mode**: no Spotify account needed. App detection and switching are real, the playlists are samples, and nothing plays. The terminal shows what would have played.

### With your own Spotify

There is no public download, because Spotify limits a personal app to its owner and five approved users. To play real music, use your own Spotify app. This needs Spotify Premium.

1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) with the redirect URI `http://127.0.0.1:8888/callback`.
2. Copy `.env.example` to `.env` and set `SPOTIFY_CLIENT_ID` to its Client ID.
3. Run `npm start` and sign in from the playapp window.

The [install guide](docs/install-guide.md) covers everyday use.

## How it works

```mermaid
flowchart LR
  A[Windows focus events] --> B[Switching logic<br>pure state machine]
  C[Profiles and settings<br>SQLite] --> B
  B --> D[Play controller]
  D --> E[Spotify Web API]
  D --> F[Mock provider]
```

The hard part is deciding when _not_ to switch. Alt-Tab, the Start menu, the lock screen and admin prompts all take focus for a moment, and none of them mean you've changed what you're doing.

- **The switching logic is a pure function.** [`step.ts`](src/main/core/step.ts) takes a state and an input, and returns a new state and what to play. It has no clock, timers, Electron or Spotify code, so every timing case can be tested instantly.
- **It's tested with real and random input.** The tests replay focus sequences based on recordings from Windows, then run 1,000 random sequences and check rules such as "never play while on hold".
- **Music sits behind an interface.** Spotify and the mock provider are interchangeable, which is what makes mock mode possible.
- **The window is locked down.** It runs sandboxed, and the main process validates every request it makes. The interface is plain TypeScript, with no framework.

The [design doc](docs/design-doc.md) records each decision and the reason for it.

## Privacy

- Everything is stored on your PC. playapp has no server and no analytics, and talks only to Spotify.
- Apps are matched by program name. Window titles are never stored or logged. They're only checked to recognise Windows' own screens, such as Alt-Tab.
- Sign-in happens in your browser with PKCE, so there's no client secret. Tokens are encrypted on disk and never reach the window.

## Built with

Electron, TypeScript, SQLite (`node:sqlite`), Vitest and electron-builder. The only runtime dependency is [`@paymoapp/active-window`](https://www.npmjs.com/package/@paymoapp/active-window), which reports the focused window.

I built playapp with [Claude Code](https://claude.com/claude-code) as a coding partner, and most commits credit it as co-author.

## Development

| Command             | What it does                                           |
| ------------------- | ------------------------------------------------------ |
| `npm start`         | Build and run the app                                  |
| `npm test`          | Run the tests                                          |
| `npm run typecheck` | Check types                                            |
| `npm run lint`      | Run ESLint                                             |
| `npm run dist`      | Build the Windows installer into `out/` (needs `.env`) |

The code is in `src/`: `main` (switching logic, database, Spotify, tray), `renderer` (the window), `preload` and `shared`. `spikes/` holds the early experiments, with write-ups in [`docs/spike-notes/`](docs/spike-notes/).

---

playapp is a personal project and isn't affiliated with or endorsed by Spotify.
