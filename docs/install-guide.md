# Installing playapp

playapp starts the right Spotify playlist for what you're doing. You make a **profile** (for example "Focus"), add the apps you use for it, and pick a playlist. When you switch to one of those apps, its playlist starts by itself.

## Before you start

You need:

- a Windows 10 or 11 PC;
- **Spotify Premium** (without it, playapp can't start music);
- the **Spotify desktop app**, installed and signed in.

**Ask to be added first.** Send the person who gave you playapp your **full name** and the **email address of your Spotify account** (check it at spotify.com → Account). Wait until they say you've been added.

## Get started in 5 steps

### 1. Install

Download the **playapp Setup** file (`playapp Setup <version>.exe`) from the person who gave you playapp.

Your browser may warn that the file "isn't commonly downloaded". That's normal for a small new app. In the downloads list, choose **⋯ → Keep** (in Chrome: **Keep**).

Run the file. If Windows says **"Windows protected your PC"**, click **More info**, then **Run anyway**.

playapp installs for your account only (no admin rights needed) and starts. It adds a playapp icon to your desktop and the Start menu.

### 2. Find playapp

playapp lives in the tray, next to the clock at the bottom right. Look for the violet icon. If you don't see it, click the **^** arrow. **Click the icon** to open playapp.

![The playapp icon in the tray](images/tray-icon.png)

The first time, the window opens by itself with four steps to do. Each gets a ✓ when it's done.

![The four Get started steps](images/setup-steps.png)

### 3. Sign in to Spotify

Click **Sign in to Spotify**. Your browser opens. Click **Agree**, then come back to playapp.

<!-- ![Spotify's Agree page](images/spotify-approve.png) -->

### 4. Make a profile and add apps

Click **New profile**, type a name such as "Focus", and click **Create**.

![The New profile box](images/new-profile.png)

Click the profile, then **Add apps**. Click **Add** next to each app you use for it, then **Done**:

- **Recently focused** shows apps you've just used. If yours isn't there, click **Done**, switch to it for a moment, then click **Add apps** again.
- **Show running apps** shows apps that are open now. Use **Reload** after you open another one.

![Adding apps to a profile](images/add-app.png)

### 5. Pick a playlist

Click **Choose a playlist**, then **Use** next to the one you want (or paste a Spotify playlist link).

![Choosing a playlist](images/choose-playlist.png)

**Try it:** keep Spotify open and switch to one of the profile's apps. After about 5 seconds, its playlist starts.

## Everyday use

**Now playing.** Click the tray icon to see the song that's playing, with play/pause, skip and volume. On the other pages, a small player sits at the bottom left. A green bar next to a profile means its playlist is on.

![The Now playing page](images/now-playing.png)

**Switching.** playapp waits about 5 seconds before it changes the playlist, so a quick click on another app doesn't change the music. Going to the desktop cancels a switch that hasn't happened yet.

**Playing something else yourself.** If you pause the music or pick something else in Spotify, playapp leaves it alone for 1 minute, and the card at the bottom left turns amber. After that, it plays your app's playlist again. Click **Resume switching** if you don't want to wait, or use **Keep current music** (below) to keep yours for longer. You can also set a longer pause in **Settings**; it counts right away.

![Switching paused, with Resume switching](images/switching-paused.png)

**Keep current music.** Reading or researching? At the bottom left (or in the tray menu), choose how long playapp should keep the current music: 30 minutes, 1 hour, 2 hours, or until you turn it off.

**Notifications.** playapp shows a pop-up when it changes the playlist, when it can't, and when it pauses or resumes switching. Click one to open playapp.

![A playapp notification](images/notification.png)

**Settings** (bottom left) is where you can:

- sign out of Spotify;
- start playapp with Windows;
- turn notifications off;
- choose how see-through the window is;
- change the waits.

![Settings](images/settings.png)

**Which device plays.** If Spotify is already playing on another device, such as your phone, playapp changes the playlist there. Otherwise it plays on this PC.

## If something goes wrong

The first line of the tray menu (right-click the icon) shows what playapp is doing.

| You see | What to do |
|---|---|
| "Account not allowlisted" or "isn't allowed to use playapp yet" | You haven't been added yet, or the email doesn't exactly match your Spotify account. Ask the person who gave you playapp. |
| "Spotify not open" | Open the Spotify desktop app on this PC. |
| "Premium required" | Starting music needs Spotify Premium. |
| "Signed out" | Sign in again in **Settings**. Spotify asks about every 6 months. |
| "Paused by you" | You changed the music yourself. Wait 1 minute, or click **Resume switching**. |
| The music doesn't change | Check the app is in a profile, the profile isn't marked "inactive", and **Keep current music** is off. |

If you need help, send the log file. Type `%APPDATA%\playapp` into File Explorer's address bar and open `playapp.log`. It lists the apps you switch to, but never window titles or your Spotify sign-in.

## Updating

Run the new `playapp Setup <version>.exe`. Your profiles and sign-in are kept.

## Uninstalling

Go to **Windows Settings → Apps → Installed apps → playapp → Uninstall**.

- **Your profiles and sign-in stay** in `%APPDATA%\playapp`, in case you reinstall. Delete that folder to remove them.
- **To remove playapp's access to your Spotify account,** remove it from the apps listed in your account settings at spotify.com.
