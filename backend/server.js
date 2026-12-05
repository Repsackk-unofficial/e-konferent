import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import express from 'express';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
const app = express(),
    db = new pg.Pool({

        connectionString: process.env.DATABASE_URL,
        ssl: {

            rejectUnauthorized: process.env.DB_SSL_VERIFY !== 'false'
        }
    }),
    secret = process.env.JWT_SECRET;
if (!secret || secret.length < 24)
    throw Error('JWT_SECRET min. 24 znaki');
app.disable("x-powered-by");
// Basic per-process protection against repeated login and registration attempts.
// For multiple instances, replace with a shared rate limiter.
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
const attempts = new Map();
const windowMs = 15 * 60 * 1000;
app.use(['/api/login', '/api/register'], (req, res, next) => {
    if (req.method !== 'POST') return next();
    const now = Date.now();
    const key = req.ip;
    let entry = attempts.get(key);
    if (!entry || entry.until <= now) {
        entry = { count: 0, until: now + windowMs };
        attempts.set(key, entry);
    }
    if (++entry.count > 30) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
    next();
});
setInterval(() => {
    for (const [key, entry] of attempts) if (entry.until <= Date.now()) attempts.delete(key);
}, windowMs).unref();
app.use(helmet());
app.use(express.json({

    limit: '100kb'
}));
app.use(cookieParser());
app.use(express.static(fileURLToPath(new URL('../frontend/', import.meta.url))));
app.use('/api', (req, res, next) => {

    if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin) {


        try {


            if (new URL(req.headers.origin).host !== req.headers.host)
                return res.sendStatus(403);

        }
        catch {


            return res.sendStatus(403);

        }

    }
    next();
});
const q = async (s, p = []) => (await db.query(s, p)).rows;
const err = (m, c = 400) => Object.assign(new Error(m), {

    status: c
});
const route = (method, path, fn) => app[method]('/api' + path, async (req, res, next) => {

    try {


        res.json(await fn(req, res));

    }
    catch (e) {


        next(e);

    }
});
const manage = u => ['admin', 'manager'].includes(u.role);
const scope = (u, f) => u.role === 'admin' || (u.role === 'manager' && u.facility_id === Number(f));
const requireScope = (u, f) => {

    if (!scope(u, f))
        throw err('Permission denied', 403);
};
const access = (u, r) => u.role === 'admin' || u.facility_id === r.facility_id || r.public;
const clean = u => ({

    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    facility_id: u.facility_id
});
const expire = () => q('SELECT expire_reservations()');
route('post', '/login', async (req, res) => {

    const [u] = await q('SELECT * FROM users WHERE email=$1', [String(req.body.email).toLowerCase()]);
    if (!u || !await bcrypt.compare(String(req.body.password), u.password_hash))
        throw err('Invalid login credentials', 401);
    res.cookie('session', jwt.sign({

        id: u.id
    }, secret, {

        expiresIn: '8h'
    }), {

        httpOnly: true,
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 28800000
    });
    return clean(u);
});
route('post', '/register', async (req) => {

    let { name, email, password } = req.body;
    if (!name || !email || typeof password !== 'string' || password.length < 12)
        throw err('Enter your details and a password of at least 12 characters');
    return (await q("INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'outsider') RETURNING id", [name, email.toLowerCase(), await bcrypt.hash(password, 12)]))[0];
});
app.get('/api/health', async (req, res) => {

    try {


        await db.query('SELECT 1');

        res.json({

            ok: true
        });

    }
    catch {


        res.status(503).json({

            ok: false
        });

    }
});
app.use('/api', async (req, res, next) => {

    try {


        const token = jwt.verify(req.cookies.session, secret);

        const [u] = await q('SELECT * FROM users WHERE id=$1', [token.id]);

        if (!u)
            throw Error();

        req.u = u;

        next();

    }
    catch {


        res.status(401).json({

            error: 'Sign in'
        });

    }
});
route('get', '/me', r => clean(r.u));
route('post', '/logout', (r, s) => {

    s.clearCookie('session');
    return {

        ok: true
    };
});
route('get', '/facilities', r => q('SELECT * FROM facilities WHERE $1 OR id=$2 OR EXISTS(SELECT 1 FROM rooms WHERE facility_id=facilities.id AND public AND enabled) ORDER BY name', [r.u.role === 'admin', r.u.facility_id]));
route('post', '/facilities', r => {

    if (r.u.role !== 'admin')
        throw err('Permission denied', 403);
    return q('INSERT INTO facilities(name,address) VALUES($1,$2) RETURNING *', [r.body.name, r.body.address || '']);
});
route('get', '/users', r => {

    if (!manage(r.u))
        throw err('Permission denied', 403);
    return q('SELECT id,name,email,role,facility_id FROM users WHERE $1 OR facility_id=$2', [r.u.role === 'admin', r.u.facility_id]);
});
route('post', '/users', async (r) => {

    let b = r.body;
    requireScope(r.u, b.facility_id);
    if (!['manager', 'employee'].includes(b.role) || r.u.role !== 'admin' && b.role !== 'employee' || String(b.password).length < 12 || !b.password)
        throw err('Invalid role or password');
    return q('INSERT INTO users(name,email,password_hash,role,facility_id) VALUES($1,$2,$3,$4,$5) RETURNING id', [b.name, b.email.toLowerCase(), await bcrypt.hash(b.password, 12), b.role, b.facility_id]);
});
route('get', '/rooms', async (r) => {

    await expire();
    return q(`SELECT rooms.*,facilities.name facility,
        COALESCE((SELECT json_agg(a ORDER BY a.name) FROM (SELECT e.name, count(*)::int quantity FROM equipment e WHERE e.room_id=rooms.id AND e.status='available' GROUP BY e.name) a), '[]'::json) equipment_summary,
        CASE WHEN NOT enabled THEN 'disabled' WHEN EXISTS(SELECT 1 FROM reservations x WHERE x.room_id=rooms.id AND x.start_at<=now() AND x.end_at>now() AND x.status='checked_in') THEN 'occupied' WHEN EXISTS(SELECT 1 FROM reservations x WHERE x.room_id=rooms.id AND x.start_at<=now() AND x.end_at>now() AND x.status='booked') THEN 'waiting' ELSE 'free' END status FROM rooms JOIN facilities ON facilities.id=rooms.facility_id WHERE $1 OR facility_id=$2 OR (public AND enabled) ORDER BY rooms.name`, [r.u.role === 'admin', r.u.facility_id]);
});
route('post', '/rooms', r => {

    let b = r.body;
    requireScope(r.u, b.facility_id);
    return q('INSERT INTO rooms(facility_id,name,capacity,description,public,area_m2,ceiling_m,floor_label,room_type,amenities) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *', [b.facility_id, b.name, b.capacity, b.description || '', !!b.public, b.area_m2 || null, b.ceiling_m || null, b.floor_label || '', b.room_type || 'Meeting room', b.amenities || '']);
});
const room = async (r, id) => {

    let [x] = await q('SELECT * FROM rooms WHERE id=$1', [id]);
    if (!x || !access(r.u, x))
        throw err('Room unavailable', 404);
    return x;
};
route('patch', '/rooms/:id', async (r) => {

    let x = await room(r, r.params.id);
    requireScope(r.u, x.facility_id);
    let b = r.body;
    return q('UPDATE rooms SET enabled=$2,name=$3,capacity=$4,description=$5,public=$6,area_m2=$7,ceiling_m=$8,floor_label=$9,room_type=$10,amenities=$11 WHERE id=$1 RETURNING *', [x.id, b.enabled ?? x.enabled, b.name ?? x.name, b.capacity ?? x.capacity, b.description ?? x.description, b.public ?? x.public, b.area_m2 === '' ? null : b.area_m2 ?? x.area_m2, b.ceiling_m === '' ? null : b.ceiling_m ?? x.ceiling_m, b.floor_label ?? x.floor_label, b.room_type ?? x.room_type, b.amenities ?? x.amenities]);
});
route('get', '/rooms/:id/schedule', async (r) => {

    let x = await room(r, r.params.id);
    await expire();
    return q(`SELECT id,start_at,end_at,status,CASE WHEN user_id=$2 OR $3 THEN title ELSE 'Rezerwacja' END title FROM reservations WHERE room_id=$1 AND status IN ('booked','checked_in') AND end_at>now() ORDER BY start_at`, [x.id, r.u.id, scope(r.u, x.facility_id)]);
});
route('get', '/calendar', async (r) => {

    await expire();
    let start = new Date(r.query.start),
        end = new Date(r.query.end);
    if (!Number.isFinite(+start) || !Number.isFinite(+end) || end <= start || end - start > 32 * 86400000)
        throw err('Invalid date range');
    return q(`SELECT x.id,x.room_id,x.start_at,x.end_at,x.status,rooms.name room,CASE WHEN x.user_id=$1 OR $2 OR ($3 AND rooms.facility_id=$4) THEN x.title ELSE 'Rezerwacja' END title FROM reservations x JOIN rooms ON rooms.id=x.room_id WHERE ($2 OR rooms.facility_id=$4 OR (rooms.public AND rooms.enabled)) AND x.start_at<$6 AND x.end_at>$5 AND x.status IN ('booked','checked_in','completed') ORDER BY x.start_at`, [r.u.id, r.u.role === 'admin', r.u.role === 'manager', r.u.facility_id, start, end]);
});
const dates = b => {

    let s = new Date(b.start_at),
        e = new Date(b.end_at);
    if (!Number.isFinite(+s)) throw err('Invalid start date');
    if (!Number.isFinite(+e)) throw err('Invalid end date');
    if (s < new Date()) throw err('Start date is in the past');
    if (e <= s) throw err('End must be after start');
    return [s, e];
};
route('post', '/reservations', async (r) => {
    const b = r.body;
    const x = await room(r, b.room_id);
    if (!x.enabled) throw err('Room disabled');
    const attendees = Number(b.attendees);
    if (!Number.isInteger(attendees) || attendees < 1 || attendees > x.capacity) {
        throw err('Attendee count must not exceed room capacity');
    }
    const title = String(b.title ?? '').trim();
    if (!title || title.length > 250) throw err('Enter a booking purpose (up to 250 characters)');
    const [start, end] = dates(b);
    const services = b.services ?? [];
    if (!Array.isArray(services) || services.length > 100) throw err('Invalid service list');
    const ids = new Set();
    for (const item of services) {
        if (!item || !Number.isSafeInteger(item.service_id) || item.service_id < 1 ||
            !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 100000 || ids.has(item.service_id)) {
            throw err('Invalid quantity or duplicate service');
        }
        ids.add(item.service_id);
    }
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT expire_reservations()');
        const { rows: [current] } = await client.query('SELECT * FROM rooms WHERE id=$1 FOR SHARE', [x.id]);
        if (!current || !access(r.u, current) || !current.enabled) throw err('Room unavailable');
        if (attendees > current.capacity) throw err('Room capacity exceeded');
        if (start < new Date()) throw err('Start date is in the past');
        const { rows: [reservation] } = await client.query(
            'INSERT INTO reservations(room_id,user_id,title,start_at,end_at,attendees) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
            [current.id, r.u.id, title, start, end, attendees]
        );
        const orders = [];
        for (const item of services) {
            const { rows: [service] } = await client.query(
                'SELECT id,price FROM services WHERE id=$1 AND facility_id=$2 FOR SHARE',
                [item.service_id, current.facility_id]
            );
            if (!service) throw err('Selected service is unavailable at this facility');
            const { rows: [order] } = await client.query(
                'INSERT INTO service_orders(reservation_id,service_id,quantity,unit_price) VALUES($1,$2,$3,$4) RETURNING *',
                [reservation.id, service.id, item.quantity, service.price]
            );
            orders.push(order);
        }
        await client.query('COMMIT');
        return [{ ...reservation, services: orders }];
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
});
route('get', '/reservations', async (r) => {

    await expire();
    return q('SELECT x.*,rooms.name room,rooms.facility_id,users.name booker FROM reservations x JOIN rooms ON rooms.id=x.room_id JOIN users ON users.id=x.user_id WHERE x.user_id=$1 OR $2 OR ($3 AND rooms.facility_id=$4) ORDER BY start_at DESC', [r.u.id, r.u.role === 'admin', r.u.role === 'manager', r.u.facility_id]);
});
const booking = async (r, id) => {

    let [x] = await q('SELECT x.*,rooms.facility_id FROM reservations x JOIN rooms ON rooms.id=x.room_id WHERE x.id=$1', [id]);
    if (!x || !(x.user_id === r.u.id || scope(r.u, x.facility_id)))
        throw err('Access denied', 403);
    return x;
};
route('post', '/reservations/:id/checkin', async (r) => {

    let x = await booking(r, r.params.id);
    let result = await q("UPDATE reservations SET status='checked_in' WHERE id=$1 AND status='booked' AND start_at<=now() AND end_at>now() AND start_at+interval '15 minutes'>now() RETURNING *", [x.id]);
    if (!result.length)
        throw err('Check-in is available during the first 15 minutes');
    return result;
});
route('post', '/reservations/:id/cancel', async (r) => {

    let x = await booking(r, r.params.id);
    await q("UPDATE reservations SET status='cancelled' WHERE id=$1 AND status IN ('booked','checked_in')", [x.id]);
    await expire();
    return {

        ok: true
    };
});
route('get', '/equipment-summary', r => q(`SELECT e.status, count(*)::int count FROM equipment e JOIN rooms x ON x.id=e.room_id WHERE ($1 OR x.facility_id=$2 OR (x.public AND x.enabled)) GROUP BY e.status`, [r.u.role === 'admin', r.u.facility_id]));
route('get', '/rooms/:id/equipment', async (r) => {

    let x = await room(r, r.params.id);
    return q(`SELECT e.*,CASE WHEN status='available' AND EXISTS(SELECT 1 FROM equipment_bookings b WHERE b.equipment_id=e.id AND b.status='booked' AND b.start_at<=now() AND b.end_at>now()) THEN 'in_use' ELSE status END current_status FROM equipment e WHERE room_id=$1`, [x.id]);
});
route('post', '/equipment', async (r) => {

    let b = r.body,
        x = await room(r, b.room_id);
    requireScope(r.u, x.facility_id);
    return q('INSERT INTO equipment(room_id,name,inventory_no,mobile) VALUES($1,$2,$3,$4) RETURNING *', [x.id, b.name, b.inventory_no, !!b.mobile]);
});
route('patch', '/equipment/:id', async (r) => {

    let [e] = await q('SELECT * FROM equipment WHERE id=$1', [r.params.id]);
    if (!e)
        throw err('No equipment', 404);
    let x = await room(r, e.room_id);
    requireScope(r.u, x.facility_id);
    return q('UPDATE equipment SET status=$2 WHERE id=$1 RETURNING *', [e.id, r.body.status]);
});
route('post', '/equipment/:id/book', async (r) => {

    let [e] = await q('SELECT * FROM equipment WHERE id=$1', [r.params.id]);
    if (!e || !e.mobile || e.status !== 'available')
        throw err('Equipment unavailable');
    let x = await room(r, e.room_id);
    if (!x.enabled)
        throw err('Room disabled');
    let [s, t] = dates(r.body);
    return q('INSERT INTO equipment_bookings(equipment_id,user_id,start_at,end_at) VALUES($1,$2,$3,$4) RETURNING *', [e.id, r.u.id, s, t]);
});
route('get', '/equipment-bookings', async (r) => {

    await expire();
    return q('SELECT b.*,e.name,e.inventory_no FROM equipment_bookings b JOIN equipment e ON e.id=b.equipment_id JOIN rooms x ON x.id=e.room_id WHERE b.user_id=$1 OR $2 OR ($3 AND x.facility_id=$4) ORDER BY start_at DESC', [r.u.id, r.u.role === 'admin', r.u.role === 'manager', r.u.facility_id]);
});
route('post', '/equipment-bookings/:id/cancel', async (r) => {

    let [b] = await q('SELECT b.*,x.facility_id FROM equipment_bookings b JOIN equipment e ON e.id=b.equipment_id JOIN rooms x ON x.id=e.room_id WHERE b.id=$1', [r.params.id]);
    if (!b || !(b.user_id === r.u.id || scope(r.u, b.facility_id)))
        throw err('Access denied', 403);
    return q("UPDATE equipment_bookings SET status='cancelled' WHERE id=$1 AND status='booked' RETURNING *", [b.id]);
});
route('get', '/rooms/:id/services', async (r) => {

    let x = await room(r, r.params.id);
    return q('SELECT * FROM services WHERE facility_id=$1', [x.facility_id]);
});
route('post', '/services', r => {

    let b = r.body;
    requireScope(r.u, b.facility_id);
    return q('INSERT INTO services(facility_id,name,price) VALUES($1,$2,$3) RETURNING *', [b.facility_id, b.name, b.price]);
});
route('post', '/reservations/:id/services', async (r) => {

    await expire();
    let x = await booking(r, r.params.id);
    if (!['booked', 'checked_in'].includes(x.status) || new Date(x.end_at) <= new Date())
        throw err('Booking inactive');
    let [s] = await q('SELECT * FROM services WHERE id=$1 AND facility_id=$2', [r.body.service_id, x.facility_id]);
    if (!s)
        throw err('Service not found');
    return q('INSERT INTO service_orders(reservation_id,service_id,quantity,unit_price) VALUES($1,$2,$3,$4) RETURNING *', [x.id, s.id, r.body.quantity, s.price]);
});
route('get', '/orders', async (r) => {

    await expire();
    return q('SELECT o.*,s.name,x.title FROM service_orders o JOIN services s ON s.id=o.service_id JOIN reservations x ON x.id=o.reservation_id WHERE x.user_id=$1 OR $2 OR ($3 AND s.facility_id=$4) ORDER BY o.id DESC', [r.u.id, r.u.role === 'admin', r.u.role === 'manager', r.u.facility_id]);
});
route('patch', '/orders/:id', async (r) => {

    let [o] = await q('SELECT s.facility_id FROM service_orders o JOIN services s ON s.id=o.service_id WHERE o.id=$1', [r.params.id]);
    if (!o)
        throw err('Order not found');
    requireScope(r.u, o.facility_id);
    return q('UPDATE service_orders SET status=$2 WHERE id=$1 RETURNING *', [r.params.id, r.body.status]);
});
app.use((e, r, s, n) => {

    console.error('BACKEND ERROR:', { code: e.code, message: e.message, detail: e.detail, table: e.table, column: e.column });
    s.status(e.status || (['23P01', '23505'].includes(e.code) ? 409 : e.code?.startsWith('22') || e.code?.startsWith('23') ? 400 : 500)).json({

        error: e.status ? e.message : e.code === '23P01' ? 'This time slot is already booked' : e.code === '23505' ? 'This record already exists' : e.code?.startsWith('22') || e.code?.startsWith('23') ? 'Invalid data' : 'Server error'
    });
});
setInterval(() => expire().catch(e => console.error(e.code || 'cleanup')), 30000).unref();
app.listen(process.env.PORT || 3000, () => console.log('E-Konferent is running'));
