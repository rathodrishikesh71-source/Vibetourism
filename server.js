// Vibe Tourism backend — zero dependencies, Node 22.5+
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const nodePath = require('node:path');
const { DatabaseSync } = require('node:sqlite');

// ---------- config ----------
if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith('#') && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}
const PORT = process.env.PORT || 3000;
let SECRET = process.env.JWT_SECRET || '';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';   // Render/Railway/Nginx ke peeche ho tabhi 1 karo
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').toLowerCase();
const ORIGINS = (process.env.CORS_ORIGIN || '*').split(',').map(s => s.trim());
const DB_PATH = process.env.DB_PATH || './data.db';
if (!SECRET || SECRET.length < 32 || /change-me/i.test(SECRET)) {
  if (process.env.NODE_ENV === 'production') { console.error('JWT_SECRET set karo (kam se kam 32 character, random)!'); process.exit(1); }
  SECRET = crypto.randomBytes(32).toString('hex');
  console.warn('⚠️  JWT_SECRET weak/missing hai -> is baar random secret use ho raha hai (server restart pe sab logout ho jayenge). api/.env me lamba JWT_SECRET daalo.');
}

// ---------- database ----------
const db = new DatabaseSync(DB_PATH);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  phone TEXT, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS places (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT, location TEXT,
  category TEXT, price REAL DEFAULT 0, duration_days INTEGER, image_url TEXT,
  gallery TEXT DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1,
  old_price REAL, badge TEXT, includes TEXT DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  place_id INTEGER REFERENCES places(id) ON DELETE SET NULL,
  name TEXT NOT NULL, email TEXT, phone TEXT NOT NULL, travel_date TEXT,
  guests INTEGER DEFAULT 1, message TEXT, status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY, place_id INTEGER NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5), comment TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE (place_id, user_id));
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT,
  subject TEXT, message TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS subscribers (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS reactions (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  place_id INTEGER NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('like','save')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, place_id, kind));
