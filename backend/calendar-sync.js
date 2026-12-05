import { randomBytes, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import jwt from 'jsonwebtoken';

const scope = 'https://www.googleapis.com/auth/calendar.events.owned';
const config = () => {
    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, GOOGLE_TOKEN_KEY } = process.env;
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI || !/^[a-f0-9]{64}$/i.test(GOOGLE_TOKEN_KEY || '')) return null;
    return { client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET, redirect_uri: GOOGLE_REDIRECT_URI, key: Buffer.from(GOOGLE_TOKEN_KEY, 'hex') };
};
function encrypt(value, key) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const bytes = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), bytes].map(x => x.toString('base64url')).join('.');
}
function decrypt(value, key) {
    const [iv, tag, bytes] = value.split('.').map(x => Buffer.from(x, 'base64url'));
    const cipher = createDecipheriv('aes-256-gcm', key, iv);
    cipher.setAuthTag(tag);
    return Buffer.concat([cipher.update(bytes), cipher.final()]).toString('utf8');
}
async function tokenRequest(params) {
    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(params), signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) throw Error(`Google authorization failed (${res.status})`);
    return res.json();
}
async function eventRequest(token, method, id = '', body) {
    return fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events' + (id ? '/' + encodeURIComponent(id) : ''), {
        method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(10000)
    });
}
export function calendarIntegration({ app, db, route, secret, expire }) {
    const q = async (sql, params = []) => (await db.query(sql, params)).rows;
    const secure = process.env.NODE_ENV === 'production';
    const cookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/api/google/callback' };
    let working = false;

    // Register before the normal session middleware: the Strict session cookie may
    // not accompany Google's callback. The signed state and one-use browser cookie
    // bind the callback to the authenticated user who initiated the flow.
    function callback() {
        app.get('/api/google/callback', async (req, res) => {
            res.clearCookie('google_oauth', cookieOptions);
            try {
                const c = config();
                const state = jwt.verify(String(req.query.state || ''), secret, { audience: 'google-calendar' });
                const verifier = req.cookies.google_oauth;
                if (!c || !verifier || createHash('sha256').update(verifier).digest('base64url') !== state.challenge || !req.query.code) throw Error('Invalid callback');
                const [user] = await q('SELECT id FROM users WHERE id=$1', [state.uid]);
                if (!user) throw Error('Account missing');
                const token = await tokenRequest({ client_id: c.client_id, client_secret: c.client_secret, redirect_uri: c.redirect_uri, grant_type: 'authorization_code', code: String(req.query.code), code_verifier: verifier });
                if (!token.refresh_token || !String(token.scope || '').split(' ').includes(scope)) throw Error('Calendar consent missing');
                // Reconnecting requires explicit disconnect first, to avoid mixing calendars.
                await q('INSERT INTO google_calendar_connections(user_id,refresh_cipher,namespace) VALUES($1,$2,$3)', [user.id, encrypt(token.refresh_token, c.key), randomBytes(12).toString('hex')]);
                res.redirect('/?calendar=connected');
                void sync(user.id);
            } catch (e) {
                console.error('Calendar connection failed:', e.message);
                res.redirect('/?calendar=failed');
            }
        });
    }
    function routes() {
        route('get', '/google/status', async r => {
            const [connection] = await q('SELECT last_error FROM google_calendar_connections WHERE user_id=$1', [r.u.id]);
            return { configured: Boolean(config()), connected: Boolean(connection), error: connection?.last_error || null };
        });
        route('post', '/google/connect', async (r, res) => {
            const c = config();
            if (!c) throw Object.assign(Error('Google Calendar is not configured by the administrator.'), { status: 503 });
            if ((await q('SELECT user_id FROM google_calendar_connections WHERE user_id=$1', [r.u.id])).length) throw Object.assign(Error('Disconnect the existing calendar first.'), { status: 409 });
            const verifier = randomBytes(48).toString('base64url');
            const challenge = createHash('sha256').update(verifier).digest('base64url');
            const state = jwt.sign({ uid: r.u.id, challenge }, secret, { audience: 'google-calendar', expiresIn: '10m' });
            res.cookie('google_oauth', verifier, { ...cookieOptions, maxAge: 600000 });
            const params = new URLSearchParams({ client_id: c.client_id, redirect_uri: c.redirect_uri, response_type: 'code', scope, access_type: 'offline', prompt: 'consent', state, code_challenge: challenge, code_challenge_method: 'S256' });
            return { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + params };
        });
        route('post', '/google/disconnect', async r => {
            const client = await db.connect();
            try {
                await client.query('BEGIN');
                await client.query('DELETE FROM google_calendar_connections WHERE user_id=$1', [r.u.id]);
                await client.query('DELETE FROM google_calendar_sync WHERE user_id=$1', [r.u.id]);
                await client.query('COMMIT');
            } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
            return { ok: true };
        });
        route('post', '/google/sync', async r => { void sync(r.u.id); return { queued: true }; });
        route('get', '/notifications', async r => {
            await expire();
            const bookings = await q(`SELECT x.id,x.title,x.start_at,x.end_at,x.status,rooms.name AS room
                FROM reservations x JOIN rooms ON rooms.id=x.room_id
                WHERE x.user_id=$1 AND x.end_at > now()-interval '7 days' ORDER BY x.start_at DESC LIMIT 300`, [r.u.id]);
            const reads = new Set((await q('SELECT notification_key FROM notification_reads WHERE user_id=$1', [r.u.id])).map(x => x.notification_key));
            const now = Date.now(), items = [];
            for (const b of bookings) {
                const start = +new Date(b.start_at), end = +new Date(b.end_at);
                const add = (kind, title, time) => { const key = `${b.id}:${kind}`; items.push({ key, title, booking: b.title, room: b.room, start_at: b.start_at, time: new Date(time).toISOString(), read: reads.has(key) }); };
                if (b.status === 'cancelled') add('cancelled','Booking cancelled', Math.min(now,end));
                else if (b.status === 'expired') add('expired','Booking released: no check-in', Math.min(end,start+900000));
                else if (b.status === 'completed') add('completed','Booking completed',end);
                else {
                    add('booked','Booking confirmed',Math.min(start,now));
                    if (b.status === 'booked') {
                        if (now < start) {
                            for (const [minutes, label] of [[1440,'Booking within 24 hours'],[60,'Booking within one hour'],[15,'Booking within 15 minutes']]) {
                                if (now >= start-minutes*60000) add(`reminder${minutes}`,label,start-minutes*60000);
                            }
                        } else if (now < Math.min(end,start+900000)) {
                            add('checkin','Check in now',start);
                            if (now >= start+600000) add('warning','Check-in window closing soon',start+600000);
                        }
                    } else add('checkedin','Check-in confirmed',start);
                }
            }
            const issues = await q(`SELECT id,room_name,equipment_name,status,created_at,updated_at,reporter_id FROM maintenance_reports
                WHERE ($1 OR ($2 AND facility_id=$3) OR reporter_id=$4) AND updated_at>now()-interval '30 days' ORDER BY updated_at DESC LIMIT 100`,[r.u.role==='admin',r.u.role==='manager',r.u.facility_id,r.u.id]);
            for(const issue of issues) {
                const key=`issue:${issue.id}:${issue.status}`;
                items.push({key,title:issue.status==='open'?'Equipment issue reported':`Equipment issue: ${issue.status.replace('_',' ')}`,booking:issue.equipment_name,room:issue.room_name,start_at:issue.updated_at,time:new Date(issue.updated_at).toISOString(),read:reads.has(key)});
            }
            return items.sort((a,b) => b.time.localeCompare(a.time)).slice(0,200);
        });
        route('post', '/notifications/read', async r => {
            const keys = r.body.keys;
            if (!Array.isArray(keys) || keys.length > 200 || keys.some(k => typeof k !== 'string' || ! /^(?:\d+:[a-z0-9]+|issue:\d+:(?:open|in_progress|resolved|dismissed))$/.test(k))) throw Object.assign(Error('Invalid notification keys'), {status:400});
            // Store only keys belonging to this user.
            await q(`INSERT INTO notification_reads(user_id,notification_key)
                SELECT $1,k FROM unnest($2::text[]) k JOIN reservations x ON x.id::text=split_part(k,':',1) AND x.user_id=$1 ON CONFLICT DO NOTHING`, [r.u.id, keys]);
            await q(`INSERT INTO notification_reads(user_id,notification_key)
                SELECT $1,k FROM unnest($2::text[]) k JOIN maintenance_reports m ON m.id::text=split_part(k,':',2) AND split_part(k,':',1)='issue' AND m.status=split_part(k,':',3)
                WHERE $3 OR ($4 AND m.facility_id=$5) OR m.reporter_id=$1 ON CONFLICT DO NOTHING`,[r.u.id,keys,r.u.role==='admin',r.u.role==='manager',r.u.facility_id]);
            return {ok:true};
        });
    }
    async function sync(userId = null) {
        const c = config();
        if (!c || working) return;
        working = true;
        try {
            await expire();
            const connections = await q('SELECT * FROM google_calendar_connections WHERE $1::integer IS NULL OR user_id=$1', [userId]);
            for (const link of connections) {
                try {
                    const pending = await q(`SELECT x.id,x.title,x.start_at,x.end_at,x.status,rooms.name AS room,s.event_id,s.synced_status
                        FROM reservations x JOIN rooms ON rooms.id=x.room_id LEFT JOIN google_calendar_sync s ON s.reservation_id=x.id AND s.user_id=x.user_id
                        WHERE x.user_id=$1 AND ((x.status IN ('booked','checked_in') AND x.end_at>now() AND s.reservation_id IS NULL)
                        OR (x.status IN ('cancelled','expired') AND s.synced_status='active')) ORDER BY x.start_at LIMIT 50`,[link.user_id]);
                    if (!pending.length) continue;
                    const token = (await tokenRequest({client_id:c.client_id,client_secret:c.client_secret,grant_type:'refresh_token',refresh_token:decrypt(link.refresh_cipher,c.key)})).access_token;
                    for (const b of pending) {
                        const [still] = await q('SELECT namespace FROM google_calendar_connections WHERE user_id=$1',[link.user_id]);
                        if (still?.namespace !== link.namespace) break;
                        const id = b.event_id || 'ek' + link.namespace + Number(b.id).toString(16);
                        const cancelled = ['cancelled','expired'].includes(b.status);
                        if (cancelled) {
                            const response = await eventRequest(token,'DELETE',id);
                            if (!response.ok && ![404,410].includes(response.status)) throw Error(`Calendar deletion failed (${response.status})`);
                        } else {
                            const response = await eventRequest(token,'POST','',{id,summary:b.title,location:b.room,description:'E-Konferent room booking. Check in during the first 15 minutes.',start:{dateTime:new Date(b.start_at).toISOString()},end:{dateTime:new Date(b.end_at).toISOString()},reminders:{useDefault:false,overrides:[{method:'popup',minutes:1440},{method:'popup',minutes:60},{method:'popup',minutes:15},{method:'popup',minutes:0}]}});
                            if (!response.ok && response.status!==409) throw Error(`Calendar insertion failed (${response.status})`);
                        }
                        await q(`INSERT INTO google_calendar_sync(reservation_id,user_id,event_id,synced_status) SELECT $1,$2,$3,$4 WHERE EXISTS(SELECT 1 FROM google_calendar_connections WHERE user_id=$2 AND namespace=$5) ON CONFLICT(reservation_id) DO UPDATE SET synced_status=EXCLUDED.synced_status`,[b.id,link.user_id,id,cancelled?'removed':'active',link.namespace]);
                    }
                    await q('UPDATE google_calendar_connections SET last_error=NULL WHERE user_id=$1 AND namespace=$2',[link.user_id,link.namespace]);
                } catch(e) { await q('UPDATE google_calendar_connections SET last_error=$2 WHERE user_id=$1 AND namespace=$3',[link.user_id,'Calendar sync failed. Retry or reconnect your Google account.',link.namespace]); console.error('Calendar sync:',e.message); }
            }
        } catch(e) { console.error('Calendar worker:',e.message); } finally { working=false; }
    }
    return {callback,routes,sync};
}
