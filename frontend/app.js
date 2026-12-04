import { renderCalendar } from './calendar.js';
const $ = s => document.querySelector(s),
    app = $('#app'),
    modal = $('#modal');
let me,
    rooms = [],
    facilities = [],
    page = 'rooms';
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({

    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[c]));
const labels = {

    admin: 'Admin globalny',
    manager: 'Kierownik',
    employee: 'Pracownik',
    outsider: 'Outsider',
    free: 'Wolna',
    waiting: 'Oczekuje na check-in',
    occupied: 'Zajęta',
    disabled: 'Niedostępna',
    booked: 'Zarezerwowana',
    checked_in: 'Potwierdzona',
    expired: 'Nieobecność',
    completed: 'Zakończona',
    cancelled: 'Anulowana',
    available: 'Dostępny',
    broken: 'Uszkodzony',
    service: 'Serwis',
    retired: 'Wycofany',
    in_use: 'W użyciu',
    ordered: 'Zamówione',
    accepted: 'Przyjęte',
    done: 'Zrealizowane'
};
const tag = s => `<span class="tag ${esc(s)}">${esc(labels[s] || s)}</span>`;
const fmt = x => new Date(x).toLocaleString('pl-PL');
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
const roomSpecs = () => field('area_m2', 'Powierzchnia (m²)', 'number') + field('ceiling_m', 'Wysokość sufitu (m)', 'number') + field('floor_label', 'Piętro') + field('room_type', 'Rodzaj sali') + field('amenities', 'Udogodnienia').replace('required', '');
const specs = r => `<div class="room-specs"><div><small>Pojemność</small><strong>${esc(r.capacity)} osób</strong></div><div><small>Powierzchnia</small><strong>${esc(r.area_m2 ?? '—')} m²</strong></div><div><small>Wysokość</small><strong>${esc(r.ceiling_m ?? '—')} m</strong></div><div><small>Piętro</small><strong>${esc(r.floor_label || '—')}</strong></div></div><div class="amenities">${(r.amenities || '').split(',').filter(Boolean).map(a => `<span>${esc(a.trim())}</span>`).join('')}</div>`;
const icons = {dashboard:'home',calendar:'calendar',rooms:'grid',reservations:'check',equipment:'monitor',orders:'layers',admin:'settings'};
const paths = {home:'M3 10 12 3 21 10 V21 H15 V14 H9 V21 H3 Z',calendar:'M4 5H20V21H4Z M4 10H20 M8 3V7 M16 3V7',grid:'M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M14 14H21V21H14Z',check:'M4 5H20V21H4Z M4 10H20 M8 15L11 18 16 13',monitor:'M3 4H21V17H3Z M12 17V21 M7 21H17',layers:'M12 3L22 8 12 13 2 8Z M2 12L12 17 22 12 M2 16L12 21 22 16',settings:'M12 3V6 M12 18V21 M3 12H6 M18 12H21 M5 5L7 7 M17 17L19 19 M19 5L17 7 M7 17L5 19 M12 7A5 5 0 1 0 12 17A5 5 0 1 0 12 7',building:'M4 21V5H15V21 M15 10H20V21 M2 21H22 M8 9H11 M8 13H11 M8 17H11'};
const icon = name => `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.grid}"/></svg>`;
const select = (n, l, opts) => `<label>${l}<select name="${n}" required>${opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select></label>`;
const facilityField = () => select('facility_id', 'Placówka', facilities.filter(f => can(f.id)).map(f => [f.id, f.name]));
const roomField = () => select('room_id', 'Sala', rooms.filter(r => can(r.facility_id)).map(r => [r.id, r.name]));
const times = () => field('start_at', 'Początek', 'datetime-local') + field('end_at', 'Koniec', 'datetime-local');
function form(root, html, action, text = 'Zapisz') {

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
function login(register = false) {

    $('#sidebar').hidden = true;
    $('#identity').textContent = '';
    app.innerHTML = `<div class="login"><h1>◈ E-Konferent</h1><p>Twoja przestrzeń. Twój harmonogram.</p><h2>${register ? 'Załóż konto' : 'Zaloguj się'}</h2><div id="auth"></div></div>`;
    let root = $('#auth');
    form(root, (register ? field('name', 'Imię i nazwisko') : '') + field('email', 'E-mail', 'email') + field('password', 'Hasło', 'password'), async (b) => {

        if (register) {


            await api('/register', 'POST', b);

            login();

            notice('Konto utworzone. Zaloguj się.');

        }
        else {


            me = await api('/login', 'POST', b);

            await boot();

        }
    }, register ? 'Zarejestruj' : 'Zaloguj');
    root.append(button(register ? 'Wróć do logowania' : 'Konto zewnętrzne', () => login(!register)));
}
async function boot() {

    $('#sidebar').hidden = false;
    $('#identity').textContent = me.name + ' / ' + labels[me.role];
    let items = [['dashboard', 'Pulpit'], ['calendar', 'Kalendarz'], ['rooms', 'Sale i grafik'], ['reservations', 'Rezerwacje'], ['equipment', 'Sprzęt'], ['orders', 'Usługi i zamówienia']];
    if (manager())
        items.push(['admin', 'Zarządzanie']);
    $('#nav').replaceChildren(...items.map(([id, n]) => {
        const b = button(n, () => view(id), '');
        b.dataset.page = id;
        b.innerHTML = icon(icons[id]) + `<span>${esc(n)}</span>`;
        return b;
    }));
    await view('dashboard');
}
$('#logout').onclick = run(async () => {

    await api('/logout', 'POST');
    me = null;
    login();
});
async function view(id) {

    page = id;
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('active', b.dataset.page === id));
    [rooms, facilities] = await Promise.all([api('/rooms'), api('/facilities')]);
    app.innerHTML = '';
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
    if (id === 'admin')
        await showAdmin();
}
function showRooms() {

    app.innerHTML = `<p>PRZESTRZENIE / DOSTĘPNOŚĆ</p><h1>Sale i harmonogram</h1><p>Znajdź przestrzeń na następne spotkanie.</p><div class="grid">${[['Wszystkie sale', rooms.length], ['Wolne', rooms.filter(r => r.status === 'free').length], ['Zajęte lub oczekujące', rooms.filter(r => ['waiting', 'occupied'].includes(r.status)).length]].map(([n, v]) => `<div class="card"><p>${n}</p><div class="metric">${v}</div></div>`).join('')}</div><div class="filters"><input id="search" placeholder="Szukaj sali lub placówki"><select id="statusFilter"><option value="">Wszystkie statusy</option><option value="free">Wolne</option><option value="occupied">Zajęte</option><option value="waiting">Oczekujące</option><option value="disabled">Niedostępne</option></select><input id="minCapacity" type="number" min="1" placeholder="Min. liczba osób"></div><div class="grid" id="roomlist"></div>`;
    function draw() {

        let list = $('#roomlist');
        list.replaceChildren();
        for (let r of rooms.filter(r => (r.name + ' ' + r.facility).toLowerCase().includes($('#search').value.toLowerCase()) && (!$('#statusFilter').value || r.status === $('#statusFilter').value) && r.capacity >= Number($('#minCapacity').value || 0))) {


            let c = document.createElement('article');

            c.className = 'card';

            c.innerHTML = `<div class="room-cover">${icon("building")}${tag(r.status)}</div><div class="room-type">${esc(r.room_type)}</div><h3>${esc(r.name)}</h3><p>${esc(r.facility)}</p>${specs(r)}<details class="equipment-preview booking-fold"><summary>Sprawne wyposażenie</summary><ul>${(r.equipment_summary || []).map(e => `<li>${esc(e.name)} <b>× ${esc(e.quantity)}</b></li>`).join('') || '<li>Brak zarejestrowanego sprzętu</li>'}</ul></details><p>${esc(r.description)}</p><div class="actions"></div>`;

            c.lastChild.append(button('Grafik i rezerwacja', () => roomDetail(r), 'primary'));

            if (can(r.facility_id))
                c.lastChild.append(button('Edytuj', () => {

                    let root = open('Edytuj salę');
                    let ff = form(root, field('name', 'Nazwa') + field('capacity', 'Pojemność', 'number') + roomSpecs() + field('description', 'Opis') + field('public', 'Publiczna', 'checkbox'), async (b) => {

                        await api('/rooms/' + r.id, 'PATCH', b);
                        modal.close();
                        await view(page);
                    });
                    for (let k of ['name', 'capacity', 'description', 'area_m2', 'ceiling_m', 'floor_label', 'room_type', 'amenities'])
                        ff.elements[k].value = r[k] ?? '';
                    ff.elements.public.checked = r.public;
                }), button(r.enabled ? 'Wyłącz' : 'Włącz', async () => {

                    await api('/rooms/' + r.id, 'PATCH', {

                        enabled: !r.enabled
                    });
                    await view(page);
                }));

            list.append(c);

        }
    }
    $('#search').oninput = draw;
    $('#statusFilter').onchange = draw;
    $('#minCapacity').oninput = draw;
    draw();
}
// Ilustracje poglądowe, nie fotografie rzeczywistych pomieszczeń.
function roomGallery(r) {
    const large = /aula|bankiet|targow|widowisk/i.test(r.room_type);
    const lab = /laboratorium|szkoleniow|wykładow/i.test(r.room_type);
    const type = large ? 'auditorium' : lab ? 'classroom' : 'meeting';
    const pictures = [
        ['assets/gallery/' + type + '.svg', 'Wizualizacja wnętrza'],
        ['assets/gallery/' + type + '-plan.svg', 'Schemat ustawienia'],
        ['assets/conference.webp', 'Inspiracja konferencyjna']
    ];
    return `<section class="room-gallery" aria-label="Galeria poglądowa">
        <img class="gallery-main" src="${pictures[0][0]}" alt="${pictures[0][1]}" loading="lazy">
        <div class="gallery-thumbs">${pictures.map(([src, label], i) => `
            <button type="button" class="gallery-thumb" data-src="${src}" data-label="${label}" aria-pressed="${i === 0}">
                <img src="${src}" alt="" loading="lazy"><span>${label}</span>
            </button>`).join('')}</div>
        <small>Materiały poglądowe · nie przedstawiają rzeczywistej sali.</small>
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
const money = value => new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(value);
async function roomDetail(r) {
    const root = open(r.name);
    root.innerHTML += '<p>Ładowanie szczegółów…</p>';
    const [schedule, equipment, services] = await Promise.all([
        api('/rooms/' + r.id + '/schedule'),
        api('/rooms/' + r.id + '/equipment'),
        api('/rooms/' + r.id + '/services')
    ]);
    root.innerHTML = `<h2>${esc(r.name)}</h2>
        <p class="muted">${esc(r.facility)} · ${esc(r.room_type)}</p>
        ${roomGallery(r)}${specs(r)}<p>${esc(r.description)}</p>
        <details class="booking-fold"><summary>Grafik przyszłych rezerwacji <span>${schedule.length}</span></summary>
            <div class="fold-content">${schedule.map(x => `<div class="line"><span>${esc(x.title)}<br>${fmt(x.start_at)} – ${fmt(x.end_at)}</span>${tag(x.status)}</div>`).join('') || '<p>Brak rezerwacji</p>'}</div>
        </details>
        <details class="booking-fold"><summary>Wyposażenie sali <span>${equipment.length} szt.</span></summary>
            <div class="fold-content"><input class="equipment-search" placeholder="Szukaj sprzętu lub numeru" aria-label="Szukaj sprzętu">
            <div class="equipment-scroll">${equipment.map(e => `<div class="line equipment-item"><span>${esc(e.name)}<small>${esc(e.inventory_no)}</small></span>${tag(e.current_status)}</div>`).join('') || '<p>Brak sprzętu</p>'}</div></div>
        </details>`;
    bindGallery(root);
    const search = root.querySelector('.equipment-search');
    search.oninput = () => {
        const term = search.value.toLowerCase();
        root.querySelectorAll('.equipment-item').forEach(item => {
            item.hidden = !item.textContent.toLowerCase().includes(term);
        });
    };
    if (!r.enabled) return;
    const serviceHtml = `<section class="booking-services"><h3>Usługi dodatkowe</h3>
        <p>Opcjonalnie wybierz usługi placówki i podaj ilość zgodnie z jednostką w nazwie.</p>
        ${services.map(s => `<div class="service-choice" data-id="${esc(s.id)}" data-price="${esc(s.price)}">
            <label><input type="checkbox" class="service-select"><span>${esc(s.name)}<small>${money(Number(s.price))} / jednostka</small></span></label>
            <label class="service-quantity">Ilość<input type="number" min="1" max="100000" step="1" value="1" disabled aria-label="Ilość ${esc(s.name)}"></label>
        </div>`).join('') || '<p>Brak usług w tej placówce.</p>'}
        <div class="booking-total"><span>Łącznie za usługi</span><strong>0,00 zł</strong></div>
        <small>Kwota dotyczy wyłącznie usług dodatkowych. Cena zostanie ustalona przez serwer przy zapisie.</small></section>`;
    const reservationForm = form(root,
        '<h3>Rezerwacja sali</h3>' + field('title', 'Cel rezerwacji') + field('attendees', 'Liczba uczestników', 'number') + times() + serviceHtml,
        async b => {
            delete b[''];
            const selected = [...reservationForm.querySelectorAll('.service-choice')]
                .filter(row => row.querySelector('.service-select').checked)
                .map(row => ({service_id: Number(row.dataset.id), quantity: Number(row.querySelector('input[type=number]').value)}));
            const submit = reservationForm.querySelector('button[type=submit], button:not([type])');
            submit.disabled = true;
            try {
                await api('/reservations', 'POST', {...b, room_id: r.id, services: selected});
                modal.close();
                await view('reservations');
            } finally {
                submit.disabled = false;
            }
        }, 'Zarezerwuj salę');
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
        reservationForm.querySelector('.booking-total strong').textContent = money(total);
    };
    reservationForm.addEventListener('input', updateTotal);
    reservationForm.addEventListener('change', updateTotal);
    updateTotal();
}
async function showReservations() {

    let data = await api('/reservations');
    app.innerHTML = '<h1>Rezerwacje sal</h1><p>Potwierdź obecność w pierwszych 15 minutach od rozpoczęcia.</p>';
    for (let r of data) {


        let c = document.createElement('div');

        c.className = 'card';

        c.innerHTML = `<div class="line"><div><h3>${esc(r.title)} · ${esc(r.room)}</h3>${fmt(r.start_at)} – ${fmt(r.end_at)}</div>${tag(r.status)}</div><div class="actions"></div>`;

        if (['booked', 'checked_in'].includes(r.status)) {


            if (r.status === 'booked')
                c.lastChild.append(button('Check-in', async () => {

                    await api('/reservations/' + r.id + '/checkin', 'POST');
                    await view(page);
                }, 'primary'));

            c.lastChild.append(button('Anuluj', async () => {

                if (confirm('Anulować rezerwację?')) {


                    await api('/reservations/' + r.id + '/cancel', 'POST');

                    await view(page);

                }
            }), button('Zamów usługę', async () => {

                let s = await api('/rooms/' + r.room_id + '/services'),
                    root = open('Zamów usługę');
                if (!s.length) {


                    root.innerHTML += '<p>Brak dostępnych usług</p>';

                    return;

                }
                form(root, select('service_id', 'Usługa', s.map(x => [x.id, x.name + ' · ' + x.price + ' zł'])) + field('quantity', 'Ilość', 'number'), async (b) => {

                    await api('/reservations/' + r.id + '/services', 'POST', b);
                    modal.close();
                    await view('orders');
                });
            }));

        }

        app.append(c);

    }
    if (!data.length)
        app.innerHTML += '<p>Nie masz jeszcze rezerwacji.</p>';
}
async function showEquipment() {

    app.innerHTML = '<h1>Ewidencja sprzętu</h1><p>Urządzenia, numery inwentarzowe i wypożyczenia.</p>';
    let grid = document.createElement('div');
    grid.className = 'grid';
    app.append(grid);
    for (let r of rooms) {


        for (let e of await api('/rooms/' + r.id + '/equipment')) {


            let c = document.createElement('div');

            c.className = 'card';

            c.innerHTML = `${tag(e.current_status)}<h3>${esc(e.name)}</h3><p>${esc(e.inventory_no)} · ${esc(r.name)}</p><div class="actions"></div>`;

            if (e.mobile && e.status === 'available' && r.enabled)
                c.lastChild.append(button('Wypożycz', () => {

                    let root = open(e.name);
                    form(root, times(), async (b) => {

                        await api('/equipment/' + e.id + '/book', 'POST', b);
                        modal.close();
                        await view(page);
                    });
                }));

            if (can(r.facility_id))
                c.lastChild.append(button('Zmień status', () => form(open(e.name), select('status', 'Stan', ['available', 'broken', 'service', 'retired'].map(s => [s, labels[s]])), async (b) => {

                    await api('/equipment/' + e.id, 'PATCH', b);
                    modal.close();
                    await view(page);
                })));

            grid.append(c);

        }

    }
    app.insertAdjacentHTML('beforeend', '<h2>Wypożyczenia</h2>');
    for (let b of await api('/equipment-bookings')) {


        let c = document.createElement('div');

        c.className = 'line';

        c.innerHTML = `<span>${esc(b.name)} · ${fmt(b.start_at)} – ${fmt(b.end_at)}</span>${tag(b.status)}`;

        if (b.status === 'booked')
            c.append(button('Anuluj', async () => {

                await api('/equipment-bookings/' + b.id + '/cancel', 'POST');
                await view(page);
            }));

        app.append(c);

    }
}
async function showOrders() {

    app.innerHTML = '<h1>Usługi i zamówienia</h1><p>Catering, backstage i usługi techniczne zamawiasz przy rezerwacji.</p>';
    for (let o of await api('/orders')) {


        let c = document.createElement('div');

        c.className = 'card';

        c.innerHTML = `<div class="line"><div><h3>${esc(o.name)}</h3>${esc(o.title)} · ${o.quantity} × ${o.unit_price} zł</div>${tag(o.status)}</div>`;

        if (manager())
            c.append(button('Zmień status', () => form(open(o.name), select('status', 'Status', ['ordered', 'accepted', 'done', 'cancelled'].map(s => [s, labels[s]])), async (b) => {

                await api('/orders/' + o.id, 'PATCH', b);
                modal.close();
                await view(page);
            })));

        app.append(c);

    }
}
async function showAdmin() {

    app.innerHTML = '<h1>Zarządzanie placówką</h1><p>Konfiguracja zasobów i kont.</p><div class="actions" id="tools"></div><h2>Placówki</h2>' + facilities.filter(f => can(f.id)).map(f => `<div class="line">${esc(f.name)} <span>${esc(f.address)}</span></div>`).join('') + '<h2>Użytkownicy</h2>';
    let tools = $('#tools');
    let actions = [['Dodaj salę', '/rooms', facilityField() + field('name', 'Nazwa sali') + field('capacity', 'Pojemność', 'number') + roomSpecs() + field('description', 'Opis') + field('public', 'Publiczna', 'checkbox')], ['Dodaj sprzęt', '/equipment', roomField() + field('name', 'Nazwa') + field('inventory_no', 'Numer ewidencyjny') + field('mobile', 'Mobilny', 'checkbox')], ['Dodaj usługę', '/services', facilityField() + field('name', 'Nazwa usługi') + field('price', 'Cena PLN', 'number')], ['Dodaj użytkownika', '/users', facilityField() + field('name', 'Imię i nazwisko') + field('email', 'E-mail', 'email') + field('password', 'Hasło', 'password') + select('role', 'Rola', me.role === 'admin' ? [['manager', 'Kierownik'], ['employee', 'Pracownik']] : [['employee', 'Pracownik']])]];
    if (me.role === 'admin')
        actions.unshift(['Dodaj placówkę', '/facilities', field('name', 'Nazwa') + field('address', 'Adres')]);
    for (let [n, path, fields] of actions)
        tools.append(button(n, () => form(open(n), fields, async (b) => {

            await api(path, 'POST', b);
            modal.close();
            await view(page);
        }), 'primary'));
    for (let u of await api('/users'))
        app.insertAdjacentHTML('beforeend', `<div class="line"><span>${esc(u.name)} · ${esc(u.email)}</span>${esc(labels[u.role])}</div>`);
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
    const metrics = [['calendar','Rezerwacje dziś',dayBookings.length,'Dzisiejszy harmonogram'],['grid','Wolne sale teraz',`${free} / ${rooms.length}`,'Dostępne w tym momencie'],['check','Aktywne rezerwacje',upcoming.filter(x => x.status === 'checked_in').length,'Potwierdzona obecność'],['building','Placówki',facilities.length,'Dostępne lokalizacje']];
    app.innerHTML = `<div class="hero"><div class="hero-content"><small>TWÓJ WORKSPACE</small><h1>Witaj, <span>${esc(me.name)}</span></h1><p>Zarządzaj salami, rezerwacjami i zasobami w jednym miejscu.</p><div class="actions" id="quick"></div></div></div>
    <div class="dashboard-metrics">${metrics.map(([i,n,v,d],index)=>`<article class="card kpi kpi-${index}"><div class="kpi-icon">${icon(i)}</div><div><strong>${n}</strong><div class="metric">${v}</div><small>${d}</small></div></article>`).join('')}</div>
    <div class="dashboard-panels">
      <article class="card panel chart-panel"><h3>${icon('calendar')} Grafik tygodniowy</h3><p>Rezerwacje widoczne na Twoim koncie</p><div class="bars">${days.map((n,i)=>`<div class="bar-col"><strong>${n}</strong><div class="bar-track"><div class="bar bar-${i}" data-height="${Math.round(n/max*100)}"></div></div><small>${['Pn','Wt','Śr','Cz','Pt','Sb','Nd'][i]}</small></div>`).join('')}</div></article>
      <article class="card panel"><h3>${icon('grid')} Dostępność sal</h3><p>Status w czasie bieżącym</p><div class="donut-wrap"><svg viewBox="0 0 120 120" class="donut"><circle cx="60" cy="60" r="47" fill="none" stroke="#dce4ef" stroke-width="15"/><circle cx="60" cy="60" r="47" fill="none" stroke="#438eff" stroke-width="15" pathLength="100" stroke-dasharray="${percent} 100" transform="rotate(-90 60 60)"/><circle cx="60" cy="60" r="47" fill="none" stroke="#1646aa" stroke-width="15" pathLength="100" stroke-dasharray="${busyPercent} 100" stroke-dashoffset="${-percent}" transform="rotate(-90 60 60)"/><text x="60" y="60" text-anchor="middle" class="donut-number">${rooms.length}</text><text x="60" y="76" text-anchor="middle" class="donut-label">sal łącznie</text></svg><div class="legend"><span>● Wolne <b>${free}</b></span><span>● Zajęte / check-in <b>${busy}</b></span><span>● Niedostępne <b>${unavailable}</b></span></div></div></article>
      <article class="card panel"><h3>${icon('layers')} Sprzęt i zasoby</h3><p>Stan techniczny wyposażenia</p><div class="resource good">Sprawny <b>${count('available')}</b></div><div class="resource warn">Wymaga uwagi <b>${count('broken')+count('service')}</b></div><div class="resource neutral">Wycofany <b>${count('retired')}</b></div></article>
      <article class="card panel"><h3>${icon('calendar')} Nadchodzące wydarzenia</h3>${upcoming.slice(0,3).map(x=>`<div class="event-preview"><div class="date-tile">${new Date(x.start_at).getDate()}<small>${new Date(x.start_at).toLocaleDateString('pl-PL',{month:'short'})}</small></div><div><strong>${esc(x.title)}</strong><small>${esc(x.room)} · ${fmt(x.start_at)}</small></div></div>`).join('') || '<p class="empty">Brak wydarzeń. Zarezerwuj pierwszą salę.</p>'}</article>
    </div><article class="card panel"><div class="line table-heading"><h3>${icon('check')} Najbliższe rezerwacje</h3><div id="all-bookings"></div></div><div class="table-scroll"><table class="premium-table"><thead><tr><th>Data i godzina</th><th>Sala</th><th>Wydarzenie</th><th>Rezerwujący</th><th>Uczestnicy</th><th>Status</th></tr></thead><tbody>${upcoming.slice(0,8).map(x=>`<tr><td>${fmt(x.start_at)}</td><td>${esc(x.room)}</td><td>${esc(x.title)}</td><td>${esc(x.booker)}</td><td>${esc(x.attendees ?? '—')}</td><td>${tag(x.status)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nie ma jeszcze nadchodzących rezerwacji.</td></tr>'}</tbody></table></div></article>`;
    document.querySelectorAll('.bar').forEach(el => { el.style.height = el.dataset.height + '%'; });
    $('#quick').append(button('Zarezerwuj salę', () => view('rooms'), 'primary'), button('Otwórz kalendarz', () => view('calendar')));
    $('#all-bookings').append(button('Wszystkie rezerwacje →', () => view('reservations')));
}

try {


    me = await api('/me');

    await boot();

}
catch {


    login();

}
setInterval(() => {

    if (me && page === 'rooms' && !modal.open && !$('#search')?.value && !$('#statusFilter')?.value && !$('#minCapacity')?.value && !document.activeElement?.matches('input,select'))
        run(() => view('rooms'))();
}, 30000);
