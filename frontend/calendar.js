export async function renderCalendar({ app, api, rooms, esc, button, tag, fmt }) {

    let anchor = new Date();
    anchor.setHours(0, 0, 0, 0);
    anchor.setDate(anchor.getDate() - (anchor.getDay() + 6) % 7);
    let selected = '';
    app.innerHTML = '<h1>Kalendarz tygodniowy</h1><p>Harmonogram sal i wydarzeń</p><div class="calendar-tools" id="caltools"></div><div id="week"></div>';
    const tools = document.querySelector('#caltools'),
        week = document.querySelector('#week');
    let filter = document.createElement('select');
    filter.innerHTML = '<option value="">Wszystkie sale</option>' + rooms.map(r => `<option value="${r.id}">${esc(r.name)} · ${esc(r.facility)}</option>`).join('');
    filter.onchange = () => {

        selected = filter.value;
        draw().catch(e => week.textContent = e.message);
    };
    tools.append(button('← Poprzedni', async () => {

        anchor.setDate(anchor.getDate() - 7);
        await draw();
    }), button('Następny →', async () => {

        anchor.setDate(anchor.getDate() + 7);
        await draw();
    }), filter);
    async function draw() {

        let days = Array.from({

            length: 8
        }, (_, i) => {

            let d = new Date(anchor);
            d.setDate(d.getDate() + i);
            return d;
        });
        let data = await api('/calendar?start=' + encodeURIComponent(days[0].toISOString()) + '&end=' + encodeURIComponent(days[7].toISOString()));
        week.innerHTML = `<h2>${days[0].toLocaleDateString('pl-PL')} – ${days[6].toLocaleDateString('pl-PL')}</h2><div class="week-grid">${days.slice(0, 7).map((d, i) => `<section class="day"><h3>${d.toLocaleDateString('pl-PL', {

            weekday: 'short',
            day: 'numeric',
            month: 'numeric'
        })}</h3>${data.filter(x => (!selected || String(x.room_id) === selected) && new Date(x.start_at) < days[i + 1] && new Date(x.end_at) > d).map(x => `<article class="event"><strong>${esc(x.title)}</strong><small>${esc(x.room)}</small><small>${fmt(x.start_at)} – ${fmt(x.end_at)}</small>${tag(x.status)}</article>`).join('') || '<p class="muted">Brak wydarzeń</p>'}</section>`).join('')}</div>`;
    }
    await draw();
}
