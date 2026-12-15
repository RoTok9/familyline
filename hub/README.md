# The hub

One private window for looking after every app we build. It installs as a window app from the browser, and it is live at the address the `deploy hub` workflow prints.

How it works:

1. The hub serves its own pages (`ui/`, packed into `src/assets.js` by `tools/build_hub.py`).
2. Signing in takes the hub key (`HUB_KEY`, or `ADMIN_KEY` when no hub key is set). The browser only keeps a sign-in cookie that scripts cannot read.
3. Each app's admin key lives in the hub as a secret. The hub passes requests on to the app's admin API and never sends a key to the browser.
4. Anything that cannot be undone asks for the hub key again. Everything done through the hub is written to the activity log, with the window it came from.

Adding an app:

1. Give the app an admin API protected by a key.
2. Add it to `APPS` in `src/index.js`: how to reach it, its home-screen summary, and the list of operations the hub may pass on (mark the ones that need the key again with `confirm`).
3. Add its screens to `ui/hub.js` and its accent colour to `ui/hub.css`.
4. Run `python3 tools/build_hub.py`, then `npm test` in `hub/`.

Family Line is the first app: open reports (look, hold, decide), family book totals, and the stored-photo check.
