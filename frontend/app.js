import { renderCalendar } from './calendar.js';
const dashboardStyle = document.createElement('style');
dashboardStyle.textContent = `
.dashboard-link { cursor:pointer; position:relative; transition:transform .18s ease, box-shadow .18s ease, border-color .18s ease; text-align:left; color:inherit; }
.dashboard-link:hover { transform:translateY(-3px); border-color:#438eff; box-shadow:0 12px 30px #2563eb20; }
.dashboard-link:focus-visible { outline:2px solid #438eff; outline-offset:3px; }
.dashboard-hint { display:block; margin-top:12px; color:var(--blue,#2563eb); font-weight:600; }
.dashboard-link .resource:hover { outline:1px solid #438eff; }
#inventory-stats button { display:flex; flex-direction:column; align-items:flex-start; background:var(--surface,#fff); }
#inventory-count { padding:12px 0; color:var(--muted,#64748b); font-size:13px; }
#inventory-list td { vertical-align:middle; }
#inventory-list button { margin:3px; white-space:nowrap; }
#inventory-pagination { justify-content:flex-end; padding-top:12px; }
#inventory-pagination button:disabled { opacity:.45; cursor:default; }
@media(prefers-reduced-motion:reduce){.dashboard-link{transition:none}.dashboard-link:hover{transform:none}}
`;
dashboardStyle.textContent += `
.availability-overview { display:grid; grid-template-columns:minmax(220px,1fr) minmax(240px,1fr); gap:24px; align-items:center; margin:18px 0; }
.availability-chart { display:flex; align-items:center; justify-content:center; gap:24px; flex-wrap:wrap; }
.availability-chart svg { width:160px; max-width:100%; height:auto; flex:none; }
.availability-legend { display:grid; gap:8px; }
.availability-legend button { display:flex; align-items:center; gap:10px; text-align:left; color:inherit; background:var(--surface, #fff); border:1px solid var(--line,#dce4ef); border-radius:10px; padding:9px 12px; }
.availability-legend button[aria-pressed=true] { border-color:#438eff; box-shadow:0 0 0 1px #438eff; }
.availability-legend i { width:10px; height:10px; border-radius:50%; flex:none; }
.availability-legend strong { margin-left:auto; }
.room-schedule-preview { margin-top:12px; }
.room-schedule-preview .schedule-results { max-height:320px; overflow:auto; padding:8px 0; }
.room-schedule-preview .schedule-entry { padding:10px 0; border-bottom:1px solid var(--line,#dce4ef); display:flex; gap:12px; justify-content:space-between; align-items:center; }
.room-schedule-preview .schedule-entry small { display:block; margin-top:4px; }
@media(max-width:760px){.availability-overview{grid-template-columns:1fr}.availability-chart{justify-content:flex-start}}
`;
dashboardStyle.textContent += `
.room-cover {position:relative;overflow:hidden;}
.custom-room-cover {position:absolute;inset:0;width:100%;height:100%;object-fit:cover;}
.room-cover .tag {position:relative;z-index:1;}
.facility-brand {display:flex;align-items:center;gap:12px;flex-wrap:wrap;}
.facility-logo {width:48px;height:48px;object-fit:contain;background:#fff;border:1px solid var(--line,#dce4ef);border-radius:10px;padding:4px;}
.brand-preview .facility-logo {width:100px;height:100px;}
.photo-manager-grid {display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:12px 0;}
.managed-photo {display:block;width:100%;height:130px;object-fit:cover;border-radius:8px;}
.issue-card {margin-bottom:12px;}
.issue-description {white-space:pre-wrap;overflow-wrap:anywhere;}
.issue-status {padding:6px 12px;border-radius:20px;font-size:12px;font-weight:600;background:#64748b25;}
.issue-status.open {color:#b45309;background:#f59e0b20;}
.issue-status.in_progress {color:var(--blue,#2563eb);background:#438eff20;}
.issue-status.resolved {color:#15803d;background:#22c55e20;}
[data-theme=dark] .issue-status.open{color:#fbbf24;}
[data-theme=dark] .issue-status.resolved{color:#4ade80;}
textarea {width:100%;padding:12px;border-radius:8px;background:var(--surface,#fff);color:var(--ink,#172033);border:1px solid var(--line,#dce4ef);font:inherit;resize:vertical;}
.inventory-table-wrap {overflow:auto;}
`;
document.head.append(dashboardStyle);
const $ = s => document.querySelector(s),
    app = $('#app'),
    modal = $('#modal');
let branding = [];
let me,
    rooms = [],
    facilities = [],
    page = 'rooms',
    viewFilter = '';
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({

    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[c]));
