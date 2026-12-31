# Condor SAV demo

Demo page for a Condor Mobile after-sales service point (Khadamaty). All addresses, tickets and stock are sample data.

- `index.html`: customer app (v9: tracking, stock, bookings and home pickups read live data shared with the desk; "my requests" card with cancel; rating after pickup; 69 wilayas; tracking link `?t=SAV-24817`; v8: repair timeline with dated steps computed from today, ready-for-pickup ticket SAV-24816 with pickup code + QR, quote approval updates the timeline, warranty dates computed from today, empty state in the centre finder, compact top bar on sub-screens, lighter logos, French copy polish; v7: app shell with separate screens for tracking, warranty, diagnosis & prices, booking, centres and products; bottom tab bar on phones; installable PWA with offline mode (`manifest.webmanifest`, `sw.js`, `icons/`); ticket and phone validation; recent searches; booking slots that respect the current time)
- `staff.html`: service-point desk (v9): tickets by stage, intake form, quotes, pickup-code handover, customer messages, printed receipt with QR, incoming requests, parts stock, Excel export, undo
- `store.js`: sample data and actions shared by both pages, kept in localStorage. There is no server and no sign-in: replace this file with API calls before real use
- `qr.js`: QR generator (MIT, Kazuhiko Arase)
- `v8.html`, `v7.html`: previous app versions
- `v6.html`: last single-page version (v6: nearest Khadamaty centre finder, 49 real points; v5: IMEI warranty check, self-diagnosis and live phone tests, official parts prices, home pickup, software updates, pre-repair checklist, protection plans, QR appointment ticket, quote approval in tracking, chat assistant)
- `v5.html`, `v4.html`, `v3.html`: older versions of the service point page
- `v1/`: first app-style draft
- `shahadati/`: «شهادتي» training and certificate platform (Condor Academy)
- `shahadati/khadamaty/`: copy of the v9 app served at https://shahadati.app/khadamaty/ and linked from the academy's navigation. Differs from the root copy only in `index.html` (trial strip with a link back, noindex, starts in the academy's language). Supervisors, managers and the admin only: the login is checked by `shahadati-cloud/src/gate.js`, and the github.io copies redirect there
- `shahadati/maktabati/`: «مكتبتي» reading library (https://shahadati.app/maktabati/): `books.js` core books and role paths, `tr.js` French and English, `deep.{ar,fr,en}.js` detailed summaries, `daily.js` one added per day, `scenes.js` interactive drawings, `i18n.js` interface text. Uses the academy session: shelves are public, books need an approved account, progress is saved in the account (`progress.books`, local copy `shahadati.books.<user id>`)
- `shahadati-server/`: hosting-ready server for «شهادتي» (central record, Ed25519 signatures, server-side grading, revocation). See its README.
