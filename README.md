# Family Line

A private family book everyone writes in, for iPhone and iPad. Add a memory, and the people who were there add their side of it. Bulletin boards anyone can start and everyone pins to. One question for the whole family every week.

"Family Line" is a working name. It lives in `app/config.js`, `app/index.html`, `mobile/capacitor.config.json`, `codemagic.yaml`, `site/` and `store/LISTING.md`.

## What is here

1. `app/` The app itself: plain HTML, CSS and JavaScript, no build step.
2. `server/` Cloudflare Worker. One private Durable Object per family (SQLite, photos included) plus a small directory for invite codes. `npm test` runs 130 end-to-end checks against a local copy.
3. `mobile/` Capacitor shell with the Xcode project for iPhone and iPad.
4. `site/` Home, help, privacy and terms pages for GitHub Pages.
5. `store/` App Store listing text, review notes, privacy answers, icon and screenshots.
6. `tools/` Scripts: sample pictures, the browser test that drives every screen, icon and launch image.

## How accounts work

There is no email and no password. Starting or joining a family book creates a member with a random key kept on the device. A new device signs in with a one-time code made from the old device or by an organizer.

## More than one book

One person can be in several books: their family, their in-laws, a group of friends. Each book is a separate membership with its own key, so the server needs nothing new. The app keeps the list on the device (`lt.books`) and remembers which book is open. Tapping the book's name opens the list, with "Join another book" and "Start a new book". A sign-in saved by version 1.0 (`lt.creds`) is carried over on first launch.

## Ship it

1. Pick the final name and a public support address, then run `tools/set_support.sh you@yourdomain.com`.
2. Create a private GitHub repo and push this folder to `main`.
3. Repo secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (the same two Saturday Sweater uses) and `ADMIN_KEY` (any long random string).
4. Turn on GitHub Pages (Settings > Pages > Source: GitHub Actions). The site and server deploy on push.
5. Check `https://familyline.tokarskirj.workers.dev/health` answers, and that `app/config.js` points at it.
6. In Codemagic, add the repo. The existing App Store Connect key works.
7. In App Store Connect, create the app with bundle id `app.familyline.memories` and fill it in from `store/LISTING.md`.
8. Push a tag such as `ios-1.0.0-1`. Codemagic builds and uploads. Choose the build in App Store Connect and submit.

## Before every build

`python3 tools/preflight.py --live` checks for what App Completeness rejections are made of: placeholders, buttons with no action, missing pages, missing permission text, wrong asset sizes, and a server or website that is not up. Codemagic runs it first and stops the build if anything fails.

`python3 tools/seed_demo.py https://familyline.tokarskirj.workers.dev` creates the sample family App Review can join. Paste the invite code it prints into the review notes in `store/LISTING.md`.

## After launch

Apple expects reports about content to be handled within 24 hours. Open reports across all families: `GET /admin/reports` with the header `x-admin-key`. Each family's organizers can also review reports inside the app.

## Local testing

```
cd server && npm install && npx wrangler dev --port 8787
cd app && python3 -m http.server 8788 --bind 127.0.0.1
# open http://localhost:8788/index.html?api=http://127.0.0.1:8787
python3 tools/sample_photos.py /tmp/lt/photos && python3 tools/drive.py /tmp/lt/shots
```
