# Family dashboard

Hebrew (RTL) home-screen web app for a family tablet. No build step, no dependencies, no server-side code.

- `docs/` the app itself; this is the folder GitHub Pages serves
- `private/` your own settings backup; ignored by Git, never publish it
- `test.mjs` tests for the rules in `docs/logic.js`

Run locally: `python -m http.server 8123 --directory docs`, then open http://localhost:8123
Test: `node --test`

Oldest supported browser: Safari on iOS 12. Avoid newer syntax and CSS (`?.`, `??`, flex `gap`, `:is()`).

Weather comes from Open-Meteo. Buses come from Open Bus Stride (hasadna): planned timetable, not live arrivals.
Family data stays in the browser's localStorage. Move it between devices with the backup file in Settings.

## GitHub Pages
Repository Settings > Pages > Deploy from a branch > `main`, folder `/docs`.

## Install on the tablet
Open the Pages address, then iPad: Safari > Share > Add to Home Screen. Android: Chrome menu > Add to Home screen.
Open the installed app, then Settings > load backup file. Import after installing: on iPad the installed app has its own storage.
