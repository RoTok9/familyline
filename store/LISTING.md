# Store listing: Family Line

Everything to paste into App Store Connect. Character counts are checked against Apple's limits.

## Basics

1. Bundle id: `app.familyline.memories`
2. Name (30 max): `Family Line: Memory Book` (24)
3. Subtitle (30 max): `Family memories, told together` (30)
4. Primary category: Lifestyle. Secondary: Photo & Video.
5. Price: Free. No in-app purchases. Available in the United States only for 1.0 (other regions need extra declarations). Not offered on Mac or Vision Pro.
10. Version 1.0.0, released manually after approval.
6. Support URL: https://rotok9.github.io/familyline/support.html
7. Marketing URL: https://rotok9.github.io/familyline/
8. Privacy Policy URL: https://rotok9.github.io/familyline/privacy.html
9. License agreement: Apple's standard EULA. The in-app terms are at https://rotok9.github.io/familyline/terms.html

## Promotional text (170 max, 157)

`A private family book everyone writes in. Add a memory, and the people who were there add their side of it. One new question for the whole family every week.`

## Keywords (100 max, 94)

`memory book,photo album,grandparents,stories,journal,legacy,keepsake,private,scrapbook,history`

## Description (4000 max, 1639)

```
Family Line is a private book of memories that your whole family writes together.

ONE MEMORY, EVERY SIDE OF IT
Add a photo or a few, the year, and what was happening. Then everyone who was there adds how they remember it. Each person writes in their own ink color, and every side is kept next to the original.

BULLETIN BOARDS
Start a board about anything: "Gram's best sleeping spots", "Times Dad looked like a movie star". Everyone pins photos and notes to it. When it is finished, mark it complete and it is kept in the archive.

FAMILY FAVORITES
Heart the pictures you love. The most-hearted picture of the week, the month and the year gets its own spot.

ONE QUESTION A WEEK
Every Monday the whole family gets the same question. What was the first home you remember? What was the best meal we ever had together? The answers stay in the book, so the stories your parents and grandparents tell are saved in their own words.

A BOOK THAT GOES BACK AS FAR AS YOU DO
Memories are kept by year, from last weekend back to the oldest photo in the shoebox. If all you remember is the year, the year is enough.

ONLY YOUR FAMILY
A family book is invite only. No ads, no strangers, no public profiles. Family Line does not ask for an email address, a phone number or your contacts. You join with a nine-letter code from someone in your family.

MADE FOR EVERY GENERATION
Large, clear type with three text sizes. Works on iPhone and iPad. Nothing in the app depends on sound.

YOUR FAMILY IS IN CHARGE
Organizers can remove anything from the book. Anyone can report or block, and you can delete your account and everything you added at any time.
```

## Screenshots (in store/app-store)

1. iPhone: App Store Connect takes the 6.3 inch size (1206 x 2622), in store/app-store/iphone-6.3. The 6.9 inch originals (1320 x 2868) are alongside: iphone-1-book, iphone-2-memory, iphone-3-board, iphone-4-week, iphone-5-boards, iphone-6-your-side, iphone-7-welcome, iphone-8-person. Retake them all with tools/store_shots.py.
2. iPad 13 inch, 2064 x 2752: ipad-1-book, ipad-2-memory, ipad-3-board, ipad-4-week, ipad-5-add.
3. The pictures in them are drawings made for the listing (tools/sample_photos.py), and the Hartwell family is fictional.

## App Review notes (paste into "Notes")

The same steps also go in TestFlight > Test Information > Beta App Review Information > Review Notes. Beta review rejected build 7 under Guideline 2.1(a) when that box was empty.

The sample family (The Hartwell Family) is live on the server. Its invite code is kept only in the App Review notes in App Store Connect, because this repository is public: swap it in for SAMPLE-CODE when pasting.