`);

// purane database (pehle ka data.db) me naye columns add karo
{
  const have = db.prepare('PRAGMA table_info(places)').all().map(c => c.name);
  for (const [c, def] of [['old_price', 'REAL'], ['badge', 'TEXT'], ['includes', "TEXT DEFAULT '[]'"]])
    if (!have.includes(c)) db.exec(`ALTER TABLE places ADD COLUMN ${c} ${def}`);
}

// ---------- helpers ----------
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const b64 = b => Buffer.from(b).toString('base64url');
const sign = data => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');

function makeToken(user) {
  const body = b64(JSON.stringify({ id: user.id, role: user.role, exp: Date.now() + 30 * 864e5 }));
  return `${body}.${sign(body)}`;
}
function readToken(tok) {
  const [body, sig] = (tok || '').split('.');
  if (!body || !sig) return null;
  const good = sign(body);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  return p.exp > Date.now() ? p : null;
}
function hashPw(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function checkPw(pw, stored) {
  const [salt, hash] = stored.split(':');
  const h = crypto.scryptSync(pw, salt, 64);
  return crypto.timingSafeEqual(h, Buffer.from(hash, 'hex'));
}
const publicUser = u => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role });
const str = (v, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v, d) => (Number.isInteger(+v) && v !== '' && v !== null ? +v : d);

// naive in-memory rate limit: max N hits / minute / ip / bucket
const hits = new Map();
function limit(ip, bucket, max) {
  if (process.env.NODE_ENV === 'test') return;
  const k = `${bucket}:${ip}`, now = Date.now();
  const arr = (hits.get(k) || []).filter(t => now - t < 60000);
  arr.push(now); hits.set(k, arr);
  if (arr.length > max) throw new HttpError(429, 'Bahut zyada requests, thodi der baad try karo');
}
setInterval(() => hits.clear(), 5 * 60000).unref();

// ---------- routes ----------
const routes = [];
const route = (method, path, handler) =>
  routes.push({ method, re: new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler });
const needAuth = ctx => { if (!ctx.user) throw new HttpError(401, 'Pehle login karo'); return ctx.user; };
const needAdmin = ctx => { if (needAuth(ctx).role !== 'admin') throw new HttpError(403, 'Sirf admin ke liye'); };

route('GET', '/api/health', () => ({ ok: true }));

// --- auth
route('POST', '/api/auth/signup', ctx => {
  limit(ctx.ip, 'auth', 10);
  const name = str(ctx.body.name, 100), email = str(ctx.body.email, 200).toLowerCase();
  const phone = str(ctx.body.phone, 20), pw = String(ctx.body.password || '');
  if (!name) throw new HttpError(400, 'Naam daalo');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Sahi email daalo');
  if (pw.length < 6) throw new HttpError(400, 'Password kam se kam 6 character ka ho');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw new HttpError(409, 'Ye email already registered hai');
  const role = ADMIN_EMAIL && email === ADMIN_EMAIL ? 'admin' : 'user';
  const r = db.prepare('INSERT INTO users (name,email,phone,password_hash,role) VALUES (?,?,?,?,?)')
    .run(name, email, phone, hashPw(pw), role);
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(r.lastInsertRowid);
  return { status: 201, data: { token: makeToken(user), user: publicUser(user) } };
});
route('POST', '/api/auth/login', ctx => {
  limit(ctx.ip, 'auth', 10);
  const email = str(ctx.body.email, 200).toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!user || !checkPw(String(ctx.body.password || ''), user.password_hash))
    throw new HttpError(401, 'Email ya password galat hai');
  return { token: makeToken(user), user: publicUser(user) };
});
route('GET', '/api/me', ctx => publicUser(needAuth(ctx)));

// --- places
const PLACE_SELECT = `
  SELECT p.*, COALESCE(ROUND(AVG(r.rating),1),0) AS avg_rating, COUNT(DISTINCT r.id) AS review_count,
    (SELECT COUNT(*) FROM reactions x WHERE x.place_id=p.id AND x.kind='like') AS likes
  FROM places p LEFT JOIN reviews r ON r.place_id=p.id`;
const fmtPlace = (p, uid) => {
  const out = { ...p, gallery: JSON.parse(p.gallery || '[]'), includes: JSON.parse(p.includes || '[]'), active: !!p.active };
  if (uid) {
    const k = db.prepare('SELECT kind FROM reactions WHERE user_id=? AND place_id=?').all(uid, p.id).map(x => x.kind);
    out.liked = k.includes('like'); out.saved = k.includes('save');
  }
  return out;
};
route('GET', '/api/places', ctx => {
  const q = ctx.query, where = [], args = [];
  if (ctx.user?.role !== 'admin' || q.all !== '1') where.push('p.active=1');
  if (q.category) { where.push('p.category=?'); args.push(q.category); }
  if (q.q) { where.push('(p.title LIKE ? OR p.location LIKE ? OR p.description LIKE ?)'); const s = `%${q.q}%`; args.push(s, s, s); }
  if (q.maxPrice) { where.push('p.price<=?'); args.push(+q.maxPrice || 0); }
  const order = { price_asc: 'p.price ASC', price_desc: 'p.price DESC', rating: 'avg_rating DESC', new: 'p.id DESC', oldest: 'p.id ASC' }[q.sort] || 'p.id DESC';
  const limitN = Math.min(int(q.limit, 20), 100), offset = Math.max(int(q.offset, 0), 0);
  const sql = `${PLACE_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} GROUP BY p.id ORDER BY ${order} LIMIT ? OFFSET ?`;
  return db.prepare(sql).all(...args, limitN, offset).map(p => fmtPlace(p, ctx.user?.id));
});
route('GET', '/api/places/:id', ctx => {
  const p = db.prepare(`${PLACE_SELECT} WHERE p.id=? GROUP BY p.id`).get(+ctx.params.id);
  if (!p || (!p.active && ctx.user?.role !== 'admin')) throw new HttpError(404, 'Place nahi mila');
  return fmtPlace(p, ctx.user?.id);
});
function placeFields(b, partial) {
  const f = {};
  const set = (k, v) => { if (!partial || b[k] !== undefined) f[k] = v; };
  set('title', str(b.title, 200)); set('description', str(b.description, 5000));
  set('location', str(b.location, 200)); set('category', str(b.category, 50));
  set('price', Math.max(+b.price || 0, 0)); set('duration_days', int(b.duration_days, null));
  set('image_url', str(b.image_url, 500));
  set('old_price', +b.old_price > 0 ? +b.old_price : null); set('badge', str(b.badge, 30));
  set('includes', JSON.stringify(Array.isArray(b.includes) ? b.includes.map(x => str(x, 40)).filter(Boolean).slice(0, 8) : []));
  set('gallery', JSON.stringify(Array.isArray(b.gallery) ? b.gallery.map(x => str(x, 500)).slice(0, 20) : []));
  set('active', b.active === false || b.active === 0 ? 0 : 1);
  if (!partial && !f.title) throw new HttpError(400, 'Title zaroori hai');
  if (partial && f.title === '') throw new HttpError(400, 'Title khali nahi ho sakta');
  return f;
}
route('POST', '/api/places', ctx => {
  needAdmin(ctx);
  const f = placeFields(ctx.body, false), keys = Object.keys(f);
  const r = db.prepare(`INSERT INTO places (${keys}) VALUES (${keys.map(() => '?')})`).run(...keys.map(k => f[k]));
  return { status: 201, data: fmtPlace(db.prepare(`${PLACE_SELECT} WHERE p.id=? GROUP BY p.id`).get(r.lastInsertRowid)) };
});
route('PUT', '/api/places/:id', ctx => {
  needAdmin(ctx);
  const f = placeFields(ctx.body, true), keys = Object.keys(f);
  if (!keys.length) throw new HttpError(400, 'Kuch update karne ko nahi diya');
  const r = db.prepare(`UPDATE places SET ${keys.map(k => k + '=?')} WHERE id=?`).run(...keys.map(k => f[k]), +ctx.params.id);
  if (!r.changes) throw new HttpError(404, 'Place nahi mila');
  return fmtPlace(db.prepare(`${PLACE_SELECT} WHERE p.id=? GROUP BY p.id`).get(+ctx.params.id));
});
route('DELETE', '/api/places/:id', ctx => {
  needAdmin(ctx);
  const r = db.prepare('DELETE FROM places WHERE id=?').run(+ctx.params.id);
  if (!r.changes) throw new HttpError(404, 'Place nahi mila');
  return { deleted: true };
});

// --- reviews
route('GET', '/api/places/:id/reviews', ctx =>
  db.prepare(`SELECT r.id, r.rating, r.comment, r.created_at, u.name AS user_name, r.user_id
    FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.place_id=? ORDER BY r.id DESC LIMIT 100`).all(+ctx.params.id));
route('POST', '/api/places/:id/reviews', ctx => {
  const u = needAuth(ctx), pid = +ctx.params.id, rating = int(ctx.body.rating, 0);
  if (rating < 1 || rating > 5) throw new HttpError(400, 'Rating 1 se 5 ke beech ho');
  if (!db.prepare('SELECT 1 FROM places WHERE id=?').get(pid)) throw new HttpError(404, 'Place nahi mila');
  db.prepare(`INSERT INTO reviews (place_id,user_id,rating,comment) VALUES (?,?,?,?)
    ON CONFLICT(place_id,user_id) DO UPDATE SET rating=excluded.rating, comment=excluded.comment`)
    .run(pid, u.id, rating, str(ctx.body.comment, 1000));
  return { status: 201, data: { saved: true } };
});
route('DELETE', '/api/reviews/:id', ctx => {
  const u = needAuth(ctx), rv = db.prepare('SELECT * FROM reviews WHERE id=?').get(+ctx.params.id);
  if (!rv) throw new HttpError(404, 'Review nahi mila');
  if (rv.user_id !== u.id && u.role !== 'admin') throw new HttpError(403, 'Allowed nahi');
  db.prepare('DELETE FROM reviews WHERE id=?').run(rv.id);
  return { deleted: true };
});

// --- likes & saved
for (const kind of ['like', 'save']) {
  route('POST', `/api/places/:id/${kind}`, ctx => {   // toggle
    const u = needAuth(ctx), pid = +ctx.params.id;
    if (!db.prepare('SELECT 1 FROM places WHERE id=?').get(pid)) throw new HttpError(404, 'Place nahi mila');
    const ex = db.prepare('SELECT 1 FROM reactions WHERE user_id=? AND place_id=? AND kind=?').get(u.id, pid, kind);
    if (ex) db.prepare('DELETE FROM reactions WHERE user_id=? AND place_id=? AND kind=?').run(u.id, pid, kind);
    else db.prepare('INSERT INTO reactions (user_id,place_id,kind) VALUES (?,?,?)').run(u.id, pid, kind);
    return { [kind === 'like' ? 'liked' : 'saved']: !ex };
  });
}
route('GET', '/api/saved', ctx => {
  const u = needAuth(ctx);
  return db.prepare(`${PLACE_SELECT} JOIN reactions x ON x.place_id=p.id AND x.user_id=? AND x.kind='save'
    WHERE p.active=1 GROUP BY p.id ORDER BY x.created_at DESC`).all(u.id).map(p => fmtPlace(p, u.id));
});

// --- bookings / enquiry (login optional)
route('POST', '/api/bookings', ctx => {
  limit(ctx.ip, 'booking', 5);
  const b = ctx.body, name = str(b.name || ctx.user?.name, 100), phone = str(b.phone || ctx.user?.phone, 20);
  if (!name) throw new HttpError(400, 'Naam daalo');
  if (!/^[+\d][\d\s-]{6,18}$/.test(phone)) throw new HttpError(400, 'Sahi phone number daalo');
  const email = str(b.email, 200).toLowerCase();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Sahi email daalo');
  const date = str(b.travel_date, 30);
  if (date) {
    const cutoff = new Date(Date.now() - 864e5).toISOString().slice(0, 10);   // aaj ki date allowed (timezone ke liye 1 din ka cushion)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) throw new HttpError(400, 'Travel date sahi daalo');
    if (date < cutoff) throw new HttpError(400, 'Travel date purani nahi ho sakti');
  }
  const guests = int(b.guests, 1);
  if (guests < 1 || guests > 50) throw new HttpError(400, 'Guests 1 se 50 ke beech hone chahiye');
  const pid = b.place_id ? int(b.place_id, null) : null;
  if (pid) {
    const pl = db.prepare('SELECT active FROM places WHERE id=?').get(pid);
    if (!pl || !pl.active) throw new HttpError(404, 'Ye package ab available nahi hai');
  }
  const r = db.prepare(`INSERT INTO bookings (user_id,place_id,name,email,phone,travel_date,guests,message)
    VALUES (?,?,?,?,?,?,?,?)`).run(ctx.user?.id ?? null, pid, name, email, phone,
    date, guests, str(b.message, 2000));
  return { status: 201, data: { id: Number(r.lastInsertRowid), status: 'pending', message: 'Request mil gayi, jaldi contact karenge!' } };
});
route('GET', '/api/bookings/mine', ctx => {
  const u = needAuth(ctx);
  return db.prepare(`SELECT b.*, p.title AS place_title FROM bookings b LEFT JOIN places p ON p.id=b.place_id
    WHERE b.user_id=? ORDER BY b.id DESC`).all(u.id);
});
route('GET', '/api/admin/bookings', ctx => {
  needAdmin(ctx);
  const st = ctx.query.status;
  return db.prepare(`SELECT b.*, p.title AS place_title FROM bookings b LEFT JOIN places p ON p.id=b.place_id
    ${st ? 'WHERE b.status=?' : ''} ORDER BY b.id DESC LIMIT 500`).all(...(st ? [st] : []));
});
route('PATCH', '/api/admin/bookings/:id', ctx => {
  needAdmin(ctx);
  const st = str(ctx.body.status, 20);
  if (!['pending', 'confirmed', 'cancelled', 'completed'].includes(st)) throw new HttpError(400, 'Status galat hai');
  const r = db.prepare('UPDATE bookings SET status=? WHERE id=?').run(st, +ctx.params.id);
  if (!r.changes) throw new HttpError(404, 'Booking nahi mili');
  return { updated: true, status: st };
});

// --- contact form (public)
route('POST', '/api/contact', ctx => {
  limit(ctx.ip, 'contact', 5);
  const b = ctx.body, name = str(b.name, 100), email = str(b.email, 200).toLowerCase(), message = str(b.message, 3000);
  if (!name) throw new HttpError(400, 'Naam daalo');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Sahi email daalo');
  if (!message) throw new HttpError(400, 'Message likho');
  const r = db.prepare('INSERT INTO contacts (name,email,phone,subject,message) VALUES (?,?,?,?,?)')
    .run(name, email, str(b.phone, 20), str(b.subject, 100), message);
  return { status: 201, data: { id: Number(r.lastInsertRowid), message: 'Message mil gaya, 24 ghante me reply karenge!' } };
});
route('GET', '/api/admin/contacts', ctx => {
  needAdmin(ctx);
  return db.prepare('SELECT * FROM contacts ORDER BY id DESC LIMIT 500').all();
});
route('POST', '/api/newsletter', ctx => {
  limit(ctx.ip, 'newsletter', 5);
  const email = str(ctx.body.email, 200).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Sahi email daalo');
  db.prepare('INSERT OR IGNORE INTO subscribers (email) VALUES (?)').run(email);
  return { status: 201, data: { subscribed: true, message: 'Subscribe ho gaye, shukriya!' } };
});
route('GET', '/api/admin/newsletter', ctx => {
  needAdmin(ctx);
  return db.prepare('SELECT * FROM subscribers ORDER BY id DESC LIMIT 1000').all();
});
route('DELETE', '/api/admin/contacts/:id', ctx => {
  needAdmin(ctx);
  const r = db.prepare('DELETE FROM contacts WHERE id=?').run(+ctx.params.id);
  if (!r.changes) throw new HttpError(404, 'Message nahi mila');
  return { deleted: true };
});
route('GET', '/api/admin/stats', ctx => {
  needAdmin(ctx);
  const c = t => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
  return { users: c('users'), places: c('places'), bookings: c('bookings'), reviews: c('reviews'), contacts: c('contacts'), subscribers: c('subscribers'),
    pending_bookings: db.prepare("SELECT COUNT(*) n FROM bookings WHERE status='pending'").get().n };
});


// ---------- seed (sirf pehli baar, jab places table khali ho) ----------
function seedPlaces() {
  if (db.prepare('SELECT COUNT(*) n FROM places').get().n) return;
  const U = id => `https://images.unsplash.com/${id}?w=800`;
  const rows = [
    ['Goa Beach Escape', 'Goa', 'budget', 14999, 17999, 4, U('photo-1512343879784-a960bf40e7f2'), 'Best Seller', ['🏨 Hotel', '🍳 Breakfast', '🚗 Transfers'],
      'Sunny beaches, shacks and sunsets. 3 raat ka hotel stay, roz ka breakfast aur airport/station transfers.'],
    ['Kashmir Paradise', 'Kashmir', 'popular', 24999, null, 6, U('photo-1506744038136-46273834b3fb'), 'Most Loved', ['🏨 Hotel', '🍽️ All Meals', '🚗 Transfers', '🛶 Shikara Ride'],
      'Dal Lake, Gulmarg aur Pahalgam. 5 raat ka stay, saare meals aur shikara ride ke saath.'],
    ['Manali Adventure', 'Manali', 'popular', 18499, null, 5, U('photo-1464822759023-fed622ff2c3b'), '', ['🏨 Hotel', '🍳 Breakfast', '🏔️ Adventure Sports'],
      'Solang Valley, Rohtang aur river rafting. Adventure pasand karne walon ke liye 4 raat ka package.'],
    ['Kerala Backwaters', 'Kerala', 'luxury', 21999, null, 5, U('photo-1593693411515-c20261bcad6e'), 'Premium', ['🛥️ Houseboat', '🍽️ All Meals', '💆 Spa'],
      'Alleppey houseboat, Munnar ke chai bagan aur spa. Aaram se ghumne wala 4 raat ka trip.'],
    ['Jaipur Heritage Tour', 'Jaipur', 'budget', 16999, null, 3, U('photo-1477587458883-47145ed94245'), '', ['🏨 Hotel', '🍳 Breakfast', '🏰 Fort Entry'],
      'Amber Fort, City Palace aur Hawa Mahal. 2 raat ka stay aur sabhi fort entry tickets.'],
    ['Matheran Hill Retreat', 'Matheran', 'budget', 9999, null, 2, U('photo-1500530855697-b586d89ba3ee'), '', ['🏨 Resort', '🍳 Breakfast', '🚂 Toy Train'],
      'Gaadi-free hill station, toy train aur viewpoints. Weekend ke liye 1 raat ka resort stay.'],
  ];
  const ins = db.prepare('INSERT INTO places (title,location,category,price,old_price,duration_days,image_url,badge,includes,description) VALUES (?,?,?,?,?,?,?,?,?,?)');
  for (const [t, l, c, p, op, d, i, bd, inc, desc] of rows) ins.run(t, l, c, p, op, d, i, bd, JSON.stringify(inc), desc);
  console.log('6 starter packages add ho gaye');
}