const labels = {

    admin: 'Global administrator',
    manager: 'Facility manager',
    employee: 'Employee',
    outsider: 'External customer',
    free: 'Available',
    waiting: 'Awaiting check-in',
    occupied: 'Occupied',
    disabled: 'Unavailable',
    booked: 'Booked',
    checked_in: 'Checked in',
    expired: 'No-show',
    completed: 'Completed',
    cancelled: 'Cancelled',
    available: 'Available',
    broken: 'Broken',
    service: 'Maintenance',
    retired: 'Retired',
    in_use: 'In use',
    ordered: 'Ordered',
    accepted: 'Accepted',
    done: 'Fulfilled'
};
const tag = s => `<span class="tag ${esc(s)}">${esc(labels[s] || s)}</span>`;
const fmt = x => new Date(x).toLocaleString('en-GB');
const manager = () => ['admin', 'manager'].includes(me.role);
const can = f => me.role === 'admin' || me.role === 'manager' && me.facility_id === f;
async function api(path, method = 'GET', body) {

    let r = await fetch('/api' + path, {

        method,
        headers: {

            'Content-Type': 'application/json'
        },
        ...(body ? {

            body: JSON.stringify(body)
        } : {})
    });
    let d = await r.json();
    if (!r.ok)
        throw Error(d.error);
    return d;
}
function notice(s = '') {

    $('#notice').textContent = s;
}
function run(fn) {

    return async (e) => {

        try {


            notice();

            await fn(e);

        }
        catch (x) {


            notice(x.message);

            if (modal.open)
                alert(x.message);

        }
    };
}
const button = (text, action, cl = 'secondary') => {

    let b = document.createElement('button');
    b.textContent = text;
    b.className = cl;
    b.onclick = run(action);
    return b;
};
const field = (n, l, t = 'text') => `<label>${l}<input name="${n}" type="${t}" ${t === 'number' ? 'step="any"' : ''} ${t === 'checkbox' ? '' : 'required'}></label>`;
const roomSpecs = () => field('area_m2', 'Floor area (m²)', 'number') + field('ceiling_m', 'Ceiling height (m)', 'number') + field('floor_label', 'Floor') + field('room_type', 'Room type') + field('amenities', 'Amenities').replace('required', '');
const specs = r => `<div class="room-specs"><div><small>Capacity</small><strong>${esc(r.capacity)} people</strong></div><div><small>Floor area</small><strong>${esc(r.area_m2 ?? '—')} m²</strong></div><div><small>Height</small><strong>${esc(r.ceiling_m ?? '—')} m</strong></div><div><small>Floor</small><strong>${esc(r.floor_label || '—')}</strong></div></div><div class="amenities">${(r.amenities || '').split(',').filter(Boolean).map(a => `<span>${esc(a.trim())}</span>`).join('')}</div>`;
const icons = {dashboard:'home',calendar:'calendar',rooms:'grid',reservations:'check',equipment:'monitor',orders:'layers',admin:'settings',reports:'calendar',maintenance:'settings',audit:'check'};
const paths = {home:'M3 10 12 3 21 10 V21 H15 V14 H9 V21 H3 Z',calendar:'M4 5H20V21H4Z M4 10H20 M8 3V7 M16 3V7',grid:'M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M14 14H21V21H14Z',check:'M4 5H20V21H4Z M4 10H20 M8 15L11 18 16 13',monitor:'M3 4H21V17H3Z M12 17V21 M7 21H17',layers:'M12 3L22 8 12 13 2 8Z M2 12L12 17 22 12 M2 16L12 21 22 16',settings:'M12 3V6 M12 18V21 M3 12H6 M18 12H21 M5 5L7 7 M17 17L19 19 M19 5L17 7 M7 17L5 19 M12 7A5 5 0 1 0 12 17A5 5 0 1 0 12 7',building:'M4 21V5H15V21 M15 10H20V21 M2 21H22 M8 9H11 M8 13H11 M8 17H11'};
const icon = name => `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.grid}"/></svg>`;
const select = (n, l, opts) => `<label>${l}<select name="${n}" required>${opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select></label>`;
const facilityField = () => select('facility_id', 'Facility', facilities.filter(f => can(f.id)).map(f => [f.id, f.name]));
const roomField = () => select('room_id', 'Room', rooms.filter(r => can(r.facility_id)).map(r => [r.id, r.name]));
const times = () => field('start_at', 'Start', 'datetime-local') + field('end_at', 'End', 'datetime-local');
function form(root, html, action, text = 'Save') {

    let f = document.createElement('form');
    f.innerHTML = html + `<button>${text}</button>`;
    root.append(f);
    f.onsubmit = run(async (e) => {

        e.preventDefault();
        let b = Object.fromEntries(new FormData(f));
        for (let x of f.querySelectorAll('input[type=checkbox]'))
            b[x.name] = x.checked;
        for (let k of ['start_at', 'end_at'])
            if (b[k])
                b[k] = new Date(b[k]).toISOString();
        await action(b);
    });
    return f;
}
function open(title) {

    $('#modalbody').innerHTML = `<h2>${esc(title)}</h2>`;
    if (!modal.open)
        modal.showModal();
    return $('#modalbody');
}
$('#close').onclick = () => modal.close();
// Notifications and personal Google Calendar connection.
const notificationStyle = document.createElement('style');
notificationStyle.textContent = `
#notification-toggle { position:relative; display:inline-flex; align-items:center; gap:7px; }
#notification-count { background:#dc2626;color:white;border-radius:20px;padding:2px 6px;font-size:11px; }
#notification-panel .notification-list { max-height:50vh;overflow:auto;display:grid;gap:8px; }
#notification-panel .notification-item { padding:12px;border:1px solid #64748b50;border-radius:12px; }
#notification-panel .notification-item.unread { border-left:3px solid #438eff; }
#notification-panel small { display:block;opacity:.8;margin-top:5px; }
#notification-panel .actions { display:flex;flex-wrap:wrap;gap:8px;margin:12px 0; }
`;
document.head.append(notificationStyle);
const notificationToggle = document.createElement('button');
notificationToggle.id = 'notification-toggle';
notificationToggle.type = 'button';
notificationToggle.className = 'secondary';
notificationToggle.setAttribute('aria-label','Notifications');
notificationToggle.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span>Notifications</span><span id="notification-count" hidden></span>';
notificationToggle.style.display = 'none';
$('#identity').before(notificationToggle);
let notificationItems = [];
async function refreshNotifications() {
    if (!me) return;
    const uid = me.id;
    try {
        const items = await api('/notifications');
        if (!me || me.id !== uid) return;
        notificationItems = items;
        const unread = items.filter(x => !x.read).length;
        const count = $('#notification-count');
        count.textContent = unread > 99 ? '99+' : String(unread);
        count.hidden = !unread;
    } catch (e) { console.warn('Notifications:', e.message); }
}
function googleCalendarLink(r) {
    const date = value => new Date(value).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
    return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({action:'TEMPLATE',text:r.title,dates:date(r.start_at)+'/'+date(r.end_at),location:r.room,details:'E-Konferent booking. Check in during the first 15 minutes.'});
}
async function showNotificationCenter() {
    await refreshNotifications();
    const root = open('Notifications & calendar');
    const status = await api('/google/status');
    root.insertAdjacentHTML('beforeend', `<section id="notification-panel"><div class="card"><h3>Google Calendar</h3><p>${status.connected ? 'Connected. Your upcoming bookings are synced automatically.' : status.configured ? 'Connect your personal Google account to sync your own upcoming room bookings and reminders.' : 'Automatic sync is not configured. You can still add a booking manually from Reservations.'}</p>${status.error ? `<p>${esc(status.error)}</p>` : ''}<div class="actions" id="calendar-actions"></div></div><div class="actions" id="notification-actions"></div><div class="notification-list">${notificationItems.map(n=>`<div class="notification-item ${n.read?'':'unread'}"><strong>${esc(n.title)}</strong><small>${esc(n.booking)} · ${esc(n.room)}</small><small>${esc(fmt(n.start_at))}</small></div>`).join('') || '<p>No notifications yet.</p>'}</div></section>`);
    const actions = $('#calendar-actions');
    if (status.connected) {
        actions.append(button('Sync now', async()=>{await api('/google/sync','POST'); notice('Sync requested. Check Google Calendar shortly.');}),button('Disconnect',async()=>{
            if (!confirm('Stop syncing? Previously exported events will remain in Google Calendar.')) return;
            await api('/google/disconnect','POST'); await showNotificationCenter();
        }));
    } else if (status.configured) actions.append(button('Connect Google Calendar',async()=>{
        if (!confirm('Allow E-Konferent to send your booking title, room and dates to your personal Google Calendar?')) return;
        const result = await api('/google/connect','POST'); window.location.assign(result.url);
    },'primary'));
    $('#notification-actions').append(button('Mark all as read',async()=>{
        await api('/notifications/read','POST',{keys:notificationItems.filter(n=>!n.read).map(n=>n.key)});
        await showNotificationCenter();
    }),button('View reservations',async()=>{modal.close();await view('reservations','');}),button('Maintenance',async()=>{modal.close();await view('maintenance','');}));
}
notificationToggle.onclick = run(showNotificationCenter);
setInterval(()=>{if(me) void refreshNotifications();},30000);

