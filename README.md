# Find our day 🗓️

Plan a get-together without the group-chat back and forth. Make an event, send the link, and everyone taps the days and times they're free (morning, afternoon or evening). The best day updates live as friends answer. No app or sign-up for your friends.

## How it fits together

| Part | Where it lives | What it does |
|---|---|---|
| `apps-script/Code.gs` | Google Apps Script (your Google account) | Stores events and answers, reads linked calendars |
| `index.html` + images | GitHub Pages (this repo) | The page friends open from the link |
| `config.js` | This repo | Holds your Apps Script link, so the page knows where to save answers |

You set up Google first, then paste its link into `config.js`.

---

## Step 1: Set up the Google Apps Script

Easiest on a computer.

1. Go to **[script.google.com](https://script.google.com)** and click **New project**.
2. Click **Untitled project** at the top and rename it **Find our day**.
3. Open [`apps-script/Code.gs`](apps-script/Code.gs) in this repo and click the **copy** button (top right of the file view).
4. In the Apps Script editor, select everything in `Code.gs`, delete it, paste, then click 💾 **Save**.
5. Set the time zone. Click ⚙️ **Project Settings** on the left and set **Time zone** to **(GMT-06:00) Central Time – Chicago**, or your own. It decides what "today" is and when morning, afternoon and evening start.

   *Optional:* on the same page, tick **Show "appsscript.json" manifest file in editor**. Then replace that file's contents with [`apps-script/appsscript.json`](apps-script/appsscript.json), which sets the time zone and web app settings for you.

## Step 2: Publish it as a web app

1. Click **Deploy → New deployment**.
2. Next to **Select type**, click the ⚙️ gear and choose **Web app**.
3. Fill in:
   - **Description:** `Find our day`
   - **Execute as:** **Me**
   - **Who has access:** **Anyone**. This lets friends use it without signing in.
4. Click **Deploy**, then **Authorize access**, and pick your Google account.
5. If you see **"Google hasn't verified this app"**, that's expected for your own script. Click **Advanced → Go to Find our day (unsafe) → Allow**.
   - It asks to *connect to an external service* (to read calendar links people paste) and to *store data* (events and answers).
6. Copy the **Web app URL**. It looks like `https://script.google.com/macros/s/AKfy…/exec`.

**Check it works:** open the Web app URL. You should see **"Find our day is running ✅"**. You can also add `?api=room&room=test` to the end of it, which should show text starting with `{"room":"test"`.

Only `Code.gs` is needed in the Apps Script project. There's no `Index.html`.

## Step 3: Connect the page to your script

1. In this repo, open **[`config.js`](config.js)** and click the ✏️ pencil (Edit).
2. Paste your Web app URL between the quotes:
   ```js
   window.FIND_OUR_DAY_API_URL = 'https://script.google.com/macros/s/AKfy…/exec';
   ```
3. Click **Commit changes**.

## Step 4: Turn on GitHub Pages

1. In this repo go to **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **Deploy from a branch**.
3. Set **Branch** to **main** and folder **/ (root)**, then click **Save**.
4. After 1–2 minutes your app is live at
   **https://mbellinger-sketch.github.io/FindOurDay/**

> **Private repo note:** GitHub Pages for a *private* repo needs a paid GitHub plan (Pro, Team or Enterprise). On a free account, make the repo public first: **Settings → General → Danger Zone → Change visibility**. Nothing secret is in these files. The Apps Script link only lets people use the app, the same as sharing an event link.

## Step 5: Use it

1. Open your Pages link on your iPhone in Safari.
2. Create an event: pick an emoji, name it, choose the dates and which times people can pick.
3. Tap **Send the link** and choose your group chat.
4. Friends tap the link, pick their name, and tap their days.

*Tip:* in Safari, tap Share → **Add to Home Screen** for an app icon.

---

## Making changes later

- **Changed `Code.gs`?** Paste the new version into Apps Script, save, then go to **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. The link stays the same, so `config.js` doesn't change.
- **Don't use "New deployment" again.** That creates a *new* link, and you'd have to update `config.js`.
- **Changed the page?** Commit to `main`. GitHub Pages updates within a minute or two.

## Good to know

- **No logins, but answers are protected.** Each phone gets a private key when it joins, so only that phone (or the host) can change that person's answers. The phone that creates an event is the host: only it can edit the event, lock in the day or remove people. To use another phone, open **Settings › Use on another phone** and send yourself the personal link.
- **Locking in the day:** the host taps 🔒 **Lock in this day**. Everyone then sees "It's on!" with Add to calendar buttons.
- **Calendar links** that people paste are kept in your script's storage. Friends only see which times are busy, never event details.
- **Old events are deleted** 30 days after their last date.
- **Limits:** up to 40 people per event, 120 days per event, about 60 changes a minute per event and 40 new events an hour. The script uses your Google account's free Apps Script quota, which is plenty for friend groups.
- **iMessage preview:** every link shows the same "Find our day" card. The share message adds the event's emoji and name.
- **Preview mode:** if `config.js` is empty, the page still works but only saves on that phone. Handy for trying it out.

See [TESTING.md](TESTING.md) for what ten testers asked for and what changed.

## Files

```
index.html             the app (one page)
TESTING.md             tester feedback and what changed
config.js              your Apps Script link goes here
og.jpg                 link preview image for iMessage
icon.png, icon-512.png Home Screen icons
manifest.webmanifest   Home Screen app settings
.nojekyll              tells GitHub Pages to serve files as-is
apps-script/Code.gs    paste into Google Apps Script
apps-script/appsscript.json   optional Apps Script settings
```
