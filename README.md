# Stocki

Stock management for small businesses. An internal web app for staff, and part of the iziker family next to
Bookingz (`iziker-bookings`) and Resobar (`iziker-restobar`).

**Live demo:** https://zbayla.github.io/iziker-stocki/

## What it does
| Area | Functions |
|---|---|
| Today | What needs attention: items out of stock, items to order, late deliveries, batches to use soon |
| Items | Categories, units, packs, barcodes, places, minimum and maximum, shelf labels with barcodes |
| Record | Receive, use, waste, transfer and correct, by search, camera or hand scanner, with undo |
| Orders | Suggested orders per supplier in whole packs, email and print, full or partial delivery |
| Counts | Count a place or a category, see the differences, correct the stock |
| Recipes | Ingredient cost, margin, how many you can make, and sales that take ingredients out of stock |
| Reports | Stock value, use, waste, expiry, what matters most (ABC/XYZ), slow stock |
| Settings | Places, suppliers, team roles, CSV import and export, full copy |

It works on phones and computers, in dark and light colours, and opens without a connection after the first visit.

## Demo and live
- **Demo:** while `url` in `site/config.js` is empty, the app loads a sample café and saves only in the browser.
- **Live:** with a Supabase project, a team shares one stock. See [docs/setup.md](docs/setup.md).

## Structure
- `site/`: everything that gets published. Plain HTML, CSS and JavaScript modules, with no build step.
  - `js/core.js`: all stock rules (movements, cost, batches, reorder points). No screen code.
  - `js/store.js`, `js/cloud.js`: saving, offline queue, database connection.
  - `js/views/`: one file per screen.
  - `iz-ui.js`, `iz-ui.css`, `iz-gate.js`: shared iziker files. Keep them the same in all three apps.
- `supabase/`: database tables, access rules and first owner.
- `tests/`: stock rules, the real schema in an embedded Postgres, and two devices syncing.
- `docs/`: [setup](docs/setup.md) and [how the numbers work](docs/numbers.md).

## Work on it
```bash
npm ci
npm test
npm start    # http://127.0.0.1:8130
```
On a Mac you can also double-click `Start Stocki.command`. Opening `site/index.html` straight from the folder does not work:
browsers block JavaScript modules there.

Add `?nogate` to the address to skip the intro. A new file in `site/js` must also be listed in `site/sw.js`.

## Branches
`main` is production, `develop` is integration, and every change starts on its own `feature/…` or `fix/…` branch.
CI checks the site, runs the tests and scans for secrets. A merge to `main` publishes to GitHub Pages.
See [CONTRIBUTING.md](CONTRIBUTING.md).
