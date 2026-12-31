# shahadati-cloud: accounts for «شهادتي»

Cloudflare Worker; the data lives in one SQLite-backed Durable Object (deployed with the Worker, no separate database or D1 permission). Sellers sign up, a manager approves them, then they log in;
their progress and certificates are kept on the server and certificates can be verified from any device.

## API
| Method | Path | Who |
|---|---|---|
| POST | /api/signup | anyone; account starts `pending` (an email in `ADMIN_EMAILS` plus the one-time `ADMIN_SETUP_CODE` becomes the first admin, only while no admin exists) |
| POST | /api/login | anyone; returns a token only for `approved` accounts |
| POST | /api/logout, GET /api/me, PUT /api/me/progress, POST /api/me/password | logged in |
| POST | /api/certs | logged in; GET /api/certs/:id is public |
| GET | /api/admin/stats, /api/admin/users?status=&q= | manager, admin |
| POST | /api/admin/users/:id `{action: approve\|reject\|suspend\|restore\|role}` | manager (sellers only), admin (all, roles) |
| POST | /api/admin/certs/:id/revoke | admin |

Passwords: PBKDF2-SHA256, 100k iterations. Tokens: random 256-bit, stored as SHA-256, 30 days.
8 wrong passwords lock the account for 15 minutes.

## خدماتي behind login (`src/gate.js`)
`/khadamaty/` is served only to approved supervisors (`kind`), managers and the admin; everyone else gets a login page (401/403).
`POST /khadamaty/session` with the bearer token sets an HttpOnly cookie for `/khadamaty`; it is the same session, so logout, password reset and suspension close it.
The github.io copies redirect here, but the repository is public: move the files out of it before خدماتي holds real data.

## Run locally
```
npm i -D wrangler
npx wrangler dev --port 8787 --var ADMIN_EMAILS:boss@test.dz --var ADMIN_SETUP_CODE:test-setup
node test.mjs            # end-to-end checks
```
Point the page at it: in the browser console `localStorage.setItem('shahadati.acc','http://localhost:8787')`.

## Deploy
```
npx wrangler secret put ADMIN_EMAILS      # the platform owner's email
npx wrangler secret put ADMIN_SETUP_CODE  # one-time code; the owner signs up with ?setup=CODE
npx wrangler deploy                       # prints https://shahadati-api.<subdomain>.workers.dev
```
Then set `<meta name="sh-accounts" content="https://shahadati-api.<subdomain>.workers.dev">` in `shahadati/index.html`.
While that meta is empty the site works as before, without accounts.
