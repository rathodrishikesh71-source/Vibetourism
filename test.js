process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.ADMIN_EMAIL = 'admin@vibe.com';
process.env.CORS_ORIGIN = '*';
const assert = require('node:assert');
const server = require('./server');
server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const call = async (method, path, body, token) => {
    const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body) });
    return { s: r.status, d: await r.json() };
  };
  const future = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  let n = 0; const ok = (name, cond) => { assert(cond, name); console.log('✔', name); n++; };
  try {
    let r = await call('POST', '/api/auth/signup', { name: 'Admin', email: 'admin@vibe.com', password: 'secret123' });
    ok('admin signup', r.s === 201 && r.d.user.role === 'admin'); const admin = r.d.token;
    r = await call('POST', '/api/auth/signup', { name: 'Ravi', email: 'ravi@x.com', password: 'secret123' });
    ok('user signup', r.s === 201 && r.d.user.role === 'user'); const user = r.d.token;
    r = await call('POST', '/api/auth/signup', { name: 'Ravi', email: 'ravi@x.com', password: 'secret123' });
    ok('duplicate email blocked', r.s === 409);
    r = await call('POST', '/api/auth/login', { email: 'ravi@x.com', password: 'wrong' });
    ok('bad password rejected', r.s === 401);
    r = await call('POST', '/api/auth/login', { email: 'ravi@x.com', password: 'secret123' });
    ok('login works', r.s === 200 && !!r.d.token);
    r = await call('GET', '/api/me', null, user); ok('/me', r.d.email === 'ravi@x.com');
    r = await call('GET', '/api/me'); ok('/me without token = 401', r.s === 401);

    r = await call('POST', '/api/places', { title: 'Goa Beach' }, user); ok('user cannot add place', r.s === 403);
    r = await call('POST', '/api/places', { title: 'Goa Beach Trip', location: 'Goa', category: 'beach', price: 12000, duration_days: 4, image_url: 'http://i/1.jpg', gallery: ['a', 'b'] }, admin);
    ok('admin adds place', r.s === 201 && r.d.gallery.length === 2); const pid = r.d.id;
    await call('POST', '/api/places', { title: 'Manali Snow', location: 'Manali', category: 'mountain', price: 9000 }, admin);
    r = await call('GET', '/api/places'); ok('list places', r.d.length === 2);
    r = await call('GET', '/api/places?category=beach'); ok('filter category', r.d.length === 1);
    r = await call('GET', '/api/places?q=manali'); ok('search', r.d.length === 1 && r.d[0].title === 'Manali Snow');
    r = await call('GET', '/api/places?sort=price_asc'); ok('sort price', r.d[0].price === 9000);
    r = await call('PUT', `/api/places/${pid}`, { price: 11000 }, admin); ok('update place', r.d.price === 11000 && r.d.title === 'Goa Beach Trip');

    r = await call('POST', `/api/places/${pid}/reviews`, { rating: 5, comment: 'Mast!' }, user); ok('add review', r.s === 201);
    r = await call('POST', `/api/places/${pid}/reviews`, { rating: 4, comment: 'Updated' }, user);
    r = await call('GET', `/api/places/${pid}/reviews`); ok('one review per user (upsert)', r.d.length === 1 && r.d[0].rating === 4);
    r = await call('POST', `/api/places/${pid}/reviews`, { rating: 9 }, user); ok('bad rating rejected', r.s === 400);
    r = await call('POST', `/api/places/${pid}/like`, null, user); ok('like', r.d.liked === true);
    r = await call('POST', `/api/places/${pid}/save`, null, user); ok('save', r.d.saved === true);
    r = await call('GET', `/api/places/${pid}`, null, user);
    ok('place detail has rating/likes/flags', r.d.avg_rating === 4 && r.d.likes === 1 && r.d.liked && r.d.saved && r.d.review_count === 1);
    r = await call('GET', '/api/saved', null, user); ok('saved list', r.d.length === 1);
    r = await call('POST', `/api/places/${pid}/like`, null, user); ok('unlike toggles', r.d.liked === false);

    r = await call('POST', '/api/bookings', { name: 'Guest', phone: '9876543210', place_id: pid, guests: 3, travel_date: future });
    ok('anonymous enquiry', r.s === 201);
    r = await call('POST', '/api/bookings', { place_id: pid, phone: '9876543210' }, user); ok('logged-in booking uses account name', r.s === 201);
    r = await call('POST', '/api/bookings', { name: 'x', phone: 'abc' }); ok('bad phone rejected', r.s === 400);
    r = await call('GET', '/api/bookings/mine', null, user); ok('my bookings', r.d.length === 1 && r.d[0].place_title === 'Goa Beach Trip');
    r = await call('GET', '/api/admin/bookings', null, user); ok('user blocked from admin bookings', r.s === 403);
    r = await call('GET', '/api/admin/bookings', null, admin); ok('admin sees all bookings', r.d.length === 2);
    r = await call('PATCH', `/api/admin/bookings/${r.d[0].id}`, { status: 'confirmed' }, admin); ok('confirm booking', r.d.status === 'confirmed');
    r = await call('GET', '/api/admin/stats', null, admin); ok('stats', r.d.users === 2 && r.d.places >= 2);

    // ---- naye tests
    r = await call('POST', '/api/bookings', { name: 'Old', phone: '9876543210', travel_date: '2020-01-01' }); ok('past travel date rejected', r.s === 400);
    r = await call('POST', '/api/bookings', { name: 'Bad', phone: '9876543210', email: 'not-an-email' }); ok('bad booking email rejected', r.s === 400);
    r = await call('POST', '/api/bookings', { name: 'Many', phone: '9876543210', guests: 500 }); ok('too many guests rejected', r.s === 400);
    r = await call('POST', '/api/places', { title: 'Hidden', price: 1, active: false }, admin); const hid = r.d.id;
    r = await call('POST', '/api/bookings', { name: 'H', phone: '9876543210', place_id: hid }); ok('inactive package cannot be booked', r.s === 404);
    r = await call('POST', '/api/places', { title: 'Rich', price: 5000, old_price: 6000, badge: 'Hot', includes: ['🏨 Hotel', '🍳 Breakfast'] }, admin);
    ok('place saves old_price/badge/includes', r.s === 201 && r.d.old_price === 6000 && r.d.badge === 'Hot' && r.d.includes.length === 2);
    r = await call('POST', '/api/newsletter', { email: 'fan@x.com' }); ok('newsletter subscribe', r.s === 201);
    r = await call('POST', '/api/newsletter', { email: 'fan@x.com' }); ok('newsletter duplicate is fine', r.s === 201);
    r = await call('POST', '/api/newsletter', { email: 'nope' }); ok('newsletter bad email rejected', r.s === 400);
    r = await call('GET', '/api/admin/newsletter', null, user); ok('user blocked from subscribers', r.s === 403);
    r = await call('GET', '/api/admin/newsletter', null, admin); ok('admin sees subscribers (no duplicates)', r.d.length === 1);
    r = await call('POST', '/api/contact', { name: 'C', email: 'c@x.com', message: 'hi' }); const cid = r.d.id;
    r = await call('DELETE', `/api/admin/contacts/${cid}`, null, admin); ok('admin deletes contact', r.d.deleted);

    r = await call('POST', '/api/me', {}); ok('wrong method = 405', r.s === 405);
    r = await call('GET', '/api/nope'); ok('unknown route = 404', r.s === 404);
    const tampered = user.slice(0, -2) + 'xx'; r = await call('GET', '/api/me', null, tampered); ok('tampered token rejected', r.s === 401);
    r = await call('DELETE', `/api/places/${pid}`, null, admin); ok('delete place', r.d.deleted);
    console.log(`\nSab ${n} tests pass ✅`);
  } catch (e) { console.error('FAIL:', e.message); process.exitCode = 1; }
  server.close();
});
