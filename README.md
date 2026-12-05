# Vibe Tourism (website + backend ek saath)

```
vibe-tourism/
├── index.html, packages.html, booking.html, login.html, account.html, admin.html ...   <- website
├── css/style.css
├── js/   config.js (API address) · api.js (login/session/toast) · script.js (common UI)
│         packages.js · booking.js · auth.js · account.js · admin.js
└── api/  server.js (Node + SQLite, koi npm install nahi) · test.js
```

## Chalane ka tarika (Node 22.5+ chahiye)
```bash
cd vibe-tourism
cp api/.env.example api/.env     # phir api/.env kholke JWT_SECRET aur ADMIN_EMAIL badlo
npm start                        # http://localhost:3000  (website + API dono)
npm test                         # backend tests (45)
```
Pehli baar chalane pe 6 packages database me apne-aap add ho jate hain.
Bina `.env` ke bhi chalta hai (random secret use hota hai, restart pe sab logout ho jate hain).

## Admin kaise banein
1. `api/.env` me `ADMIN_EMAIL=aapki@email.com` likho, server restart karo.
2. `http://localhost:3000/login.html` -> **Create account** -> usi email se signup.
3. Seedha **Admin dashboard** khulega (navbar me "Admin" link bhi aa jata hai).

## Kya kya kaam karta hai
- **Packages** (home + packages page): database se aate hain. Admin se add/edit/hide/delete karo, website pe turant dikhta hai
- **Search** (home page) -> packages page pe filter; date/guests booking form tak jaati hai
- **Booking**: package dropdown + live price database se; login ho to "My bookings" me dikhta hai
- **Login / Signup**, **My account** (bookings + saved packages)
- **Like, Save, Reviews** (packages page; login chahiye)
- **Contact form** aur **Newsletter**: database me save, admin dashboard me dikhte hain
- **Admin**: stats, booking status change, packages CRUD, messages, subscribers
- Dark mode (navbar button), Hindi / Marathi language (navbar + home hero)

## Deploy
- **Option A (aasan):** poora folder Render/Railway pe daalo, Start command `npm start`.
  Env vars: `NODE_ENV=production`, `JWT_SECRET`, `ADMIN_EMAIL`, `TRUST_PROXY=1`, `DB_PATH=/data/data.db` (+ persistent disk). Website aur API ek hi URL pe.
- **Option B:** website Netlify pe, backend Render pe. Tab `js/config.js` me
  `window.VIBE_API = 'https://<service>.onrender.com'` karo aur backend ke `CORS_ORIGIN` me Netlify URL daalo.