// ---------- static website ----------
const WEB_ROOT = nodePath.resolve(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp' };
function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';
  const file = nodePath.resolve(WEB_ROOT, '.' + rel);
  if (!file.startsWith(WEB_ROOT + nodePath.sep) || file.startsWith(__dirname)) return false;   // api/ folder serve nahi hoga
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  res.writeHead(200, { 'Content-Type': MIME[nodePath.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
  return true;
}

// ---------- server ----------
function cors(req, res) {
  const o = req.headers.origin;
  if (ORIGINS.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
  else if (o && ORIGINS.includes(o)) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 1e6) { reject(new HttpError(413, 'Body bahut badi hai')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString())); } catch { reject(new HttpError(400, 'JSON galat hai')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  cors(req, res);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  try {
    const url = new URL(req.url, 'http://x'), path = url.pathname.replace(/\/+$/, '') || '/';
    if (!path.startsWith('/api') && serveStatic(req, res, path)) return;
    let matched = null, pathExists = false;
    for (const r of routes) {
      const m = r.re.exec(path);
      if (m) { pathExists = true; if (r.method === req.method) { matched = { r, params: { ...m.groups } }; break; } }
    }
    if (!matched) throw new HttpError(pathExists ? 405 : 404, pathExists ? 'Method allowed nahi' : 'Route nahi mila');
    const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const claims = readToken(tok);
    const user = claims ? db.prepare('SELECT * FROM users WHERE id=?').get(claims.id) : undefined;
    const ctx = {
      params: matched.params, query: Object.fromEntries(url.searchParams), user,
      ip: ((TRUST_PROXY && req.headers['x-forwarded-for']) || req.socket.remoteAddress || '').split(',')[0].trim(),
      body: ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : {},
    };
    const out = matched.r.handler(ctx);
    if (out && out.status && out.data !== undefined) send(out.status, out.data); else send(200, out);
  } catch (e) {
    if (e instanceof HttpError) send(e.status, { error: e.message });
    else { console.error(e); send(500, { error: 'Server error' }); }
  }
});
if (require.main === module) {
  seedPlaces();
  server.listen(PORT, () => console.log(`Vibe Tourism chal raha hai (website + API): http://localhost:${PORT}`));
}
module.exports = server;