```
Family Line is a private family book. There is no username or password: an account is created on the device when someone starts or joins a family book, so no demo login is needed.

A sample family with memories, boards and answers is ready to look through: tap "Join with an invite code", enter the sample family code SAMPLE-CODE, type any name and tick the agreement box.

To review from scratch:
1. Tap "Start a family book", enter any name and book name, tick the agreement box.
2. Add a memory (title, year, optional photos and story). Open it to add "your side", heart it, edit or remove it.
3. "Boards" holds bulletin boards: start one, pin photos or notes to it, mark it complete to move it to Completed boards.
4. "This week" shows the weekly question and answers.
5. "Family" shows the invite code. To see a second member, install on another device (or delete the app and reinstall), choose "Join with an invite code" and enter that code.

User-generated content safeguards (Guideline 1.2):
- Users must agree to the Terms and family rules (no tolerance for objectionable content or abusive users) before creating or joining.
- Text is filtered for severe terms before it is posted.
- Any memory, side, answer, board, pin or member can be reported (memory or board > More > Report; "Report" under each side, answer and pin; Family > Options > Report). Reported content is hidden for the reporter at once and held for everyone after a second report or an organizer's report.
- Any member can be blocked (memory > More > Block, or Family > Options > Block). Blocking hides everything that member adds.
- Organizers review reports in Family > Reports to review and can remove content and members. The developer also reviews all open reports within 24 hours and removes violating content and accounts.
- Contact details are on the support page linked from Family > Help and contact.

Account deletion (Guideline 5.1.1(v)): Family > Delete my account. It deletes the account and, by the user's choice, everything they added.

The app does not use email, phone number, contacts, location, tracking or third-party analytics. Notifications are local only (an optional weekly reminder).

First run: after starting or joining a book, a short five-step welcome tour appears. Tap Next to read it or Skip to go straight in. It can be reopened from Family > How Family Line works.

Boards: anyone in the family can pin to a board, and the person who started a board is the one who can mark it complete or reopen it. To try that, start a board of your own.
```

Submitted for App Review on December 15, 2026: version 1.0.0, build 10.

## Version 1.1.0 (not yet submitted)

What's New text (4000 max):

Now you can be in more than one book. Keep one for each side of the family and one for your friends. Tap the name of your book at the top to join another book with an invite code, start a new one, or move between them. Each book stays private to the people in it.

Invites are easier too. The invite link now opens the app right on the book you were invited to, with the code filled in. New to Family Line? The same link takes you to the App Store first.

Extra line for the App Review notes: "New in 1.1: a person can belong to more than one family book. Tap the book's name at the top of the Book tab (or at the top of the side rail on iPad) to open Your books, then Start a new book or Join another book. Account deletion works per book from the Family tab. Invite links (https://familyline.tokarskirj.workers.dev/j#CODE) open a web page with an App Store button and an "Open in Family Line" button, which opens the app's join screen through the familyline:// link scheme."

Before submitting: 1.0.0 has to be released first (released December 17, 2026). The help page has the "Be in more than one book" entry.

## App Privacy answers ("nutrition label")

1. Data collected: yes.
2. Contact Info > Name: collected, linked to the user, used for App Functionality, not used for tracking.
3. User Content > Photos or Videos: collected, linked to the user, App Functionality, not tracking.
4. User Content > Other User Content (stories, answers): collected, linked to the user, App Functionality, not tracking.
5. Identifiers > User ID (the member id): collected, linked to the user, App Functionality, not tracking.
6. Nothing else. No tracking.

## Age rating answers

1. User-generated content: yes. Messaging or chat: no. Advertising: no.
2. Parental controls and age assurance: none.
3. All content descriptors (violence, sexual content, profanity, gambling, and so on): none.
4. Answer the rest as "no" or "none". Apple calculates the rating from these.

## Export compliance

The app only uses standard HTTPS. Info.plist already sets ITSAppUsesNonExemptEncryption to false, so App Store Connect should not ask.
