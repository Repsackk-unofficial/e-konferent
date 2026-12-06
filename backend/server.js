import { registerFacilityManagement } from './facility-management.js';
import { calendarIntegration } from './calendar-sync.js';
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
const defaultJson = express.json({limit:'100kb'});
const imageJson = express.json({limit:'2200kb'});
app.use((req,res,next) => (/^\/api\/(?:facilities\/\d+\/logo|rooms\/\d+\/photos)$/.test(req.path) && ['POST','PUT'].includes(req.method) ? imageJson : defaultJson)(req,res,next));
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
const calendarIntegrationService = calendarIntegration({ app, db, route, secret, expire });
calendarIntegrationService.callback();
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
// Record successful authenticated business mutations; never store request bodies or secrets.
app.use('/api', (req,res,next) => {
    if (['POST','PATCH','PUT','DELETE'].includes(req.method) && /^\/(facilities|users|rooms|reservations|equipment|equipment-bookings|services|orders|maintenance)(\/|$)/.test(req.path)) {
        const actor=req.u, target=req.path.slice(0,200), action=req.method;
        res.on('finish', () => {
            if(res.statusCode>=200 && res.statusCode<300) {
                // Managers/employees are recorded under their own facility; admin actions are global.
                db.query('INSERT INTO audit_events(actor_id,actor_name,actor_role,facility_id,action,target) VALUES($1,$2,$3,$4,$5,$6)',[actor.id,actor.name,actor.role,actor.facility_id,action,target]).catch(e=>console.error('Audit write:',e.code||e.message));
            }
        });
    }
    next();
});
calendarIntegrationService.routes();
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
// Facility and user management.
const managementId = value => {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id <= 0) throw err('Invalid ID');
    return id;
};
const requiredText = (value, label) => {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 250)
        throw err(label + ' is required (max. 250 characters)');
    return value.trim();
};
async function managementTransaction(action) {
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const result = await action(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23503')
            throw err('Cannot delete: this record has related data or booking history.', 409);
        throw error;
    } finally {
        client.release();
    }
}
route('patch', '/facilities/:id', async r => {
    const id = managementId(r.params.id);
    requireScope(r.u, id);
    const name = requiredText(r.body.name, 'Facility name');
    const address = String(r.body.address ?? '').trim();
    if (address.length > 500) throw err('Address is too long');
    const [facility] = await q('UPDATE facilities SET name=$2,address=$3 WHERE id=$1 RETURNING *', [id, name, address]);
    if (!facility) throw err('Facility not found', 404);
    return facility;
});
route('delete', '/facilities/:id', async r => {
    if (r.u.role !== 'admin') throw err('Permission denied', 403);
    const id = managementId(r.params.id);
    return managementTransaction(async client => {
        const { rows } = await client.query('SELECT id FROM facilities WHERE id=$1 FOR UPDATE', [id]);
        if (!rows.length) throw err('Facility not found', 404);
        // Never delete accounts or booking history implicitly.
        const { rows: [dependencies] } = await client.query(`SELECT
            EXISTS(SELECT 1 FROM users WHERE facility_id=$1) AS accounts,
            EXISTS(SELECT 1 FROM reservations r JOIN rooms s ON s.id=r.room_id WHERE s.facility_id=$1) AS bookings,
            EXISTS(SELECT 1 FROM equipment_bookings b JOIN equipment e ON e.id=b.equipment_id JOIN rooms s ON s.id=e.room_id WHERE s.facility_id=$1) AS equipment_bookings,
            EXISTS(SELECT 1 FROM service_orders o JOIN services s ON s.id=o.service_id WHERE s.facility_id=$1) AS orders`, [id]);
        if (dependencies.accounts) throw err('Remove or reassign facility users first.', 409);
        if (dependencies.bookings || dependencies.equipment_bookings || dependencies.orders)
            throw err('Cannot delete a facility with booking or order history.', 409);
        await client.query('DELETE FROM equipment WHERE room_id IN (SELECT id FROM rooms WHERE facility_id=$1)', [id]);
        await client.query('DELETE FROM services WHERE facility_id=$1', [id]);
        await client.query('DELETE FROM rooms WHERE facility_id=$1', [id]);
        await client.query('DELETE FROM facilities WHERE id=$1', [id]);
        return { ok: true };
    });
});
function authorizeUserManagement(actor, target) {
    if (!target) throw err('User not found', 404);
    if (target.role === 'admin' || target.id === actor.id)
        throw err('Administrator and own accounts are protected.', 403);
    if (actor.role === 'admin') return;
    if (actor.role !== 'manager' || target.role !== 'employee' || target.facility_id !== actor.facility_id)
        throw err('Permission denied', 403);
}
route('patch', '/users/:id', async r => {
    if (!manage(r.u)) throw err('Permission denied', 403);
    const id = managementId(r.params.id);
    const name = requiredText(r.body.name, 'Name');
    const email = requiredText(r.body.email, 'Email').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err('Invalid email');
    const password = r.body.password;
    if (password !== undefined && typeof password !== 'string') throw err('Invalid password');
    if (password && (password.length < 12 || Buffer.byteLength(password) > 72))
        throw err('Password must have at least 12 characters and at most 72 bytes');
    const hash = password ? await bcrypt.hash(password, 12) : null;
    return managementTransaction(async client => {
        const { rows: [target] } = await client.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [id]);
        authorizeUserManagement(r.u, target);
        const role = r.body.role ?? target.role;
        if (r.u.role === 'manager') {
            if (!['employee', 'manager'].includes(role))
                throw err('Permission denied', 403);
            if (r.body.facility_id !== undefined && Number(r.body.facility_id) !== target.facility_id)
                throw err('Cannot transfer users to another facility', 403);
        }
        if (!['manager', 'employee', 'outsider'].includes(role)) throw err('Invalid role');
        const facilityId = role === 'outsider' ? null : managementId(r.u.role === 'admin' ? (r.body.facility_id ?? target.facility_id) : target.facility_id);
        if (facilityId !== null) {
            const { rowCount } = await client.query('SELECT id FROM facilities WHERE id=$1 FOR KEY SHARE', [facilityId]);
            if (!rowCount) throw err('Facility not found', 404);
        }
        const { rows: [updated] } = await client.query('UPDATE users SET name=$2,email=$3,role=$4,facility_id=$5,password_hash=COALESCE($6,password_hash) WHERE id=$1 RETURNING id,name,email,role,facility_id', [id,name,email,role,facilityId,hash]);
        return updated;
    });
});
route('delete', '/users/:id', async r => {
    if (!manage(r.u)) throw err('Permission denied', 403);
    const id = managementId(r.params.id);
    return managementTransaction(async client => {
        const { rows: [target] } = await client.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [id]);
        authorizeUserManagement(r.u, target);
        const { rows: [history] } = await client.query('SELECT EXISTS(SELECT 1 FROM reservations WHERE user_id=$1) OR EXISTS(SELECT 1 FROM equipment_bookings WHERE user_id=$1) AS present', [id]);
        if (history.present) throw err('Cannot delete a user with booking history.', 409);
        await client.query('DELETE FROM users WHERE id=$1', [id]);
        return { ok: true };
    });
});
route('get', '/rooms', async (r) => {

    await expire();
    return q(`SELECT rooms.*,facilities.name facility,
        (SELECT id FROM room_photos p WHERE p.room_id=rooms.id ORDER BY p.id LIMIT 1) cover_photo_id,
        COALESCE((SELECT json_agg(a ORDER BY a.name) FROM (SELECT e.name, count(*)::int quantity FROM equipment e WHERE e.room_id=rooms.id AND e.status='available' GROUP BY e.name) a), '[]'::json) equipment_summary,
        CASE WHEN NOT enabled THEN 'disabled' WHEN EXISTS(SELECT 1 FROM reservations x WHERE x.room_id=rooms.id AND x.start_at<=now() AND x.end_at>now() AND x.status='checked_in') THEN 'occupied' WHEN EXISTS(SELECT 1 FROM reservations x WHERE x.room_id=rooms.id AND x.start_at<=now() AND x.end_at>now() AND x.status='booked') THEN 'waiting' ELSE 'free' END status FROM rooms JOIN facilities ON facilities.id=rooms.facility_id WHERE $1 OR facility_id=$2 OR (public AND enabled) ORDER BY rooms.name`, [r.u.role === 'admin', r.u.facility_id]);
});
// Save room equipment in the same transaction as the room itself.
async function addRoomEquipment(client, roomId, items) {
    if (items === undefined) return;
    if (!Array.isArray(items) || items.length > 200)
        throw err('Invalid equipment list (maximum 200 groups)');
    let total = 0;
    for (const item of items) {
        if (!item || typeof item !== 'object') throw err('Invalid equipment item');
        const name = requiredText(item.name, 'Equipment name');
        const quantity = Number(item.quantity);
        const status = item.status || 'available';
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500 || (total += quantity) > 1000)
            throw err('Equipment quantity limit exceeded');
        if (!['available', 'broken', 'service', 'retired'].includes(status))
            throw err('Invalid equipment condition');
        if (typeof item.mobile !== 'boolean') throw err('Invalid portable setting');
        const prefix = String(item.prefix || '').trim();
        if (prefix.length > 80) throw err('Inventory prefix is too long');
        // Every device receives its own inventory number. Random UUIDs avoid collisions.
        await client.query(`INSERT INTO equipment(room_id,name,inventory_no,mobile,status)
            SELECT $1,$2, $3 || '-' || gen_random_uuid()::text,$4,$5
            FROM generate_series(1,$6::int)`,
            [roomId, name, prefix || `ROOM-${roomId}`, item.mobile, status, quantity]);
    }
}
function rentalRate(value, isPublic) {
    if (value === undefined || value === null || value === '') {
        if (isPublic) throw err('Enter an hourly rental rate');
        return null;
    }
    const text = String(value);
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(text)) throw err('Invalid hourly rental rate');
    return text;
}
route('post', '/rooms', async r => {
    const b = r.body;
    requireScope(r.u, b.facility_id);
    return managementTransaction(async client => {
        const { rows } = await client.query('INSERT INTO rooms(facility_id,name,capacity,description,public,area_m2,ceiling_m,floor_label,room_type,amenities,hourly_rate) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *', [b.facility_id, b.name, b.capacity, b.description || '', !!b.public, b.area_m2 || null, b.ceiling_m || null, b.floor_label || '', b.room_type || 'Meeting room', b.amenities || '', rentalRate(b.hourly_rate, !!b.public)]);
        await addRoomEquipment(client, rows[0].id, b.equipment);
        return rows;
    });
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
    return managementTransaction(async client => {
        const { rows } = await client.query('UPDATE rooms SET enabled=$2,name=$3,capacity=$4,description=$5,public=$6,area_m2=$7,ceiling_m=$8,floor_label=$9,room_type=$10,amenities=$11,hourly_rate=$12 WHERE id=$1 RETURNING *', [x.id, b.enabled ?? x.enabled, b.name ?? x.name, b.capacity ?? x.capacity, b.description ?? x.description, b.public ?? x.public, b.area_m2 === '' ? null : b.area_m2 ?? x.area_m2, b.ceiling_m === '' ? null : b.ceiling_m ?? x.ceiling_m, b.floor_label ?? x.floor_label, b.room_type ?? x.room_type, b.amenities ?? x.amenities, rentalRate(b.hourly_rate ?? x.hourly_rate, b.public ?? x.public)]);
        await addRoomEquipment(client, x.id, b.equipment);
        return rows;
    });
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
        void calendarIntegrationService.sync();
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
    return q('SELECT x.*,rooms.name room,rooms.facility_id,users.name booker,COALESCE((SELECT sum(o.quantity*o.unit_price) FROM service_orders o WHERE o.reservation_id=x.id AND o.status::text NOT IN (\'cancelled\',\'rejected\')),0) services_cost FROM reservations x JOIN rooms ON rooms.id=x.room_id JOIN users ON users.id=x.user_id WHERE x.user_id=$1 OR $2 OR ($3 AND rooms.facility_id=$4) ORDER BY start_at DESC', [r.u.id, r.u.role === 'admin', r.u.role === 'manager', r.u.facility_id]);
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
    void calendarIntegrationService.sync();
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
registerFacilityManagement({app,db,route,err,requireScope,scope,manage,room,managementTransaction});
app.use((e, r, s, n) => {

    console.error('BACKEND ERROR:', { code: e.code, message: e.message, detail: e.detail, table: e.table, column: e.column });
    s.status(e.status || (['23P01', '23505'].includes(e.code) ? 409 : e.code?.startsWith('22') || e.code?.startsWith('23') ? 400 : 500)).json({

        error: e.status ? e.message : e.code === '23P01' ? 'This time slot is already booked' : e.code === '23505' ? 'This record already exists' : e.code?.startsWith('22') || e.code?.startsWith('23') ? 'Invalid data' : 'Server error'
    });
});
setInterval(() => expire().catch(e => console.error(e.code || 'cleanup')), 30000).unref();
setInterval(() => { void calendarIntegrationService.sync(); }, 60000).unref();
app.listen(process.env.PORT || 3000, () => console.log('E-Konferent is running'));
