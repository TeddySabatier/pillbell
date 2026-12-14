# Pillbell

**A friendly medication planner that reminds you on your locked phone, keeps you within safe doses, and keeps what you take on your phone.**

[**Open Pillbell →**](https://teddysabatier.github.io/pillbell/)

![All six Pillbell designs side by side](docs/screens/all-themes.jpg)

## Why Pillbell

Remembering medication is a small daily chore that matters a lot, and most reminder apps make it feel either clinical or nagging. Pillbell's goal is to make it effortless and a little fun:

- **It reminds you, even on a locked phone.** Phones freeze web apps when the screen is locked, so Pillbell uses notifications: turn them on in Settings and each dose pops up when it is due, with *Gulped it* and *Snooze 10 min* buttons. A small Pillbell server knows only *when* to ring (your dose times and time zone), never what you take; the phone fills in the rest. Prefer no server at all? Pillbell can instead turn your schedule into a calendar file, labelled *Pillbell*, for your phone's calendar to ring.
- **It keeps track.** Tap *taken* or *skip* on Today; history and streaks live in Stats.
- **It keeps you safe.** Enter the limits from the leaflet or your doctor (*max per day*, *minimum time between doses*) and Pillbell checks your schedule as you set it up, suggests a schedule that fits, and warns you before you log a dose that would go over. Painkillers like ibuprofen can be *as needed*: no reminders, just a 24-hour gauge and "next one OK from 15:30". Some medications need space between them (a probiotic and an antibiotic, ibuprofen and paracetamol): set *keep apart* rules and Pillbell plans around them and warns you if two would land too close.
- **It is private by design.** No account, no tracking. Your medications and history live in your browser's storage on your phone; with notifications on, the notification server gets only the dose times (with their days and end date), your time zone and the address your browser's push service gave this phone. It never stores your IP address, and its web server logs requests without it. Your browser's push service (Google, Apple, Mozilla) sees when a push arrives, so it can tell your dose times; and the designs load their fonts from Google Fonts, which sees your IP address when they download. Backups are a file you save yourself.
- **It is kind.** Playful words and animations instead of "YOU MUST TAKE YOUR MEDICINE". Missed a dose? Tap it on the list when you take it late. No judgement.
- **It shows how you are doing.** Streaks, a weekly and monthly taken rate, and per-medication bars.

Pillbell is a reminder, not medical advice. The limits are the ones you enter; it never suggests doses.

## Install it

It is a web app (PWA): no app store needed.

- **Android (Chrome):** open the link, then *Install* (or menu ⋮ → *Install app*).
- **iPhone (Safari):** Share → *Add to Home Screen*, then open Pillbell from the icon.

The first launch offers to turn on notifications (or, where the browser can't have them, points you to the calendar), then walks you through putting Pillbell on your home screen.

**Notifications:** *Settings → Notifications*, then *Send a test*. On iPhone they need iOS 16.4 or later and Pillbell opened from the Home Screen icon, and iOS shows no buttons on them: tap the notification to open Pillbell. *Gulped it* only logs the dose if it fits your limits and keep-apart rules; otherwise it opens Pillbell so you decide. Notifications use the phone's notification sound, not an alarm, and Android may deliver one a few minutes late in battery saving. The notification shows the medication's name, so your lock screen does too unless the phone hides notification content.

**Or the calendar:** use *Add to calendar* in Settings (Today offers it too while notifications are off). Settings shows the steps for iPhone and Google Calendar to import the file into a calendar named *Pillbell*, so you can delete it all in one go. On Google Calendar, set that calendar's default notification to 0 minutes.

## Six designs, one app

Pick a look in *Settings → Theme*. Every design has the same features and your data stays the same; only the way it looks and moves changes.

### Gumball Rx
Twist the knob and your dose drops out of the machine into today's haul.

<img src="docs/screens/gumball-today.jpg" width="230" alt="Gumball Rx: today"> <img src="docs/screens/gumball-settings.jpg" width="230" alt="Gumball Rx: reminders"> <img src="docs/screens/gumball-stats.jpg" width="230" alt="Gumball Rx: stats">

### Lidbox
A weekly pill box: each dose is a compartment whose lid flips open when you take it.

<img src="docs/screens/lidbox-today.jpg" width="230" alt="Lidbox: today"> <img src="docs/screens/lidbox-settings.jpg" width="230" alt="Lidbox: reminders"> <img src="docs/screens/lidbox-stats.jpg" width="230" alt="Lidbox: stats">

### Strike Anywhere
Every dose is a match. Swipe it across the striker to light it.

<img src="docs/screens/strike-today.jpg" width="230" alt="Strike Anywhere: today"> <img src="docs/screens/strike-settings.jpg" width="230" alt="Strike Anywhere: reminders"> <img src="docs/screens/strike-stats.jpg" width="230" alt="Strike Anywhere: stats">

### Pop Sheet
A blister pack for your day. Press a bubble and the foil tears as the pill pops out.

<img src="docs/screens/popsheet-today.jpg" width="230" alt="Pop Sheet: today"> <img src="docs/screens/popsheet-settings.jpg" width="230" alt="Pop Sheet: reminders"> <img src="docs/screens/popsheet-stats.jpg" width="230" alt="Pop Sheet: stats">

### Sun Arc
A smiling sun walks across your day; each dose sits on the arc at its exact time.

<img src="docs/screens/sunarc-today.jpg" width="230" alt="Sun Arc: today"> <img src="docs/screens/sunarc-settings.jpg" width="230" alt="Sun Arc: reminders"> <img src="docs/screens/sunarc-stats.jpg" width="230" alt="Sun Arc: stats">

### The Daily Dose
Your doses as front-page news, with a rubber TAKEN stamp and an "Extra! Extra!" when the day is done.

<img src="docs/screens/dailydose-today.jpg" width="230" alt="The Daily Dose: today"> <img src="docs/screens/dailydose-settings.jpg" width="230" alt="The Daily Dose: reminders"> <img src="docs/screens/dailydose-stats.jpg" width="230" alt="The Daily Dose: stats">

## What it does

- Reminders at set times, or every 1–12 hours or 5–240 minutes (in 5-minute steps) between two times, on the days you choose, with an optional end date for a course.
- Per medication: amount and unit, form, colour and a note.
- Safety limits: max per day (rolling 24 h) and minimum gap, a live schedule check with "Fix it for me", and a warning before any over-limit dose.
- Keep apart: rules like "2 h from Amoxicillin" that work both ways, are checked in the schedule and before logging a dose.
- As-needed medications with a 24-hour gauge and take history.
- Taken, skip, undo, nap a medication, finished courses. A dose counts as due for 2 h after its time, then as missed (you can still mark it taken).
- Stats: taken rate for 7 days and 4 weeks, streaks, per medication. History older than 120 days is cleared.
- Notifications on a locked phone (web push), with *Gulped it* (checked against your limits and keep-apart rules first) and *Snooze 10 min*.
- Calendar export (`pillbell-schedule.ics`) as the alternative: every event is titled *Pillbell · name (dose)* and tagged Pillbell, with an alert at the dose time, and the file names its calendar Pillbell; Pillbell notices when it is out of date. As-needed medications are not in it. Backup and restore as a file, erase everything.
- English or French: *Settings → Language* (phone language, English, Français; by default it follows the phone). Changing it reloads the app; notifications and the calendar file follow the chosen language.
- Works offline once opened.

## For developers

Plain HTML, CSS and JavaScript modules: no build step, no dependencies. `js/core.js` holds the data, schedule, limits and the calendar file; each design lives in `themes/<name>/` (`theme.css` + `views.js`), listed in `js/themes.js`. Serve the folder with any static server to run it locally. The designs load their fonts from Google Fonts.

Languages: every visible text is written as `L('English', 'Français')` (from `js/i18n.js`), so both versions sit side by side in the code. The language is picked once at start-up from the setting (`auto` follows the browser's first preferred language, French if it starts with `fr`, English otherwise); the service worker gets it from the copy of the data in IndexedDB.

Notifications: `js/push.js` subscribes and sends the dose times to the push server; `sw.js` (a module service worker that imports `js/core.js`) shows the due doses when an empty push wakes it, reading a copy of the data that `core.save()` keeps in IndexedDB (`js/idb.js`). The server lives in [`server/`](server/README.md), with its own README and deploy guide. To use a local server, set `localStorage['pillbell.api']` to its URL (e.g. `http://127.0.0.1:8787`) and add your local origin to the server's `ALLOWED_ORIGINS`.
