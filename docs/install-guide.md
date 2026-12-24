# Installing playapp

playapp plays a Spotify playlist that matches what you're doing. You group apps and link each group to a playlist; playapp calls a group a "profile". When you switch to one of those apps, its playlist starts by itself.

## 1. What you need

- A Windows 10 or 11 PC.
- **Spotify Premium.** Without it playapp can sign in but can't start music.
- The **Spotify desktop app**, installed and signed in.

## 2. Ask to be added (before you install)

playapp's Spotify connection only lets in people who have been added by hand. Send the person who gave you playapp:

- your **full name**;
- the **email address of your Spotify account**. It must be exactly the one Spotify has (check it at spotify.com → Account).

Wait until they tell you you've been added. Until then, signing in shows "This Spotify account isn't allowed to use playapp yet".

## 3. Install

1. When you download **`playapp Setup 0.5.1.exe`**, your browser may say it "isn't commonly downloaded" and to make sure you trust it. New, unsigned files always get this warning. Keep the file only if it came from the person who gave you playapp:
   - **Microsoft Edge:** in the downloads list, point at the file, click **⋯**, then **Keep**. If asked again, click **Show more**, then **Keep anyway**.
   - **Google Chrome:** in the downloads list, click the file, then **Keep** (or **Download suspicious file**).
2. Run **`playapp Setup 0.5.1.exe`**.
3. Windows may say **"Windows protected your PC"**. This is because the installer isn't signed with a publisher certificate, which is normal for small personal apps. Click **More info**, then **Run anyway**.
4. It installs straight away for your Windows account only, with no admin rights needed. It adds a desktop and Start menu shortcut, then starts playapp.

## 4. First use

1. playapp runs in the background as a small violet icon (its "tray icon": a window with a play triangle in front) among the icons next to the clock, at the bottom right of the screen. If you don't see it, click the **^** (Show hidden icons) arrow there. Click the icon to open playapp, or right-click it for its menu.
2. The first time, the playapp window opens by itself, with **four steps** at the top of its main page:
   1. **Sign in to Spotify:** click **Sign in to Spotify** on the main page (it is also in **Settings**, at the bottom left). Your browser opens, so approve playapp there, then come back.
   2. **Create a profile:** click **New profile** on the left, type a name, such as "Focus", and click **Create**.
   3. **Add an app to it:** click the profile's card on the left and add the app you use for that activity. Apps are listed by their name, such as **Visual Studio Code**, with the program file (`Code.exe`) under it.
      - **Recently focused** lists apps you've just used.
      - **Show running apps** lists apps with an open window, 10 at a time. **Show all running apps** lists everything, background programs included.
      - You can also type the app's program file name, such as `WINWORD.EXE` for Word. It shows its full name once playapp has seen that app in front.
   4. **Pick a playlist for it:** click **Choose a playlist**, then **Use** next to the one you want, or paste a Spotify playlist link.

   Each step gets a ✓ when it's done. When all four have one, the box goes away.

3. Keep the Spotify app open. Now switch to the app you added, and its playlist starts after about 5 seconds.

## 5. Everyday use

- **Now playing:** to open the window, click the tray icon (or right-click it and choose **Open playapp**). Its main page shows the song that is playing, with its album cover, back, play/pause, next and volume. **Open Spotify** opens the song in Spotify. A moving green bar next to a profile means its playlist is playing. A small player at the bottom left shows the song on every other page.
- **Switching between profiles:** if one profile's music is already playing, playapp waits about 5 seconds before switching, so a quick click on another app doesn't change the music. You can change both waits in **Settings**. Going to the desktop cancels a switch that hasn't happened yet; the music keeps playing.
- **Changing the music yourself:** if you pick something else in Spotify, playapp leaves it alone for 1 minute ("Paused by you"). To let it switch again sooner, press **Resume switching** at the bottom left of the playapp window (or choose it in the tray menu), or press play in the window.
- **Keep current music:** while you're reading or researching, choose **Keep current music** in the tray menu or at the bottom left of the window. Pick 30 minutes, 1 hour, 2 hours or **Until I turn it off**. To end it early, choose **Let playapp switch again**.
- **Notifications:** playapp pops up a notification in the corner of the screen when it changes the playlist, when it can't, and when it pauses switching because you changed the music in Spotify yourself (and again when that pause is over). Click one to open playapp. To turn them off, untick **Show a notification when playapp switches or pauses** in **Settings**.
- **Window glass:** in **Settings**, choose how see-through playapp is: **Clear**, **Balanced** or **Solid**.
- **Which device plays:** if Spotify is already playing on another device, such as your phone, playapp changes the playlist there. Otherwise it plays on this PC.
- **Start with Windows:** in **Settings**, tick **Start playapp when I sign in to Windows**.
- **Signing out:** **Settings → Sign out**.

## 6. If something goes wrong

The tray menu's first line shows what playapp is doing.

| You see | What to do |
|---|---|
| "isn't allowed to use playapp yet" or "Account not allowlisted" | You haven't been added yet, or the email doesn't match your Spotify account exactly. Ask the person who gave you playapp. |
| "Spotify not open" or "Open the Spotify app on this PC" | Start the Spotify desktop app on this PC, then try again. |
| "Premium required" | Playback needs Spotify Premium. |
| "Signed out" | Sign in again in **Settings**. Spotify asks for this about every 6 months. |
| "Paused by you" | You changed the music yourself. playapp waits 1 minute, or press **Resume switching** at the bottom left of the playapp window (or in the tray menu), or press play in the window. |
| The music doesn't change | Check the app is in a profile and the profile isn't marked "inactive". Also check that **Keep current music** isn't on. |

If you need help, the details are in a log file. To find it, type `%APPDATA%\playapp` into the address bar of File Explorer and open `playapp.log`. It names the apps you switch to, but never window titles or your Spotify sign-in.

## 7. Updating

Run the new `playapp Setup <version>.exe`. Your profiles and sign-in are kept.

## 8. Uninstalling

Go to **Windows Settings → Apps → Installed apps → playapp → Uninstall**. Your profiles and sign-in stay in the `%APPDATA%\playapp` folder in case you reinstall. To remove them too, type that into File Explorer's address bar and delete the folder. To also remove playapp's access from your Spotify account, sign in at spotify.com and remove playapp from the apps listed in your account settings.
