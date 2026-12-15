# Condor SAV demo

Demo page for a Condor Mobile after-sales service point (Khadamaty). All addresses, tickets and stock are sample data.

- `index.html`: service point app (v8: repair timeline with dated steps computed from today, ready-for-pickup ticket SAV-24816 with pickup code + QR, quote approval updates the timeline, warranty dates computed from today, empty state in the centre finder, compact top bar on sub-screens, lighter logos, French copy polish; v7: app shell with separate screens for tracking, warranty, diagnosis & prices, booking, centres and products; bottom tab bar on phones; installable PWA with offline mode (`manifest.webmanifest`, `sw.js`, `icons/`); ticket and phone validation; recent searches; booking slots that respect the current time)
- `v7.html`: previous app version
- `v6.html`: last single-page version (v6: nearest Khadamaty centre finder, 49 real points; v5: IMEI warranty check, self-diagnosis and live phone tests, official parts prices, home pickup, software updates, pre-repair checklist, protection plans, QR appointment ticket, quote approval in tracking, chat assistant)
- `v5.html`, `v4.html`, `v3.html`: older versions of the service point page
- `v1/`: first app-style draft
- `shahadati/`: «شهادتي» training and certificate platform (Condor Academy)
- `shahadati-server/`: hosting-ready server for «شهادتي» (central record, Ed25519 signatures, server-side grading, revocation). See its README.