function login(register = false) {
    notificationToggle.style.display = 'none';
    notificationItems = [];

    $('#sidebar').hidden = true;
    $('#identity').textContent = '';
    app.innerHTML = `<div class="login"><h1>◈ E-Konferent</h1><p>Your space. Your schedule.</p><h2>${register ? 'Create an account' : 'Sign in'}</h2><div id="auth"></div></div>`;
    let root = $('#auth');
    form(root, (register ? field('name', 'Full name') : '') + field('email', 'E-mail', 'email') + field('password', 'Password', 'password'), async (b) => {

        if (register) {


            await api('/register', 'POST', b);

            login();

            notice('Account created. Sign in.');

        }
        else {


            me = await api('/login', 'POST', b);

            await boot();

        }
    }, register ? 'Register' : 'Sign in');
    root.append(button(register ? 'Back to sign in' : 'External account', () => login(!register)));
}
async function boot() {
    notificationToggle.style.display = '';
    void refreshNotifications();
    const calendarResult = new URLSearchParams(location.search).get('calendar');
    if (calendarResult) {
        history.replaceState(null, '', location.pathname);
        notice(calendarResult === 'connected' ? 'Google Calendar connected. Sync will start automatically.' : 'Google Calendar connection failed. Try again.');
    }

    $('#sidebar').hidden = false;
    $('#identity').textContent = me.name + ' / ' + labels[me.role];
    let items = [['dashboard', 'Dashboard'], ['calendar', 'Calendar'], ['rooms', 'Rooms & schedules'], ['reservations', 'Reservations'], ['equipment', 'Equipment'], ['orders', 'Services & orders'], ['maintenance','Maintenance']];
    if (manager())
        items.push(['reports', 'Reports & analytics'], ['audit','Activity log'], ['admin', 'Management']);
    $('#nav').replaceChildren(...items.map(([id, n]) => {
        const b = button(n, () => view(id, ''), '');
        b.dataset.page = id;
        b.innerHTML = icon(icons[id]) + `<span>${esc(n)}</span>`;
        return b;
    }));
    await view('dashboard','');
}
$('#logout').onclick = run(async () => {

    await api('/logout', 'POST');
    me = null;
    login();
});
async function view(id, filter = id === page ? viewFilter : '') {

    viewFilter = filter;

    page = id;
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('active', b.dataset.page === id));
    [rooms, facilities, branding] = await Promise.all([api('/rooms'), api('/facilities'), api('/branding')]);
    app.innerHTML = '';
    window.scrollTo(0, 0);
    if (id === 'dashboard')
        await showDashboard();
    if (id === 'calendar')
        await renderCalendar({

            app,
            api,
            rooms,
            esc,
            button,
            tag,
            fmt
        });
    if (id === 'rooms')
        showRooms();
    if (id === 'reservations')
        await showReservations();
    if (id === 'equipment')
        await showEquipment();
    if (id === 'orders')
        await showOrders();
    if (id === 'maintenance') await showMaintenance();
    if (id === 'audit' && manager()) await showAudit();
    if (id === 'reports' && manager())
        await showReports();
    if (id === 'admin' && manager())
        await showAdmin();
    if (id === 'facilities') {
        app.innerHTML = '<h1>Facilities</h1><p>Browse available locations.</p><div class="grid" id="facility-directory"></div>';
        for (const f of facilities) { const c = document.createElement('article'); c.className='card'; c.innerHTML=`${facilityLogo(f.id)}<h3>${esc(f.name)}</h3><p>${esc(f.address)}</p><p>${rooms.filter(r=>r.facility_id===f.id).length} visible rooms</p>`; c.append(button('View rooms',async()=>{await view('rooms',''); $('#search').value=f.name; $('#search').dispatchEvent(new Event('input'));})); $('#facility-directory').append(c); }
    }
}
// Two-step room editor. Equipment is staged locally until the room is saved.
function internalRental(r) {
    return me.facility_id != null && Number(me.facility_id) === Number(r.facility_id) && ['admin','manager','employee'].includes(me.role);
}
function rentalLabel(r) {
    if (internalRental(r)) return 'Free room rental for your organization';
    if (!r.public) return 'Internal room only';
    return r.hourly_rate == null ? 'Rate not configured' : money(Number(r.hourly_rate)) + ' / hour';
}
async function roomEditor(room = null) {
    const root = open(room ? 'Edit room' : 'Add room');
    const existing = room ? await api('/rooms/' + room.id + '/equipment') : [];
    const staged = [];
    root.insertAdjacentHTML('beforeend', '<div class="actions room-editor-tabs" role="group" aria-label="Room editor sections"></div>');
    const tabs = root.querySelector('.room-editor-tabs');
    const details = document.createElement('section');
    const equipment = document.createElement('section');
    root.append(details, equipment);
    let saving = false;
    const fields = (room ? '' : facilityField()) + field('name', 'Room name') + field('capacity', 'Capacity', 'number') + roomSpecs() + field('description', 'Description') + field('public', 'Public', 'checkbox') + field('hourly_rate', 'External rental rate (PLN / hour)', 'number').replace('required','');
    const editor = form(details, fields, async b => {
        if (saving) return;
        saving = true;
        save.disabled = true;
        try {
            await api(room ? '/rooms/' + room.id : '/rooms', room ? 'PATCH' : 'POST', {...b, equipment: staged});
        } catch (error) {
            saving = false;
            save.disabled = false;
            throw error;
        }
        modal.close();
        await view(page);
    });
    const rateInput = editor.elements.hourly_rate;
    rateInput.min = '0'; rateInput.max = '99999999.99'; rateInput.step = '0.01';
    rateInput.value = room?.hourly_rate ?? '';
    const rateRequired = () => { rateInput.required = editor.elements.public.checked; };
    editor.elements.public.addEventListener('change',rateRequired);
    const save = editor.querySelector('button');
    save.hidden = true;
    save.style.display = 'none';
    if (room) {
        for (const key of ['name','capacity','description','area_m2','ceiling_m','floor_label','room_type','amenities'])
            editor.elements[key].value = room[key] ?? '';
        editor.elements.public.checked = room.public;
    }
    rateRequired();
    function switchTab(showEquipment) {
        details.hidden = showEquipment;
        equipment.hidden = !showEquipment;
        details.style.display = showEquipment ? 'none' : '';
        equipment.style.display = showEquipment ? '' : 'none';
        detailsTab.className = showEquipment ? 'secondary' : 'primary';
        equipmentTab.className = showEquipment ? 'primary' : 'secondary';
    }
    const detailsTab = button('1. Room details', () => switchTab(false), 'primary');
    const equipmentTab = button('2. Equipment', () => switchTab(true));
    tabs.append(detailsTab, equipmentTab);
    equipment.innerHTML = '<h3>Room equipment</h3><p>Add individual devices or multiple identical items. Each device receives a unique inventory number.</p>';
    const list = document.createElement('div');
    equipment.append(list);
    const equipmentFields = field('name','Equipment name') + field('quantity','Quantity','number') + field('prefix','Inventory number prefix (optional)').replace('required','') + select('status','Condition',['available','broken','service','retired'].map(s => [s,labels[s]])) + field('mobile','Portable','checkbox');
    const equipmentForm = form(equipment, equipmentFields, async b => {
        const quantity = Number(b.quantity);
        if (!b.name.trim() || !Number.isInteger(quantity) || quantity < 1 || quantity > 500 || staged.reduce((n,x)=>n+x.quantity,0)+quantity > 1000 || staged.length >= 200)
            throw Error('Enter a valid name and quantity (max. 500 per group, 1000 total).');
        staged.push({...b, name:b.name.trim(), quantity});
        equipmentForm.reset();
        equipmentForm.elements.quantity.value = 1;
        drawEquipment();
    }, 'Add to equipment list');
    equipmentForm.elements.quantity.value = 1;
    equipmentForm.elements.quantity.min = 1;
    equipmentForm.elements.quantity.max = 500;
    equipmentForm.elements.quantity.step = 1;
    function drawEquipment() {
        list.replaceChildren();
        if (existing.length) {
            const section = document.createElement('details');
            section.className = 'booking-fold';
            section.innerHTML = `<summary>Registered equipment (${existing.length})</summary><div class="equipment-scroll">${existing.map(e=>`<div class="line"><span>${esc(e.name)}<small> · ${esc(e.inventory_no)}</small></span>${tag(e.current_status)}</div>`).join('')}</div>`;
            list.append(section);
        }
        for (const [index, item] of staged.entries()) {
            const row = document.createElement('div');
            row.className = 'card line';
            row.innerHTML = `<div><strong>${esc(item.name)} × ${item.quantity}</strong><p>${esc(labels[item.status])} · ${item.mobile ? 'Portable' : 'Fixed'}</p></div>`;
            row.append(button('Remove', () => { staged.splice(index,1); drawEquipment(); }));
            list.append(row);
        }
        equipmentTab.textContent = `2. Equipment (${existing.length + staged.reduce((n,x)=>n+x.quantity,0)})`;
    }
    drawEquipment();
    const footer = document.createElement('div');
    footer.className = 'actions';
    footer.append(button('Save room', () => {
        switchTab(false);
        editor.requestSubmit();
    }, 'primary'), button('Cancel', () => modal.close()));
    if (room) footer.append(button('Manage gallery',()=>managePhotos(room)));
    root.append(footer);
    switchTab(false);
}
function availabilityOverview(list, active) {
    const groups = [
        ['free', 'Available', '#438eff'],
        ['occupied', 'Occupied', '#1646aa'],
        ['waiting', 'Awaiting check-in', '#e5a13c'],
        ['disabled', 'Unavailable', '#8795ab']
    ].map(([key, label, color]) => ({key, label, color, count: list.filter(r => r.status === key).length}));
    let offset = 0;
    const segments = groups.map(g => {
        const pct = list.length ? g.count / list.length * 100 : 0;
        const segment = pct ? `<circle cx="60" cy="60" r="47" fill="none" stroke="${g.color}" stroke-width="15" pathLength="100" stroke-dasharray="${pct} ${100-pct}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"><title>${g.label}: ${g.count}</title></circle>` : '';
        offset += pct;
        return segment;
    }).join('');
    return `<section class="card availability-overview"><div><h2>Room availability</h2><p>Current status of rooms matching the facility, search and capacity filters. Select a status to filter the room list.</p><div class="availability-legend"><button type="button" data-room-status="" aria-pressed="${active === ''}">All rooms <strong>${list.length}</strong></button>${groups.map(g=>`<button type="button" data-room-status="${g.key}" aria-pressed="${active===g.key}"><i style="background:${g.color}"></i>${g.label}<strong>${g.count}</strong></button>`).join('')}</div></div><div class="availability-chart"><svg viewBox="0 0 120 120" role="img" aria-label="Current room availability"><circle cx="60" cy="60" r="47" fill="none" stroke="#dce4ef" stroke-width="15"/>${segments}<text x="60" y="60" text-anchor="middle" class="donut-number" fill="currentColor">${list.length}</text><text x="60" y="76" text-anchor="middle" class="donut-label" fill="currentColor">total rooms</text></svg><div><h3>${list.length ? Math.round(groups[0].count/list.length*100) : 0}% available</h3><p>${groups[0].count} of ${list.length} rooms available now</p></div></div></section>`;
}

function upcomingRoomBookings(schedule) {
    return schedule.filter(x => ['booked','checked_in'].includes(x.status) && new Date(x.end_at) > new Date()).sort((a,b)=>new Date(a.start_at)-new Date(b.start_at));
}

function roomSchedulePreview(r) {
    const details = document.createElement('details');
    details.className = 'booking-fold room-schedule-preview';
    details.innerHTML = '<summary>Upcoming reservations</summary><div class="schedule-results" aria-live="polite"></div>';
    let request = 0;
    details.addEventListener('toggle', async () => {
        if (!details.open) return;
        const current = ++request;
        const result = details.querySelector('.schedule-results');
        result.textContent = 'Loading reservations…';
        try {
            const bookings = upcomingRoomBookings(await api('/rooms/' + encodeURIComponent(r.id) + '/schedule'));
            if (current !== request || !details.isConnected) return;
            result.innerHTML = bookings.map(x=>`<div class="schedule-entry"><div><strong>${esc(x.title === 'Rezerwacja' ? 'Reserved' : x.title)}</strong><small>${esc(fmt(x.start_at))} – ${esc(fmt(x.end_at))}</small></div>${tag(x.status)}</div>`).join('') || '<p>No upcoming reservations.</p>';
            details.querySelector('summary').textContent = `Upcoming reservations (${bookings.length})`;
        } catch (error) {
            if (current === request) result.textContent = 'Unable to load reservations. Close and reopen to retry. ' + error.message;
        }
    });
    return details;
}

