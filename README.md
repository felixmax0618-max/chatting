# Private Chat — revised MVP

Next.js + React private messaging starter.

## Pages
- `/` — English registration/sign-in only. No globe, location information, or administrator link.
- `/chat` — English messenger with a left conversation list, the all-members room at the top, friend adding by username, and private one-to-one conversations. No globe or location information.
- `/AdminFelix` — restricted administrator console. It is not linked from public pages and requires a separate administrator password.

## Registration
Users register with a unique username and password. On successful registration, the page displays a success notice and automatically opens `/chat`.

## Administrator console
The administrator console displays an interactive globe using MapLibre globe projection, visitor records, approximate IP-derived location history, registered accounts, and conversations. Rotate the globe and zoom in to see street and building map layers; visitor pins remain approximate IP-derived positions. It supports deleting visitor records (including associated location history), accounts, and conversations. The console refreshes automatically every 15 seconds.

The hidden URL is not a security boundary by itself. The administrator password and signed, HTTP-only session cookie provide access control. Use HTTPS and a strong secret in production.

## Location accuracy
IP geolocation is approximate and cannot reliably identify a person's exact street, road, building, or physical position. The administrator globe can display road/building map layers when zoomed in, but this does not make an IP-derived visitor marker more precise. Visitors must explicitly check the location-sharing box on the sign-in/registration form; only then is an approximate IP location recorded. Location details remain off the public home and chat pages and are shown only in the administrator console.

## Requirements
- Node.js 20.9+
- PostgreSQL 14+
- npm

## Windows PowerShell setup
1. Extract the ZIP and open PowerShell in the project folder.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set `DATABASE_URL`.
5. Generate a session secret:
   `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
   Put the result in `SESSION_SECRET`.
6. Generate an administrator password hash (replace the example password):
   `node -e "const b=require('bcryptjs'); console.log(b.hashSync('YOUR-ADMIN-PASSWORD', 12))"`
   Put the result in `ADMIN_PASSWORD_HASH`.
7. Run `npx prisma db push` to add the friendship, room membership, and global-room fields while preserving existing records.
8. Run `npx prisma generate`
9. Run `npm run dev`
10. Open `http://localhost:3000`; administrator console: `http://localhost:3000/AdminFelix`.

## Known MVP limitations
- Chat refreshes by polling; WebSocket push is not implemented. Friend additions immediately create a private conversation (no friend-request approval workflow in this MVP).
- Visitor presence is based on a browser heartbeat and a 90-second threshold.
- IP location is approximate and depends on an external lookup provider.
- Before public deployment, add rate limiting, CSRF/origin protection, privacy/retention controls, audit logs, admin logout, backups, monitoring, and authorization rules for private conversations.


## Location consent

Approximate IP location is recorded only after a signed-in visitor explicitly checks the location-sharing box on the home form. The map shows a visitor pin only when the IP lookup returns coordinates. Localhost/private-network IP addresses cannot be geolocated and therefore have no map pin.


## Visitor globe troubleshooting

- A visitor is recorded when they open the chat after signing in. The chat page initializes the visitor record and refreshes online presence every 30 seconds.
- A map pin is shown only when that visitor has explicitly checked the approximate-location sharing option on the sign-in page. The choice is remembered in that browser.
- Localhost testing resolves the development machine's public egress IP; it does not show a precise GPS position. If both IP geolocation providers fail, the visitor remains in the visitor list but has no map pin until a later opted-in visit succeeds.
- The administrator map uses MapLibre's globe projection with world copies disabled. Zooming in loads street/building detail from the selected vector tile style where available.
- After updating, restart the development server. Existing signed-in users should return to the sign-in page, check the location-sharing option, sign in, and then open the chat.
