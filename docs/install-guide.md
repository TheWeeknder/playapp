# Installing playapp

## 1. What playapp does

playapp picks your music for you. Open your homework app, and your study playlist starts. Open a game, and your game playlist starts.

## 2. Before you start

You need three things:

- A computer with **Windows** on it.
- **Spotify Premium**, the paid kind of Spotify. The free kind won't work.
- The **Spotify app** on that computer, with you signed in.

## 3. Ask to be let in

playapp only works for people on its guest list. To get on it:

1. Send the person who gave you playapp **your name**.
2. Also send them **the email you use for Spotify**.
3. Wait until they say "OK, you're in".

> **Ask a grown-up:** the email must be exactly the one on the Spotify account. You can check it on spotify.com, under Account.

## 4. Install it

1. Double-click **playapp Setup 0.4.0.exe**.
2. A blue box might say **"Windows protected your PC"**. That's normal. Click **More info**, then **Run anyway**.
3. Wait a few seconds. playapp installs and starts by itself.

> **Ask a grown-up:** the blue box shows up because the installer isn't "signed" (registered with Microsoft). It installs only for your Windows account, and it doesn't ask for an admin password.

## 5. Find playapp

1. Look at the bottom-right of the screen, next to the clock.
2. playapp is a **small dot** there.
3. Can't see it? Click the little **^** arrow. It may be hiding in there.
4. **Right-click** the dot to open playapp's menu.

## 6. Set it up

The first time, a window opens with a **Get started** box. It has 4 steps. Each step gets a ✓ when it's done.

1. **Sign in to Spotify.**
   - Click the **Settings** tab, then **Sign in to Spotify**.
   - Your web browser opens. Click to agree.
   - Go back to playapp. It now says you're signed in.
2. **Make a profile.** A profile is a group of apps that share one playlist.
   - Click the **Profiles** tab.
   - Type a name, like "Homework".
   - Click **Create profile**.
3. **Add an app to it.**
   - Click your profile's name to open it.
   - Under **Recently focused**, click **Add** next to your app.
   - Not there? Click **Show running apps** and find it in that list.
4. **Pick a playlist.**
   - Click **Choose from my playlists**.
   - Click **Use** next to the playlist you want.

When all 4 steps have a ✓, the box goes away. You're done!

## 7. Try it

1. Make sure the Spotify app is open.
2. Click on the app you added, like your homework app.
3. Wait about 10 seconds.
4. Your playlist starts!

## 8. Handy buttons

Find these in playapp's menu (right-click the dot) or in its window.

- **Keep current music:** stops playapp changing songs for a while. Great for reading. Pick **30 minutes**, **1 hour**, **2 hours** or **Until I turn it off**.
- **Let playapp switch again:** turns **Keep current music** off early.
- **Resume auto-switching:** in the menu. Use it if you changed the music yourself and want playapp back in charge.
- **Start playapp when I sign in to Windows:** a tick box in **Settings**. playapp then starts by itself every time.
- **Sign out:** in **Settings**. Disconnects playapp from your Spotify.

## 9. If something goes wrong

The top line of playapp's menu tells you what it's doing.

| If you see | Try this |
|---|---|
| "isn't allowed to use playapp yet" or "Account not allowlisted" | You're not on the guest list yet. Ask the person who gave you playapp. |
| "Spotify not open" or "Open the Spotify app on this PC" | Open the Spotify app, then try again. |
| "Premium required" | You need Spotify Premium, the paid kind. |
| "Signed out" | Go to **Settings** and click **Sign in to Spotify** again. |
| "Paused by you" | You changed the music yourself, so playapp is waiting. Click **Resume auto-switching**. |
| The music doesn't change | Check your app is in a profile. Check the profile doesn't say "inactive". Check **Keep current music** is off. |

## 10. Getting a new version

1. Get the new **playapp Setup** file.
2. Double-click it.
3. That's it. Your profiles stay the same.

## 11. Removing playapp

1. Open **Windows Settings**.
2. Click **Apps**, then **Installed apps**.
3. Find **playapp** and click **Uninstall**.

## 12. Extra details (for grown-ups)

- **Typing an app's name:** in a profile you can also type the app's program file name, such as `WINWORD.EXE` for Word or `Code.exe` for VS Code.
- **Waits:** a playlist starts about 10 seconds after you switch to a linked app. If another profile's music is already playing, playapp waits about 1 minute first, so a quick look at another app doesn't change the music. Both waits can be changed in **Settings**.
- **"Paused by you":** if you change the music in Spotify yourself, playapp leaves it alone for 5 minutes.
- **Which speaker:** if Spotify is already playing on another device, such as a phone, playapp changes the playlist there.
- **Signing in again:** Spotify asks for a new sign-in about every 6 months.
- **Where things are kept:** settings and sign-in are in `%APPDATA%\playapp`. Uninstalling keeps them, in case you reinstall. Delete that folder to remove them too.
- **The log:** `%APPDATA%\playapp\playapp.log` helps when something goes wrong. It names the apps you switch to, but never window titles or the Spotify sign-in.
- **Spotify access:** to remove playapp completely from the Spotify account, sign in at spotify.com and remove playapp from the apps listed in the account settings.
