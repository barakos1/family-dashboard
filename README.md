# Family dashboard

Hebrew (RTL) home-screen web app for a family tablet. Any family can use it: each device keeps its own data. No build step, no dependencies, no server-side code.

- `docs/` the app itself; this is the folder GitHub Pages serves
- `private/` your own settings backup; ignored by Git, never publish it
- `test.mjs` tests for the rules in `docs/logic.js`

Run locally: `python -m http.server 8123 --directory docs`, then open http://localhost:8123
Test: `node --test`

Oldest supported browser: Safari on iOS 12. Avoid newer syntax and CSS (`?.`, `??`, flex `gap`, `:is()`).

## First run and settings
A device with nothing saved opens a welcome screen: names, city and bus stop numbers, or load a backup, or look at the sample board.
In Settings you can add, remove, reorder and recolor people, mark each one as a child (has a school timetable) or an adult, and change the city and stops.
Both displays adapt to the family size (`boardLayout` in `docs/logic.js`), including families with no children.

## Data
Weather comes from Open-Meteo, for the chosen city. City search uses Open-Meteo's geocoding, then the bus stop list for towns it does not know by their Hebrew spelling.
Buses come from Open Bus Stride (hasadna): planned timetable, not live arrivals. A ride that ends in the stop's own town shows the stop name, any other ride shows the town.
Family data stays in the browser's localStorage. Move it between devices with the backup file in Settings.
Saved data and backups from before the city could be chosen have no `city`; they load as Petah Tikva (`migrate` in `docs/logic.js`).

## Google Calendar
Read only, optional. Each family deploys a small Google Apps Script (`docs/calendar-script.txt`) in its own account and pastes the address in Settings; `docs/calendar.html` explains the steps in Hebrew and fills in the calendar names.
A calendar named like a person belongs to that person, any other to the whole family; Settings can change this. In a family calendar, "name: event" goes to the person named.
Anyone who has the script address can read those events. It is kept in localStorage and in the backup file, so never commit or share either.
Google sign-in on the page was ruled out: the target iPad (iOS 12) is too old for it, and a public calendar would expose the family's schedule.

## GitHub Pages
Repository Settings > Pages > Deploy from a branch > `main`, folder `/docs`.

## Install on the tablet
Open the Pages address, then iPad: Safari > Share > Add to Home Screen. Android: Chrome menu > Add to Home screen.
Open the installed app and fill in the welcome screen, or load a backup file there. Do this after installing: on iPad the installed app has its own storage.
