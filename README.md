# Pillbell

**A friendly medication reminder that rings at pill o'clock, keeps you within safe doses, and never lets your data leave your phone.**

[**Open Pillbell →**](https://teddysabatier.github.io/pillbell/)

![All six Pillbell designs side by side](docs/screens/all-themes.jpg)

## Why Pillbell

Remembering medication is a small daily chore that matters a lot, and most reminder apps make it feel either clinical or nagging. Pillbell's goal is to make it effortless and a little fun:

- **It rings.** At each dose time you get a full alarm screen (or a plain notification, or a silent one, your choice per medication), with *Gulped it*, *Snooze* and *Skip*.
- **It keeps you safe.** Enter the limits from the leaflet or your doctor (*max per day*, *minimum time between doses*) and Pillbell checks your schedule as you set it up, suggests a schedule that fits, and warns you before you log a dose that would go over. Painkillers like ibuprofen can be *as needed*: no alarms, just a 24-hour gauge and "next one OK from 15:30". Some medications need space between them (a probiotic and an antibiotic, ibuprofen and paracetamol): set *keep apart* rules and Pillbell plans around them and warns you if two would land too close.
- **It is private by design.** No account, no server, no tracking. Everything lives in your browser's storage on your phone. Backups are a file you save yourself.
- **It is kind.** Playful words and animations instead of "YOU MUST TAKE YOUR MEDICINE". Missed a dose? Tap it on the list when you take it late. No judgement.
- **It shows how you are doing.** Streaks, a weekly and monthly taken rate, and per-medication bars.

Pillbell is a reminder, not medical advice. The limits are the ones you enter; it never suggests doses.

## Install it

It is a web app (PWA): no app store needed.

- **Android (Chrome):** open the link, then *Install* (or menu ⋮ → *Install app*).
- **iPhone (Safari):** Share → *Add to Home Screen*, then open Pillbell from the icon and allow notifications (iOS 16.4 or later).

The first launch walks you through notifications, the home screen and a test ding.

**Good to know:** phones freeze web apps when the screen is locked, so Pillbell's own alarm only rings while it is open. For a reminder that always fires, even locked, use *Settings → Add to my calendar*: every event is labelled *Pillbell*, and the app shows how to import it into its own Pillbell calendar so you can delete it all in one go.

## Six designs, one app

Pick a look in *Settings → Theme*. Every design has the same features and your data stays the same; only the way it looks and moves changes.

### Gumball Rx
Twist the knob and your dose drops out of the machine into today's haul.

<img src="docs/screens/gumball-today.jpg" width="230" alt="Gumball Rx: today"> <img src="docs/screens/gumball-alarm.jpg" width="230" alt="Gumball Rx: alarm"> <img src="docs/screens/gumball-stats.jpg" width="230" alt="Gumball Rx: stats">

### Lidbox
A weekly pill box: each dose is a compartment whose lid flips open when you take it.

<img src="docs/screens/lidbox-today.jpg" width="230" alt="Lidbox: today"> <img src="docs/screens/lidbox-alarm.jpg" width="230" alt="Lidbox: alarm"> <img src="docs/screens/lidbox-stats.jpg" width="230" alt="Lidbox: stats">

### Strike Anywhere
Every dose is a match. Swipe it across the striker to light it.

<img src="docs/screens/strike-today.jpg" width="230" alt="Strike Anywhere: today"> <img src="docs/screens/strike-alarm.jpg" width="230" alt="Strike Anywhere: alarm"> <img src="docs/screens/strike-stats.jpg" width="230" alt="Strike Anywhere: stats">

### Pop Sheet
A blister pack for your day. Press a bubble and the foil tears as the pill pops out.

<img src="docs/screens/popsheet-today.jpg" width="230" alt="Pop Sheet: today"> <img src="docs/screens/popsheet-alarm.jpg" width="230" alt="Pop Sheet: alarm"> <img src="docs/screens/popsheet-stats.jpg" width="230" alt="Pop Sheet: stats">

### Sun Arc
A smiling sun walks across your day; each dose sits on the arc at its exact time.

<img src="docs/screens/sunarc-today.jpg" width="230" alt="Sun Arc: today"> <img src="docs/screens/sunarc-alarm.jpg" width="230" alt="Sun Arc: alarm"> <img src="docs/screens/sunarc-stats.jpg" width="230" alt="Sun Arc: stats">

### The Daily Dose
Your doses as front-page news, with a rubber TAKEN stamp and an "Extra! Extra!" when the day is done.

<img src="docs/screens/dailydose-today.jpg" width="230" alt="The Daily Dose: today"> <img src="docs/screens/dailydose-alarm.jpg" width="230" alt="The Daily Dose: alarm"> <img src="docs/screens/dailydose-stats.jpg" width="230" alt="The Daily Dose: stats">

## What it does

- Reminders at set times, or every X hours/minutes between two times, on the days you choose, with an optional end date for a course.
- Per medication: amount and unit, form, colour, a note, and how to remind (alarm, notification, silent).
- Safety limits: max per day (rolling 24 h) and minimum gap, a live schedule check with "Fix it for me", and a warning before any over-limit dose.
- Keep apart: rules like "2 h from Amoxicillin" that work both ways, are checked in the schedule and before logging a dose.
- As-needed medications with a 24-hour gauge and take history.
- Snooze, skip, undo, nap a medication, finished courses.
- Stats: taken rate for 7 days and 4 weeks, streaks, per medication.
- Calendar export (.ics), labelled Pillbell, as an alarm that works when the phone is locked; backup and restore as a file, erase everything.
- Works offline once opened.

## For developers

Plain HTML, CSS and JavaScript modules: no build step, no dependencies. `js/core.js` holds the data, schedule, limits, alarms and notifications; each design lives in `themes/<name>/` (`theme.css` + `views.js`). Serve the folder with any static server to run it locally.