function showRooms() {
    app.innerHTML = `<p>SPACES / AVAILABILITY</p><h1>Rooms & schedules</h1><p>Find the right space for your next meeting.</p><div id="room-availability-overview"></div><div class="filters"><input id="search" placeholder="Search rooms or facilities"><select id="roomFacility" aria-label="Facility"><option value="">All facilities</option>${facilities.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select><select id="statusFilter"><option value="">All statuses</option><option value="busy">Occupied / check-in</option><option value="free">Available</option><option value="occupied">Occupied</option><option value="waiting">Awaiting check-in</option><option value="disabled">Unavailable</option></select><input id="minCapacity" type="number" min="1" placeholder="Min. capacity"></div><p id="room-count" aria-live="polite"></p><div class="grid" id="roomlist"></div>`;
    function draw() {
        const term = $('#search').value.toLowerCase();
        const facility = $('#roomFacility').value;
        const status = $('#statusFilter').value;
        const matching = rooms.filter(r => (r.name + ' ' + r.facility).toLowerCase().includes(term) && (!facility || String(r.facility_id) === facility) && r.capacity >= Number($('#minCapacity').value || 0));
        $('#room-availability-overview').innerHTML = availabilityOverview(matching, status);
        $('#room-availability-overview').querySelectorAll('[data-room-status]').forEach(b=>b.onclick=()=>{ $('#statusFilter').value=b.dataset.roomStatus; viewFilter=b.dataset.roomStatus; draw(); });
        const filtered = matching.filter(r=>!status || r.status===status || status==='busy' && ['waiting','occupied'].includes(r.status));
        $('#room-count').textContent = `${filtered.length} of ${matching.length} rooms shown`;
        const list = $('#roomlist');
        list.replaceChildren();
        for (const r of filtered) {
            const c = document.createElement('article');
            c.className = 'card';
            c.innerHTML = `<div class="room-cover">${r.cover_photo_id?`<img class="custom-room-cover" src="/api/rooms/${Number(r.id)}/photos/${Number(r.cover_photo_id)}" alt="${esc(r.name)}" loading="lazy">`:icon("building")}${tag(r.status)}</div><div class="room-type">${esc(r.room_type)}</div><h3>${esc(r.name)}</h3><div class="facility-brand">${facilityLogo(r.facility_id)}<p>${esc(r.facility)}</p></div>${specs(r)}<p class="rental-price"><strong>${esc(rentalLabel(r))}</strong></p><details class="equipment-preview booking-fold"><summary>Working equipment</summary><ul>${(r.equipment_summary || []).map(e => `<li>${esc(e.name)} <b>× ${esc(e.quantity)}</b></li>`).join('') || '<li>No equipment registered</li>'}</ul></details><p>${esc(r.description)}</p><div class="actions"></div>`;
            const actions = c.lastChild;
            c.insertBefore(roomSchedulePreview(r), actions);
            actions.append(button('Schedule & booking', () => roomDetail(r), 'primary'));
            if (can(r.facility_id)) actions.append(button('Photos',()=>managePhotos(r)),button('Edit', () => roomEditor(r)), button(r.enabled ? 'Disable' : 'Enable', async () => {
                await api('/rooms/' + r.id, 'PATCH', {enabled: !r.enabled});
                await view(page);
            }));
            list.append(c);
        }
        if (!filtered.length) list.textContent = 'No rooms match your filters.';
    }
    $('#search').oninput = draw;
    $('#roomFacility').onchange = draw;
    $('#statusFilter').value = ['free','disabled','busy','occupied','waiting'].includes(viewFilter) ? viewFilter : '';
    $('#statusFilter').onchange = () => { viewFilter = $('#statusFilter').value; draw(); };
    $('#minCapacity').oninput = draw;
    draw();
}
// Ilustracje poglądowe, nie fotografie rzeczywistych pomieszczeń.
function roomGallery(r, photos = []) {
    const large = /aula|bankiet|targow|widowisk|auditorium|banquet|exhibition|theatre/i.test(r.room_type);
    const lab = /laboratorium|szkoleniow|wykładow|laboratory|training|lecture/i.test(r.room_type);
    const type = large ? 'auditorium' : lab ? 'classroom' : 'meeting';
    const pictures = photos.length ? photos.map(p=>['/api/rooms/'+r.id+'/photos/'+p.id, p.caption || 'Room photo']) : [
        ['assets/gallery/' + type + '.svg', 'Interior illustration'],
        ['assets/gallery/' + type + '-plan.svg', 'Layout plan'],
        ['assets/conference.webp', 'Conference inspiration']
    ];
    return `<section class="room-gallery" aria-label="Room gallery">
        <img class="gallery-main" src="${pictures[0][0]}" alt="${esc(pictures[0][1])}" loading="lazy">
        <div class="gallery-thumbs">${pictures.map(([src, label], i) => `
            <button type="button" class="gallery-thumb" data-src="${src}" data-label="${esc(label)}" aria-pressed="${i === 0}">
                <img src="${src}" alt="" loading="lazy"><span>${esc(label)}</span>
            </button>`).join('')}</div>
        <small>${photos.length?'Photos supplied by facility management.':'Illustrative images only; not photos of the actual room.'}</small>
    </section>`;
}
function bindGallery(root) {
    const gallery = root.querySelector('.room-gallery');
    if (!gallery) return;
    gallery.querySelectorAll('.gallery-thumb').forEach(button => {
        button.onclick = () => {
            const image = gallery.querySelector('.gallery-main');
            image.src = button.dataset.src;
            image.alt = button.dataset.label;
            gallery.querySelectorAll('.gallery-thumb').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
        };
    });
}
const money = value => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'PLN' }).format(value);
async function roomDetail(r) {
    const root = open(r.name);
    root.innerHTML += '<p>Loading details…</p>';
    const [schedule, equipment, services, photos] = await Promise.all([
        api('/rooms/' + r.id + '/schedule'),
        api('/rooms/' + r.id + '/equipment'),
        api('/rooms/' + r.id + '/services'),
        api('/rooms/' + r.id + '/photos')
    ]);
    root.innerHTML = `<h2>${esc(r.name)}</h2>
        <p class="muted">${esc(r.facility)} · ${esc(r.room_type)}</p>
        ${facilityLogo(r.facility_id)}${roomGallery(r, photos)}${specs(r)}<p class="rental-price"><strong>${esc(rentalLabel(r))}</strong></p><p>${esc(r.description)}</p>
        <details class="booking-fold"><summary>Upcoming bookings <span>${schedule.length}</span></summary>
            <div class="fold-content">${schedule.map(x => `<div class="line"><span>${esc(x.title)}<br>${fmt(x.start_at)} – ${fmt(x.end_at)}</span>${tag(x.status)}</div>`).join('') || '<p>No bookings</p>'}</div>
        </details>
        <details class="booking-fold"><summary>Room equipment <span>${equipment.length} items</span></summary>
            <div class="fold-content"><input class="equipment-search" placeholder="Search equipment or inventory number" aria-label="Search equipment">
            <div class="equipment-scroll">${equipment.map(e => `<div class="line equipment-item" data-equipment-id="${e.id}"><span>${esc(e.name)}<small>${esc(e.inventory_no)}</small></span>${tag(e.current_status)}</div>`).join('') || '<p>No equipment</p>'}</div></div>
        </details>`;
    bindGallery(root);
    for (const e of equipment) root.querySelector(`[data-equipment-id="${e.id}"]`)?.append(button('Report issue',()=>reportIssue(e,r,()=>roomDetail(r))));
    const search = root.querySelector('.equipment-search');
    search.oninput = () => {
        const term = search.value.toLowerCase();
        root.querySelectorAll('.equipment-item').forEach(item => {
            item.hidden = !item.textContent.toLowerCase().includes(term);
        });
    };
    if (!r.enabled || (!internalRental(r) && (!r.public || r.hourly_rate == null))) return;
    const serviceHtml = `<section class="booking-services"><h3>Additional services</h3>
        <p>Select optional services and enter quantities according to the unit shown.</p>
        ${services.map(s => `<div class="service-choice" data-id="${esc(s.id)}" data-price="${esc(s.price)}">
            <label><input type="checkbox" class="service-select"><span>${esc(s.name)}<small>${money(Number(s.price))} / unit</small></span></label>
            <label class="service-quantity">Quantity<input type="number" min="1" max="100000" step="1" value="1" disabled aria-label="Quantity ${esc(s.name)}"></label>
        </div>`).join('') || '<p>No services available at this facility.</p>'}
        <div class="booking-total"><span>Room rental</span><strong class="rental-amount">PLN 0.00</strong></div>
        <div class="booking-total"><span>Services</span><strong class="services-amount">PLN 0.00</strong></div>
        <div class="booking-total"><span>Total booking cost</span><strong class="grand-amount">PLN 0.00</strong></div>
        <small>Rental is charged by actual duration. Members of this organization pay for services only. Final prices are calculated by the server.</small></section>`;
    const reservationForm = form(root,
        '<h3>Room booking</h3>' + field('title', 'Booking purpose') + field('attendees', 'Attendees', 'number') + times() + serviceHtml,
        async b => {
            delete b[''];
            const selected = [...reservationForm.querySelectorAll('.service-choice')]
                .filter(row => row.querySelector('.service-select').checked)
                .map(row => ({service_id: Number(row.dataset.id), quantity: Number(row.querySelector('input[type=number]').value)}));
            const submit = reservationForm.querySelector('button[type=submit], button:not([type])');
            submit.disabled = true;
            try {
                await api('/reservations', 'POST', {...b, room_id: r.id, services: selected});
                void refreshNotifications();
                modal.close();
                await view('reservations');
            } finally {
                submit.disabled = false;
            }
        }, 'Book a room');
    reservationForm.classList.add('reservation-form');
    reservationForm.elements.attendees.min = 1;
    reservationForm.elements.attendees.max = r.capacity;
    reservationForm.elements.attendees.step = 1;
    const updateTotal = () => {
        let total = 0;
        reservationForm.querySelectorAll('.service-choice').forEach(row => {
            const checked = row.querySelector('.service-select').checked;
            const qty = row.querySelector('input[type=number]');
            qty.disabled = !checked;
            if (checked && qty.validity.valid) total += Number(row.dataset.price) * Number(qty.value);
        });
        const start = new Date(reservationForm.elements.start_at.value);
        const end = new Date(reservationForm.elements.end_at.value);
        const hours = Math.max(0, (end-start)/3600000) || 0;
        const rent = Math.round(hours * (internalRental(r) ? 0 : Number(r.hourly_rate)) * 100)/100;
        reservationForm.querySelector('.rental-amount').textContent = money(rent);
        reservationForm.querySelector('.services-amount').textContent = money(total);
        reservationForm.querySelector('.grand-amount').textContent = money(rent+total);
    };
    reservationForm.addEventListener('input', updateTotal);
    reservationForm.addEventListener('change', updateTotal);
    updateTotal();
}
async function showReservations() {

    let data = await api('/reservations');
    app.innerHTML = '<h1>Room bookings</h1><p>Check in within the first 15 minutes of your booking.</p>';
    app.insertAdjacentHTML('beforeend', `<div class="filters"><input id="booking-search" placeholder="Search event, room or booker"><select id="booking-filter"><option value="">All bookings</option><option value="today">Today</option><option value="active">Active / checked in</option><option value="upcoming">Upcoming</option></select></div><div id="booking-list"></div>`);
    const bookingList = $('#booking-list');
    const bookingFilter = $('#booking-filter');
    bookingFilter.value = viewFilter;
    function drawBookings() {
    bookingList.replaceChildren();
    const now = new Date(), today = new Date(now), tomorrow = new Date(now);
    today.setHours(0,0,0,0); tomorrow.setHours(24,0,0,0);
    const query = $('#booking-search').value.toLowerCase();
    const filtered = data.filter(r => {
        const live = ['booked','checked_in'].includes(r.status) && new Date(r.end_at) > now;
        return `${r.title} ${r.room} ${r.booker}`.toLowerCase().includes(query) &&
            (viewFilter === 'today' ? !['cancelled','expired'].includes(r.status) && new Date(r.start_at) < tomorrow && new Date(r.end_at) > today : viewFilter === 'active' ? live && r.status === 'checked_in' : viewFilter === 'upcoming' ? live : true);
    });
    for (let r of filtered) {


        let c = document.createElement('div');

        c.className = 'card';

        c.innerHTML = `<div class="line"><div><h3>${esc(r.title)} · ${esc(r.room)}</h3>${fmt(r.start_at)} – ${fmt(r.end_at)}<p>Room: ${money(Number(r.rental_cost || 0))} · Services: ${money(Number(r.services_cost || 0))} · Total: ${money(Number(r.rental_cost || 0)+Number(r.services_cost || 0))}</p></div>${tag(r.status)}</div><div class="actions"></div>`;

        if (['booked', 'checked_in'].includes(r.status)) {


            if (r.user_id === me.id && new Date(r.end_at) > new Date()) {
                const link = document.createElement('a');
                link.className = 'secondary';
                link.textContent = 'Add to Google Calendar';
                link.href = googleCalendarLink(r);
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                c.lastChild.append(link);
            }
            if (r.status === 'booked')
                c.lastChild.append(button('Check-in', async () => {

                    await api('/reservations/' + r.id + '/checkin', 'POST');
                    void refreshNotifications();
                    await view(page);
                }, 'primary'));

            c.lastChild.append(button('Cancel', async () => {

                if (confirm('Cancel this booking?')) {


                    await api('/reservations/' + r.id + '/cancel', 'POST');
                    void refreshNotifications();

                    await view(page);

                }
            }), button('Order a service', async () => {

                let s = await api('/rooms/' + r.room_id + '/services'),
                    root = open('Order a service');
                if (!s.length) {


                    root.innerHTML += '<p>No services available</p>';

                    return;

                }
                form(root, select('service_id', 'Service', s.map(x => [x.id, x.name + ' · ' + x.price + ' PLN'])) + field('quantity', 'Quantity', 'number'), async (b) => {

                    await api('/reservations/' + r.id + '/services', 'POST', b);
                    modal.close();
                    await view('orders');
                });
            }));

        }

        bookingList.append(c);
    }
    if (!filtered.length) bookingList.innerHTML = '<p class="card">No matching bookings.</p>';
    }
    bookingFilter.onchange = () => { viewFilter = bookingFilter.value; drawBookings(); };
    $('#booking-search').oninput = drawBookings;
    drawBookings();
}
async function showEquipment() {

    app.innerHTML = '<h1>Equipment inventory</h1><p>Devices, inventory numbers and loans.</p>';
    app.insertAdjacentHTML('beforeend', `<div id="inventory-stats" class="dashboard-metrics"></div><div class="card"><div class="filters"><input id="inventory-search" placeholder="Search name or inventory number"><select id="inventory-facility"><option value="">All facilities</option>${facilities.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select><select id="inventory-status"><option value="">All conditions</option><option value="available">Operational</option><option value="attention">Needs attention</option><option value="retired">Retired</option><option value="in_use">In use</option></select></div><div id="inventory-count" aria-live="polite"></div><div class="table-scroll"><table class="premium-table"><thead><tr><th>Equipment</th><th>Inventory no.</th><th>Facility / room</th><th>Type</th><th>Condition</th><th>Actions</th></tr></thead><tbody id="inventory-list"></tbody></table></div><div class="actions" id="inventory-pagination"></div></div>`);
    $('#inventory-count').textContent = 'Loading inventory…';
    const devices = [];
    // Limit parallel requests, retaining existing API authorization.
    for (let i = 0; i < rooms.length; i += 8) {
        const batch = await Promise.all(rooms.slice(i,i+8).map(async r => (await api('/rooms/' + r.id + '/equipment')).map(e => ({e,r}))));
        devices.push(...batch.flat());
    }
    if (page !== 'equipment') return;
    const conditions = [['','All equipment'],['available','Operational'],['attention','Needs attention'],['retired','Retired']];
    const matches = (e,f) => !f || (f === 'attention' ? ['broken','service'].includes(e.status) : f === 'in_use' ? e.current_status === f : e.status === f);
    let index = 0;
    const status = $('#inventory-status');
    status.value = viewFilter;
    for (const [key,label] of conditions) {
        const tile = button('', () => { status.value = key; viewFilter = key; index = 0; draw(); }, 'card kpi dashboard-link');
        tile.innerHTML = `<span>${esc(label)}</span><strong class="metric">${devices.filter(({e})=>matches(e,key)).length}</strong><small>View equipment →</small>`;
        $('#inventory-stats').append(tile);
    }
    function draw() {
        const q = $('#inventory-search').value.trim().toLowerCase(), f = $('#inventory-facility').value;
        const rows = devices.filter(({e,r}) => matches(e,status.value) && (!f || String(r.facility_id) === f) && `${e.name} ${e.inventory_no} ${r.name} ${r.facility}`.toLowerCase().includes(q));
        const pages = Math.max(1,Math.ceil(rows.length/25));
        index = Math.min(index,pages-1);
        $('#inventory-count').textContent = `${rows.length} devices · Page ${index+1} of ${pages}`;
        const list = $('#inventory-list'); list.replaceChildren();
        for (const {e,r} of rows.slice(index*25,index*25+25)) {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td><strong>${esc(e.name)}</strong></td><td>${esc(e.inventory_no)}</td><td>${esc(r.facility)}<br><small>${esc(r.name)}</small></td><td>${e.mobile?'Portable':'Fixed'}</td><td>${tag(e.current_status)}</td><td></td>`;
            if (e.mobile && e.status === 'available' && r.enabled) tr.lastChild.append(button('Borrow', () => form(open(e.name),times(),async b=>{ await api('/equipment/'+e.id+'/book','POST',b); modal.close(); await view(page); })));
            tr.lastChild.append(button('Report issue',()=>reportIssue(e,r,()=>view('equipment',viewFilter))));
            if (can(r.facility_id)) tr.lastChild.append(button('Change status', () => { const editor = form(open(e.name),select('status','Condition',['available','broken','service','retired'].map(s=>[s,labels[s]])),async b=>{ await api('/equipment/'+e.id,'PATCH',b); modal.close(); await view(page); }); editor.elements.status.value=e.status; }));
            list.append(tr);
        }
        if (!rows.length) list.innerHTML = '<tr><td colspan="6">No matching equipment.</td></tr>';
        const prev = button('← Previous',()=>{index--;draw();}), next = button('Next →',()=>{index++;draw();});
        prev.disabled=index===0; next.disabled=index>=pages-1;
        $('#inventory-pagination').replaceChildren(prev,next);
    }
    for (const id of ['inventory-search','inventory-facility','inventory-status']) $('#'+id).addEventListener(id==='inventory-search'?'input':'change',()=>{ viewFilter=status.value;index=0;draw(); });
    draw();
    app.insertAdjacentHTML('beforeend', '<h2>Equipment loans</h2>');
    for (let b of await api('/equipment-bookings')) {


        let c = document.createElement('div');

        c.className = 'line';

        c.innerHTML = `<span>${esc(b.name)} · ${fmt(b.start_at)} – ${fmt(b.end_at)}</span>${tag(b.status)}`;

        if (b.status === 'booked')
            c.append(button('Cancel', async () => {

                await api('/equipment-bookings/' + b.id + '/cancel', 'POST');
                await view(page);
            }));

        app.append(c);

    }
}
async function showOrders() {

    app.innerHTML = '<h1>Services & orders</h1><p>Order catering, backstage and technical services when booking.</p>';
    for (let o of await api('/orders')) {


        let c = document.createElement('div');

        c.className = 'card';

        c.innerHTML = `<div class="line"><div><h3>${esc(o.name)}</h3>${esc(o.title)} · ${o.quantity} × ${o.unit_price} PLN</div>${tag(o.status)}</div>`;

        if (manager())
            c.append(button('Change status', () => form(open(o.name), select('status', 'Status', ['ordered', 'accepted', 'done', 'cancelled'].map(s => [s, labels[s]])), async (b) => {

                await api('/orders/' + o.id, 'PATCH', b);
                modal.close();
                await view(page);
            })));

        app.append(c);

    }
}
async function showAdmin() {

    app.innerHTML = '<h1>Facility management</h1><p>Configure resources and accounts.</p><div class="actions" id="tools"></div><h2>Facilities</h2>' + '<div id="manage-facilities"></div><h2>Users</h2><div id="manage-users"></div>';
    let tools = $('#tools');
    tools.append(button('Add room', () => roomEditor(), 'primary'));
    let actions = [['Add equipment', '/equipment', roomField() + field('name', 'Name') + field('inventory_no', 'Inventory number') + field('mobile', 'Portable', 'checkbox')], ['Add service', '/services', facilityField() + field('name', 'Service name') + field('price', 'Price (PLN)', 'number')], ['Add user', '/users', facilityField() + field('name', 'Full name') + field('email', 'E-mail', 'email') + field('password', 'Password', 'password') + select('role', 'Role', me.role === 'admin' ? [['manager', 'Facility manager'], ['employee', 'Employee']] : [['employee', 'Employee']])]];
    if (me.role === 'admin')
        actions.unshift(['Add facility', '/facilities', field('name', 'Name') + field('address', 'Address')]);
    for (let [n, path, fields] of actions)
        tools.append(button(n, () => form(open(n), fields, async (b) => {

            await api(path, 'POST', b);
            modal.close();
            await view(page);
        }), 'primary'));
    const facilityList = $('#manage-facilities');
    const userList = $('#manage-users');
    for (const f of facilities.filter(f => can(f.id))) {
        const row = document.createElement('div');
        row.className = 'card line';
        row.innerHTML = `<div class="facility-brand">${facilityLogo(f.id)}<div><strong>${esc(f.name)}</strong><p>${esc(f.address)}</p></div></div>`;
        const controls = document.createElement('div');
        controls.className = 'actions';
        controls.append(button('Logo',()=>manageLogo(f)));
        controls.append(button('Edit', () => {
            const editor = form(open('Edit facility'), field('name', 'Name') + field('address', 'Address').replace('required', ''), async b => {
                await api('/facilities/' + f.id, 'PATCH', b);
                modal.close();
                await view(page);
            });
            editor.elements.name.value = f.name;
            editor.elements.address.value = f.address || '';
        }));
        if (me.role === 'admin') controls.append(button('Delete', async () => {
            if (!confirm('Delete ' + f.name + ' and its rooms, equipment and services? Accounts and booking history must be absent.')) return;
            await api('/facilities/' + f.id, 'DELETE');
            await view(page);
        }));
        row.append(controls);
        facilityList.append(row);
    }
    for (const u of await api('/users')) {
        const row = document.createElement('div');
        row.className = 'card line';
        row.innerHTML = `<div><strong>${esc(u.name)}</strong><p>${esc(u.email)} · ${esc(labels[u.role])} · ${esc(facilities.find(f => f.id === u.facility_id)?.name || '—')}</p></div>`;
        const allowed = u.id !== me.id && u.role !== 'admin' && (me.role === 'admin' || (u.role === 'employee' && can(u.facility_id)));
        if (allowed) {
            const controls = document.createElement('div');
            controls.className = 'actions';
            controls.append(button('Edit', () => {
                const roleFields = me.role === 'admin' ? select('role', 'Role', [['manager','Facility manager'],['employee','Employee'],['outsider','External customer']]) + select('facility_id', 'Facility', [['','No facility'], ...facilities.map(f => [f.id,f.name])]) : select('role', 'Role', [['employee', 'Employee'], ['manager', 'Facility manager']]);
                const editor = form(open('Edit user'), field('name','Full name') + field('email','E-mail','email') + field('password','New password (leave blank to keep current)','password').replace('required','') + roleFields, async b => {
                    if (me.role === 'manager' && b.role === 'manager' && !confirm('Promote ' + u.name + ' to Facility manager? They will receive management permissions for this facility.')) return;
                    await api('/users/' + u.id, 'PATCH', b);
                    modal.close();
                    await view(page);
                });
                editor.elements.name.value = u.name;
                editor.elements.email.value = u.email;
                editor.elements.role.value = u.role;
                if (me.role === 'admin') {
                    editor.elements.facility_id.value = u.facility_id ?? '';
                    const toggle = () => {
                        editor.elements.facility_id.disabled = editor.elements.role.value === 'outsider';
                    };
                    editor.elements.role.addEventListener('change', toggle);
                    toggle();
                }
            }));
            controls.append(button('Delete', async () => {
                if (!confirm('Delete account ' + u.email + '? Accounts with booking history cannot be deleted.')) return;
                await api('/users/' + u.id, 'DELETE');
                await view(page);
            }));
            row.append(controls);
        }
        userList.append(row);
    }
}
// Reporting uses only data already authorized by the existing API.
async function showReports() {
    if (!manager()) return;
    const [bookings, inventory] = await Promise.all([
        api('/reservations'), api('/equipment-summary')
    ]);
    if (page !== 'reports') return;
    const scopedRooms = rooms.filter(r => can(r.facility_id));
    const scopedFacilities = facilities.filter(f => can(f.id));
    const today = new Date();
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    const dateValue = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    app.innerHTML = `<h1>Reports & analytics</h1><p>Booking activity, planned room usage and inventory condition.</p>
        <section class="card"><div class="filters"><label>From<input id="report-from" type="date" value="${dateValue(first)}"></label><label>Through<input id="report-to" type="date" value="${dateValue(today)}"></label><label>Facility<select id="report-facility"><option value="">All managed facilities</option>${scopedFacilities.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select></label></div><div class="actions" id="report-actions"></div><p id="report-error" role="alert"></p></section><div id="report-results"></div>`;
    let exportRows = [];
    function draw() {
        const from = new Date($('#report-from').value+'T00:00:00');
        const to = new Date($('#report-to').value+'T00:00:00');
        to.setDate(to.getDate()+1);
        const facility = $('#report-facility').value;
        exportRows = [];
        $('#report-error').textContent = '';
        if (!Number.isFinite(+from) || !Number.isFinite(+to) || to <= from) {
            $('#report-error').textContent = 'Select a valid date range.';
            $('#report-results').replaceChildren();
            return;
        }
        const selectedRooms = scopedRooms.filter(r=>!facility || String(r.facility_id)===facility);
        const ids = new Set(selectedRooms.map(r=>String(r.id)));
        const selected = bookings.filter(b=>ids.has(String(b.room_id)) && new Date(b.start_at)<to && new Date(b.end_at)>from);
        const valid = selected.filter(b=>['booked','checked_in','completed'].includes(b.status));
        const hours = b => Math.max(0, Math.min(+to,+new Date(b.end_at))-Math.max(+from,+new Date(b.start_at)))/3600000;
        const totalHours = valid.reduce((sum,b)=>sum+hours(b),0);
        const noShows = selected.filter(b=>b.status==='expired').length;
        const cancelled = selected.filter(b=>b.status==='cancelled').length;
        const rows = selectedRooms.map(r=> {
            const list = valid.filter(b=>String(b.room_id)===String(r.id));
            return {room:r.name,facility:scopedFacilities.find(f=>String(f.id)===String(r.facility_id))?.name||'',count:list.length,hours:list.reduce((sum,b)=>sum+hours(b),0)};
        }).sort((a,b)=>b.hours-a.hours);
        exportRows = rows.map(r=>[r.facility,r.room,r.count,r.hours.toFixed(2)]);
        const max = Math.max(1,...rows.map(r=>r.hours));
        $('#report-results').innerHTML = `<div class="dashboard-metrics">${[['Bookings',selected.length],['Scheduled hours',totalHours.toFixed(1)],['No-shows',noShows],['Cancelled',cancelled]].map(([label,value])=>`<article class="card kpi"><div><strong>${label}</strong><div class="metric">${value}</div></div></article>`).join('')}</div>
        <article class="card"><h3>Room usage ranking</h3><p>Scheduled hours within the selected period, excluding cancellations and no-shows. Not measured physical occupancy.</p><div class="table-scroll"><table class="premium-table"><thead><tr><th>Facility</th><th>Room</th><th>Bookings</th><th>Scheduled hours</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.facility)}</td><td>${esc(r.room)}</td><td>${r.count}</td><td>${r.hours.toFixed(1)}<progress value="${r.hours}" max="${max}" style="display:block;width:100%;accent-color:#438eff"></progress></td></tr>`).join('')||'<tr><td colspan="4">No rooms in scope.</td></tr>'}</tbody></table></div></article>
        ${me.role==='admin'&&!facility?`<article class="card"><h3>Equipment condition — current snapshot</h3><p>All facilities; independent of the selected date range.</p>${inventory.map(e=>`<div class="resource">${esc(labels[e.status]||e.status)} <b>${esc(e.count)}</b></div>`).join('')||'<p>No equipment.</p>'}</article>`:'<p>For detailed equipment condition by facility, open Equipment.</p>'}`;
    }
    function exportCsv() {
        if (!exportRows.length) { notice('No report rows to export.'); return; }
        const cell = value => {
            let s = String(value ?? '');
            if (/^[\s]*[=+@-]|^[\t\r\n]/.test(s)) s = "'"+s;
            return '"'+s.replace(/"/g,'""')+'"';
        };
        const csv = '\uFEFF'+[['Facility','Room','Bookings','Scheduled hours'],...exportRows].map(row=>row.map(cell).join(';')).join('\r\n');
        const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
        const a = document.createElement('a');
        a.href=url; a.download='ekonferent-room-report.csv'; document.body.append(a); a.click(); a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    $('#report-actions').append(button('Export room report CSV',exportCsv,'primary'),button('Open equipment',()=>view('equipment','')));
    for (const id of ['report-from','report-to','report-facility']) $('#'+id).addEventListener('change',draw);
    draw();
}

async function showDashboard() {
    const [bookings, equipment] = await Promise.all([api('/reservations'), api('/equipment-summary')]);
    const now = new Date();
    const upcoming = bookings.filter(x => ['booked', 'checked_in'].includes(x.status) && new Date(x.end_at) > now).sort((a,b) => new Date(a.start_at) - new Date(b.start_at));
    const free = rooms.filter(x => x.status === 'free').length;
    const unavailable = rooms.filter(x => x.status === 'disabled').length;
    const busy = rooms.length - free - unavailable;
    const percent = rooms.length ? Math.round(free / rooms.length * 100) : 0;
    const busyPercent = rooms.length ? busy / rooms.length * 100 : 0;
    const count = status => equipment.find(e => e.status === status)?.count || 0;
    const today = new Date(); today.setHours(0,0,0,0);
    const tomorrow = new Date(today); tomorrow.setDate(today.getDate()+1);
    const dayBookings = bookings.filter(x => !['cancelled','expired'].includes(x.status) && new Date(x.start_at) < tomorrow && new Date(x.end_at) > today);
    const monday = new Date(today); monday.setDate(today.getDate() - (today.getDay()+6)%7);
    const days = Array.from({length:7}, (_,i) => {
        const start = new Date(monday); start.setDate(monday.getDate()+i);
        const end = new Date(start); end.setDate(start.getDate()+1);
        return bookings.filter(x => !['cancelled','expired'].includes(x.status) && new Date(x.start_at) < end && new Date(x.end_at) > start).length;
    });
    const max = Math.max(1,...days);
    const metrics = [['calendar','Bookings today',dayBookings.length,'Today’s schedule'],['grid','Rooms available now',`${free} / ${rooms.length}`,'Currently available'],['check','Active bookings',upcoming.filter(x => x.status === 'checked_in').length,'Checked-in bookings'],['building','Facilities',facilities.length,'Available locations']];
    app.innerHTML = `<div class="hero"><div class="hero-content"><small>YOUR WORKSPACE</small><h1>Welcome, <span>${esc(me.name)}</span></h1><p>Manage rooms, bookings and resources in one place.</p><div class="actions" id="quick"></div></div></div>
    <div class="dashboard-metrics">${metrics.map(([i,n,v,d],index)=>`<article class="card kpi kpi-${index}"><div class="kpi-icon">${icon(i)}</div><div><strong>${n}</strong><div class="metric">${v}</div><small>${d}</small></div></article>`).join('')}</div>
    <div class="dashboard-panels">
      <article class="card panel chart-panel"><h3>${icon('calendar')} Weekly schedule</h3><p>Bookings visible to your account</p><div class="bars">${days.map((n,i)=>`<div class="bar-col"><strong>${n}</strong><div class="bar-track"><div class="bar bar-${i}" data-height="${Math.round(n/max*100)}"></div></div><small>${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]}</small></div>`).join('')}</div></article>
      <article class="card panel"><h3>${icon('grid')} Room availability</h3><p>Current status</p><div class="donut-wrap"><svg viewBox="0 0 120 120" class="donut"><circle cx="60" cy="60" r="47" fill="none" stroke="#dce4ef" stroke-width="15"/><circle cx="60" cy="60" r="47" fill="none" stroke="#438eff" stroke-width="15" pathLength="100" stroke-dasharray="${percent} 100" transform="rotate(-90 60 60)"/><circle cx="60" cy="60" r="47" fill="none" stroke="#1646aa" stroke-width="15" pathLength="100" stroke-dasharray="${busyPercent} 100" stroke-dashoffset="${-percent}" transform="rotate(-90 60 60)"/><text x="60" y="60" text-anchor="middle" class="donut-number">${rooms.length}</text><text x="60" y="76" text-anchor="middle" class="donut-label">total rooms</text></svg><div class="legend"><span>● Available <b>${free}</b></span><span>● Occupied / check-in <b>${busy}</b></span><span>● Unavailable <b>${unavailable}</b></span></div></div></article>
      <article class="card panel"><h3>${icon('layers')} Equipment & resources</h3><p>Equipment condition</p><div class="resource good">Operational <b>${count('available')}</b></div><div class="resource warn">Needs attention <b>${count('broken')+count('service')}</b></div><div class="resource neutral">Retired <b>${count('retired')}</b></div></article>
      <article class="card panel"><h3>${icon('calendar')} Upcoming events</h3>${upcoming.slice(0,3).map(x=>`<div class="event-preview"><div class="date-tile">${new Date(x.start_at).getDate()}<small>${new Date(x.start_at).toLocaleDateString('en-GB',{month:'short'})}</small></div><div><strong>${esc(x.title)}</strong><small>${esc(x.room)} · ${fmt(x.start_at)}</small></div></div>`).join('') || '<p class="empty">No events yet. Book your first room.</p>'}</article>
    </div><article class="card panel"><div class="line table-heading"><h3>${icon('check')} Upcoming bookings</h3><div id="all-bookings"></div></div><div class="table-scroll"><table class="premium-table"><thead><tr><th>Date and time</th><th>Room</th><th>Event</th><th>Booked by</th><th>Attendees</th><th>Status</th></tr></thead><tbody>${upcoming.slice(0,8).map(x=>`<tr><td>${fmt(x.start_at)}</td><td>${esc(x.room)}</td><td>${esc(x.title)}</td><td>${esc(x.booker)}</td><td>${esc(x.attendees ?? '—')}</td><td>${tag(x.status)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No upcoming bookings yet.</td></tr>'}</tbody></table></div></article>`;
    document.querySelectorAll('.bar').forEach(el => { el.style.height = el.dataset.height + '%'; });
    $('#quick').append(button('Book a room', () => view('rooms'), 'primary'), button('Open calendar', () => view('calendar')));
    if (manager()) $('#quick').append(button('Reports & analytics', () => view('reports','')));
    $('#all-bookings').append(button('All bookings →', () => view('reservations','upcoming')));
    const targets = [['reservations','today'],['rooms','free'],['reservations','active'],[manager()?'admin':'facilities',''],['calendar',''],['rooms',''],['equipment',''],['reservations','upcoming']];
    const tiles = app.querySelectorAll('.dashboard-metrics > .kpi, .dashboard-panels > .panel');
    tiles.forEach((tile,i) => {
        tile.classList.add('dashboard-link');
        tile.tabIndex=0;
        tile.setAttribute('role','button');
        tile.setAttribute('aria-label','Open '+(tile.querySelector('h3,strong')?.textContent || 'details'));
        const go = run(()=>view(...targets[i]));
        tile.addEventListener('click',go);
        tile.addEventListener('keydown',e=>{if(e.target===tile && ['Enter',' '].includes(e.key)){e.preventDefault();go();}});
        tile.insertAdjacentHTML('beforeend','<small class="dashboard-hint">View details →</small>');
    });
    // Individual status rows provide more specific shortcuts.
    const shortcuts = [['.resource.good','equipment','available'],['.resource.warn','equipment','attention'],['.resource.neutral','equipment','retired']];
    shortcuts.forEach(([selector,destination,filter])=>{
        const el=app.querySelector(selector); if(!el)return;
        const go=run(e=>{e.stopPropagation();return view(destination,filter);});
        el.addEventListener('click',go);
    });
}

try {


    me = await api('/me');

    await boot();

}
catch {


    login();

}
setInterval(() => {

    if (me && page === 'rooms' && !modal.open && !$('#search')?.value && !$('#statusFilter')?.value && !$('#minCapacity')?.value && !$('#roomFacility')?.value && !app.querySelector('details[open]') && !document.activeElement?.matches('input,select,button,summary'))
        run(() => view('rooms'))();
}, 30000);

// V5.7 Smart Facility Management
function facilityLogo(facilityId) {
    const found = branding.find(b=>b.facility_id===facilityId);
    return found ? `<img class="facility-logo" src="/api/facilities/${Number(facilityId)}/logo?v=${encodeURIComponent(found.updated_at)}" alt="Facility logo" loading="lazy">` : '';
}
async function readImage(file) {
    if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size>1572864) throw Error('Choose a JPEG, PNG or WebP image up to 1.5 MB.');
    const data = await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result).split(',')[1]);
        reader.onerror=()=>reject(Error('Cannot read image'));
        reader.readAsDataURL(file);
    });
    return {mime:file.type,data};
}
function uploadForm(root, callback, withCaption=false) {
    const editor=document.createElement('form');
    editor.innerHTML=`<label>Upload image (JPEG / PNG / WebP, max. 1.5 MB)<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required></label>${withCaption?'<label>Caption (optional)<input name="caption" maxlength="160"></label>':''}<button type="submit" class="primary">Upload image</button>`;
    root.append(editor);
    editor.onsubmit=run(async event=>{
        event.preventDefault(); const submit=editor.querySelector('button');
        if(submit.disabled)return;
        submit.disabled=true;
        try { const image=await readImage(editor.elements.image.files[0]); await callback({...image,caption:editor.elements.caption?.value||''}); }
        finally {submit.disabled=false;}
    });
}
async function manageLogo(f) {
    const root=open('Facility branding');
    root.insertAdjacentHTML('beforeend',`<div class="card facility-brand"><div class="brand-preview">${facilityLogo(f.id)||'No logo uploaded'}</div><div><h3>${esc(f.name)}</h3><p>Personalize your facility with a custom logo.</p></div></div>`);
    uploadForm(root,async payload=>{
        await api('/facilities/'+f.id+'/logo','PUT',payload);
        branding=await api('/branding'); await manageLogo(f);
    });
    if(branding.some(b=>b.facility_id===f.id))root.append(button('Remove logo',async()=>{
        if(!confirm('Remove this facility logo?'))return;
        await api('/facilities/'+f.id+'/logo','DELETE'); branding=await api('/branding'); await manageLogo(f);
    }));
    root.append(button('Done',async()=>{modal.close();await view(page);},'primary'));
}
async function managePhotos(r) {
    const photos=await api('/rooms/'+r.id+'/photos'); const root=open('Room gallery');
    root.insertAdjacentHTML('beforeend',`<h3>${esc(r.name)}</h3><p>Upload up to six photos of the actual room. Images are stored in the database.</p><div class="photo-manager-grid"></div>`);
    const grid=root.querySelector('.photo-manager-grid');
    for(const photo of photos){
        const card=document.createElement('article'); card.className='card';
        card.innerHTML=`<img class="managed-photo" src="/api/rooms/${r.id}/photos/${photo.id}" alt="${esc(photo.caption||'Room photo')}" loading="lazy"><p>${esc(photo.caption||'Room photo')}</p>`;
        card.append(button('Delete photo',async()=>{
            if(!confirm('Remove this image from the gallery?'))return;
            await api('/rooms/'+r.id+'/photos/'+photo.id,'DELETE');await managePhotos(r);
        }));grid.append(card);
    }
    if(!photos.length)grid.textContent='No custom photos. The illustrative gallery is used instead.';
    if(photos.length<6)uploadForm(root,async payload=>{await api('/rooms/'+r.id+'/photos','POST',payload);await managePhotos(r);},true);
    root.append(button('Done',async()=>{modal.close();await view(page);},'primary'));
}
function reportIssue(e,r,back) {
    const root=open('Report equipment issue');
    root.insertAdjacentHTML('beforeend',`<div class="card"><strong>${esc(e.name)}</strong><p>${esc(e.inventory_no)} · ${esc(r.name)}</p><p>Facility management will receive an in-app notification. Reporting does not automatically disable equipment.</p></div>`);
    form(root,`<label>Describe the problem<textarea name="description" rows="4" maxlength="2000" required placeholder="What is not working?"></textarea></label>${select('priority','Priority',[['normal','Normal'],['low','Low'],['urgent','Urgent']])}`,async b=>{
        await api('/equipment/'+e.id+'/report','POST',b);modal.close();await refreshNotifications();await view('maintenance');
    },'Submit report');
    root.append(button('Back',async()=>{modal.close();await back();}));
}
async function showMaintenance() {
    app.innerHTML='<h1>Maintenance</h1><p>Track equipment issues and their resolution.</p><div id="maintenance-stats" class="grid"></div><div class="filters"><input id="issue-search" placeholder="Search room, device or inventory number"><select id="issue-filter"><option value="">All reports</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option></select></div><div id="issue-list"></div>';
    const issues=await api('/maintenance');if(page!=='maintenance')return;
    const statusLabels={open:'Open',in_progress:'In progress',resolved:'Resolved',dismissed:'Dismissed'};
    for(const key of Object.keys(statusLabels)){
        const tile=button('',()=>{$('#issue-filter').value=key;draw();},'card kpi dashboard-link');
        tile.innerHTML=`<span>${statusLabels[key]}</span><strong class="metric">${issues.filter(i=>i.status===key).length}</strong>`;$('#maintenance-stats').append(tile);
    }
    function draw(){
        const search=$('#issue-search').value.toLowerCase(),status=$('#issue-filter').value,list=$('#issue-list');list.replaceChildren();
        for(const issue of issues.filter(i=>(!status||i.status===status)&&`${i.equipment_name} ${i.room_name} ${i.inventory_no} ${i.facility} ${i.description}`.toLowerCase().includes(search))){
            const row=document.createElement('article');row.className='card issue-card';
            row.innerHTML=`<div class="line"><div><small>${esc(issue.facility)} · ${esc(issue.room_name)}</small><h3>${esc(issue.equipment_name)} <small>#${issue.id}</small></h3><p>${esc(issue.inventory_no)} · ${esc(issue.priority)} priority</p></div><span class="issue-status ${esc(issue.status)}">${esc(statusLabels[issue.status])}</span></div><p class="issue-description">${esc(issue.description)}</p><small>Reported by ${esc(issue.reporter_name)} · ${esc(fmt(issue.created_at))}</small>${issue.resolution?`<p><strong>Resolution:</strong> ${esc(issue.resolution)}</p>`:''}`;
            if(can(issue.facility_id))row.append(button('Update report',()=>{
                const editor=form(open('Update maintenance report'),select('status','Status',Object.entries(statusLabels))+'<label>Resolution / note<textarea name="resolution" rows="4" maxlength="2000"></textarea></label>',async b=>{
                    await api('/maintenance/'+issue.id,'PATCH',b);modal.close();await view('maintenance');await refreshNotifications();
                });editor.elements.status.value=issue.status;editor.elements.resolution.value=issue.resolution;
            },'primary'));
            list.append(row);
        }
        if(!list.children.length)list.textContent='No matching reports.';
    }
    $('#issue-search').oninput=draw;$('#issue-filter').onchange=draw;draw();
}
async function showAudit() {
    app.innerHTML='<h1>Activity log</h1><p>Latest 300 successful recorded management operations. Passwords and request contents are never logged.</p><div class="filters"><input id="audit-search" placeholder="Search user, action or resource"><select id="audit-filter"><option value="">All actions</option><option>POST</option><option>PATCH</option><option>PUT</option><option>DELETE</option></select></div><div class="card inventory-table-wrap"><table><thead><tr><th>Date and time</th><th>User</th><th>Action</th><th>Resource</th></tr></thead><tbody id="audit-list"></tbody></table></div>';
    const events=await api('/audit');if(page!=='audit')return;
    function draw(){const query=$('#audit-search').value.toLowerCase(),action=$('#audit-filter').value;const filtered=events.filter(e=>(!action||e.action===action)&&`${e.actor_name} ${e.actor_role} ${e.action} ${e.target}`.toLowerCase().includes(query));$('#audit-list').innerHTML=filtered.map(e=>`<tr><td>${esc(fmt(e.created_at))}</td><td><strong>${esc(e.actor_name)}</strong><br><small>${esc(labels[e.actor_role]||e.actor_role)}</small></td><td>${esc(e.action)}</td><td>${esc(e.target)}</td></tr>`).join('')||'<tr><td colspan="4">No recorded activities.</td></tr>';}
    $('#audit-search').oninput=draw;$('#audit-filter').onchange=draw;draw();
}
