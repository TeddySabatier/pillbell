# Pillbell

**A friendly medication planner that puts your reminders in your phone's calendar, keeps you within safe doses, and never lets your data leave your phone.**

[**Open Pillbell →**](https://teddysabatier.github.io/pillbell/)

![All six Pillbell designs side by side](docs/screens/all-themes.jpg)

## Why Pillbell

Remembering medication is a small daily chore that matters a lot, and most reminder apps make it feel either clinical or nagging. Pillbell's goal is to make it effortless and a little fun:

- **Your calendar does the ringing.** Phones freeze web apps when the screen is locked, so an alarm inside Pillbell can't be trusted. Instead, Pillbell turns your schedule into a calendar file, labelled *Pillbell*, that you import once into its own calendar. Your phone's calendar then reminds you at each dose, even when it is locked. If your meds change, Pillbell tells you to swap in the new file.
- **It keeps track.** Tap *taken* or *skip* on Today; history and streaks live in Stats.
- **It keeps you safe.** Enter the limits from the leaflet or your doctor (*max per day*, *minimum time between doses*) and Pillbell checks your schedule as you set it up, suggests a schedule that fits, and warns you before you log a dose that would go over. Painkillers like ibuprofen can be *as needed*: no calendar events, just a 24-hour gauge and "next one OK from 15:30". Some medications need space between them (a probiotic and an antibiotic, ibuprofen and paracetamol): set *keep apart* rules and Pillbell plans around them and warns you if two would land too close.
- **It is private by design.** No account, no server, no tracking. Everything lives in your browser's storage on your phone. Backups are a file you save yourself.
- **It is kind.** Playful words and animations instead of "YOU MUST TAKE YOUR MEDICINE". Missed a dose? Tap it on the list when you take it late. No judgement.
- **It shows how you are doing.** Streaks, a weekly and monthly taken rate, and per-medication bars.

Pillbell is a reminder, not medical advice. The limits are the ones you enter; it never suggests doses.

## Install it

It is a web app (PWA): no app store needed.

- **Android (Chrome):** open the link, then *Install* (or menu ⋮ → *Install app*).
- **iPhone (Safari):** Share → *Add to Home Screen*, then open Pillbell from the icon.

The first launch walks you through the home screen and adding your reminders to your calendar.

**Setting up reminders:** use *Add to calendar* on Today or in Settings. Settings shows the steps for iPhone and Google Calendar to import the file into a calendar named *Pillbell*, so you can delete it all in one go. On Google Calendar, set that calendar's default notification to 0 minutes.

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

- Reminders at set times, or every X hours/minutes between two times, on the days you choose, with an optional end date for a course.
- Per medication: amount and unit, form, colour and a note.
- Safety limits: max per day (rolling 24 h) and minimum gap, a live schedule check with "Fix it for me", and a warning before any over-limit dose.
- Keep apart: rules like "2 h from Amoxicillin" that work both ways, are checked in the schedule and before logging a dose.
- As-needed medications with a 24-hour gauge and take history.
- Taken, skip, undo, nap a medication, finished courses.
- Stats: taken rate for 7 days and 4 weeks, streaks, per medication.
- Calendar export (.ics), labelled Pillbell, which is how reminders reach you, even on a locked phone; Pillbell notices when it is out of date. Backup and restore as a file, erase everything.
- Works offline once opened.

## For developers

Plain HTML, CSS and JavaScript modules: no build step, no dependencies. `js/core.js` holds the data, schedule, limits and the calendar file; each design lives in `themes/<name>/` (`theme.css` + `views.js`). Serve the folder with any static server to run it locally.
