// Флигель — интерфейс администратора (раздел «сегодня»). ES-модуль без сборки.
import { autoRefresh, jumpToBooking, scopeSeg } from './app.js';
import { bookingDrawer } from './booking.js';
import { MONTHS_NOM, SOURCE, WD, addDays, api, can, fmtDate, fmtMoney, fmtShort, h, icon, letterhead, pad, parseISO, qs, state, toast, todayISO } from './core.js';
import { plural, count, dateRange, skeleton } from './ui.js';

// ---------- сегодня ----------
export async function viewToday(main) {
  let day = todayISO();
  let lastData = null;
  let requestId = 0;
  let selected = 'in';
  const scope = { value: 'current' };
  const content = h('div', { class: 'today-content' });
  const title = h('h1');
  const dateLabel = h('span');
  const dateInput = h('input', { type: 'date', lang: 'ru', 'aria-label': 'Дата экрана «Сегодня»',
    onchange: () => selectDate(dateInput.value || todayISO()) });
  const dateField = h('label', { class: 'today-date-field' }, dateLabel, icon('down'), dateInput);
  const reset = h('button', { class: 'day-reset', onclick: () => selectDate(todayISO()) }, 'Сегодня');
  const week = h('div', { class: 'day-week', role: 'group', 'aria-label': 'Дни недели' });
  const print = h('button', { class: 'btn print-day', onclick: () => lastData && printDaySheet(day, lastData) }, icon('print'), 'Печать');
  const segment = scopeSeg(scope, () => {
    const select = main.parentElement.querySelector('.property-select');
    if (select) {
      select.value = scope.value === 'all' ? 'all' : state.propertyId;
      select.parentElement.querySelector('span').textContent = select.selectedOptions[0].text;
    }
    load(true);
  });
  main.classList.add('daily');
  main.append(h('div', { class: 'page-head today-head' },
    h('div', { class: 'day-title' }, title, h('div', { class: 'day-subtitle' }, dateField, reset)),
    segment, print,
    can('manager') ? h('button', { class: 'btn primary mobile-new-book', onclick: () =>
      bookingDrawer({ check_in: day, check_out: addDays(day, 1) }, load) }, icon('plus'), 'Новая бронь') : null),
  h('div', { class: 'day-strip' },
    h('button', { class: 'step-day', 'aria-label': 'Предыдущий день', onclick: () => selectDate(addDays(day, -1)) }, icon('left')),
    week,
    h('button', { class: 'step-day', 'aria-label': 'Следующий день', onclick: () => selectDate(addDays(day, 1)) }, icon('right'))), content);

  function selectDate(value) {
    day = value;
    const today = todayISO();
    const d = parseISO(day);
    const year = d.getFullYear() === parseISO(today).getFullYear() ? '' : ' ' + d.getFullYear();
    title.textContent = day === today ? 'Сегодня' : day === addDays(today, 1) ? 'Завтра' : day === addDays(today, -1) ? 'Вчера' : 'Сводка дня';
    dateInput.value = day;
    dateLabel.textContent = `${fmtDate(day)}${year}, ${WD[d.getDay()].toLowerCase()}`;
    reset.hidden = day === today;
    const monday = addDays(day, -(d.getDay() + 6) % 7);
    const restoreFocus = week.contains(document.activeElement);
    week.replaceChildren(...Array.from({ length: 7 }, (_, i) => {
      const iso = addDays(monday, i);
      const date = parseISO(iso);
      const wd = WD[date.getDay()];
      return h('button', { class: 'week-day', 'aria-label': `${wd}, ${fmtDate(iso)}`, 'aria-current': iso === today ? 'date' : null,
        'aria-pressed': String(iso === day), onclick: () => selectDate(iso) }, h('small', {}, wd), h('b', {}, date.getDate()));
    }));
    if (restoreFocus) week.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
    load(true);
  }

  // Свайп листает неделю, сохраняя выбранный день недели.
  let start;
  week.addEventListener('pointerdown', (e) => { if (e.isPrimary && e.pointerType === 'touch') start = [e.clientX, e.clientY]; });
  week.addEventListener('pointercancel', () => { start = null; });
  week.addEventListener('pointerup', (e) => {
    if (!start) return;
    const dx = e.clientX - start[0], dy = e.clientY - start[1];
    start = null;
    if (Math.abs(dx) > Math.max(45, 2 * Math.abs(dy))) selectDate(addDays(day, dx < 0 ? 7 : -7));
  });

  const cleaningControl = (b) => {
    const clean = b.room_cleaned_on?.slice(0, 10) === day;
    return h('button', {
      class: 'clean-toggle', 'aria-pressed': String(!!clean), title: clean ? 'Снять отметку об уборке' : 'Отметить номер убранным',
      onclick: async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        try { await api('POST', `/api/rooms/${b.room_id}/cleaned`, { cleaned: !clean }); await load(); }
        catch (ex) { toast(ex.message, true); }
        finally { button.disabled = false; }
      },
    }, clean ? '✓ Номер убран' : 'Отметить уборку');
  };

  function stayRow(b, kind) {
    const due = Number(b.total_price) - Number(b.paid_amount);
    const guest = b.guest_name || `Гость · ${SOURCE[b.source]}`;
    const notes = kind === 'in' ? [b.form_arrival && `К ${b.form_arrival}`, b.form_car && `Авто ${b.form_car}`, b.form_wishes && 'Есть пожелания'].filter(Boolean) : [];
    return h('div', { class: 'stay-row' },
      h('button', { class: 'stay-open', onclick: () => b.property_id && b.property_id !== state.propertyId ? jumpToBooking(b) : bookingDrawer(b, load) },
        h('span', { class: 'room-label' }, b.room_name),
        h('span', { class: 'stay-info' },
          h('strong', {}, guest),
          scope.value === 'all' ? h('span', {}, b.property_name) : null,
          h('span', {}, `${dateRange(b.check_in, b.check_out)} · ${count(b.guests_count, 'guest')}`),
          notes.length ? h('span', { class: 'arrival-note' }, notes.join(' · ')) : null,
          h('span', { class: 'stay-status' }, SOURCE[b.source],
            b.status === 'pending' ? h('span', {}, 'Заявка') : null,
            kind !== 'staying' && due > 0 && can('manager') ? h('span', {}, `Доплата ${fmtMoney(due)}`) : null))),
      b.guest_phone ? h('a', { class: 'call-guest', href: 'tel:' + b.guest_phone, 'aria-label': `Позвонить · ${guest} · ${b.guest_phone}`, title: b.guest_phone }, icon('phone')) : null,
      kind === 'out' && day === todayISO() ? cleaningControl(b) : null);
  }

  function agenda(d) {
    const groups = [
      ['in', 'Заезды', d.arrivals, 'Заездов нет'],
      ['out', 'Выезды', d.departures, 'Выездов нет'],
      ['staying', 'Проживают', d.staying, 'Проживающих нет'],
    ];
    const list = h('div', { class: 'stay-list' });
    const tabs = h('div', { class: 'agenda-tabs', role: 'group', 'aria-label': 'Гости по типу проживания' });
    function choose(kind) {
      selected = kind;
      const [, label, rows, empty] = groups.find(([key]) => key === selected);
      for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.value === selected));
      list.setAttribute('aria-label', label);
      list.replaceChildren(...(rows.length ? rows.map((b) => stayRow(b, kind)) : [h('div', { class: 'empty' }, empty)]));
    }
    for (const [kind, label, rows] of groups) {
      tabs.append(h('button', { value: kind, onclick: () => choose(kind) }, label, h('b', {}, rows.length)));
    }
    choose(selected);
    return h('section', { class: 'agenda', 'aria-label': 'Гости' }, tabs, list);
  }

  async function load(changed = false) {
    const id = ++requestId;
    if (changed) {
      lastData = null;
      print.disabled = true;
      content.replaceChildren(skeleton(6));
    }
    try {
      const d = await api('GET', '/api/today?' + qs({ date: day, property_id: scope.value === 'current' ? state.propertyId : undefined, summary: can('manager') && day === todayISO() ? 1 : undefined }));
      if (id !== requestId) return;
      lastData = d;
      print.disabled = false;
      const activeTab = content.querySelector('.agenda-tabs button:focus')?.value;
      content.classList.toggle('day-changed', changed === true);
      content.replaceChildren(dayOverview(d, day), agenda(d));
      if (d.summary) content.append(homeSummary(d.summary));
      if (activeTab) content.querySelector(`.agenda-tabs [value="${activeTab}"]`)?.focus({ preventScroll: true });
    } catch (ex) {
      if (id === requestId) content.replaceChildren(h('div', { class: 'card empty' }, ex.message));
    }
  }
  selectDate(day);
  autoRefresh(load);
}

function dayOverview(d, day) {
  const due = [...d.arrivals, ...d.departures].reduce((sum, b) => sum + Math.max(Number(b.total_price) - Number(b.paid_amount), 0), 0);
  const dirty = d.departures.filter((b) => b.room_cleaned_on?.slice(0, 10) !== day).length;
  const metric = (symbol, title, value) => h('div', { class: 'day-metric' }, icon(symbol),
    h('div', {}, h('span', {}, title), h('b', {}, value)));
  const pct = d.rooms_total ? 100 * d.free_tonight / d.rooms_total : 0;
  return h('section', { class: 'kpis daily-stats', 'aria-label': 'Сводка за день' },
    h('div', { class: 'sea-view' },
      h('div', {}, 'Свободно на ночь'),
      h('div', { class: 'availability' }, h('strong', {}, d.free_tonight), h('span', {}, 'из ', d.rooms_total)),
      h('div', { class: 'room-meter', 'aria-hidden': 'true' }, h('div', { style: { width: pct + '%' } }))),
    h('div', { class: 'day-metrics' },
      can('manager') ? metric('wallet', 'К доплате', fmtMoney(due)) : null,
      day === todayISO() ? metric('sparkle', 'Ждут уборки', count(dirty, 'room')) : null));
}

// Подсказки: пустые даты и «окна» в одну ночь — с переходом к ценам
function hintsCard(hn) {
  const rows = [];
  if (hn.low_dates.length) {
    const list = [...hn.low_dates].sort((x, y) => (x.date < y.date ? -1 : 1)).slice(0, 4).map((x) => `${fmtShort(x.date)} (занято ${x.occupancy} %)`).join(', ');
    rows.push(['Мало броней', `${hn.low_total} ${plural(hn.low_total, ['день', 'дня', 'дней'])} из ближайших ${hn.days}: ${list}. Можно снизить цену.`, '#/autoprice']);
  }
  if (hn.gaps.length) {
    const list = hn.gaps.slice(0, 4).map((x) => `№${x.room_name}, ${fmtShort(x.date)}`).join('; ');
    rows.push(['Окна в одну ночь', `${list}${hn.gaps.length > 4 ? ` и ещё ${hn.gaps.length - 4}` : ''}. Такую ночь проще продать со скидкой.`, '#/rates']);
  }
  if (!rows.length) return null;
  return h('div', { class: 'card card-pad hints-card' }, h('h2', { style: { marginBottom: '10px' } }, 'Что можно улучшить'),
    rows.map(([t, text, href]) => h('div', { class: 'hint-row' }, h('b', {}, t), h('span', { class: 'muted' }, text), h('a', { href, class: 'small' }, 'Цены →'))));
}

export function homeSummary(sm) {
  const a = sm.alerts, m = sm.month;
  const items = [
    a.requests ? ['Заявки с сайта', `${a.requests}`, '#/bookings', 'warn'] : null,
    a.conflicts ? ['Конфликты с площадок', `${a.conflicts}`, '#/channels', 'bad'] : null,
    a.debt_count ? ['Долги гостей', fmtMoney(a.debt_amount), '#/bookings', 'warn', `${a.debt_count} ${plural(a.debt_count, ['бронь', 'брони', 'броней'])}`] : null,
    a.repairs ? ['Номера в ремонте', `${a.repairs}`, '#/cleaning', 'bad'] : null,
  ].filter(Boolean);
  const month = MONTHS_NOM[parseISO(m.from).getMonth()];
  const hints = sm.hints ? hintsCard(sm.hints) : null;
  return h('div', { class: 'today-overview' }, h('div', { class: 'home-summary' },
    h('div', { class: 'card card-pad' }, h('h2', { style: { marginBottom: '10px' } }, 'Требует внимания'),
      items.length ? h('div', { class: 'alert-list' }, items.map(([t, v, href, cls, sub]) => h('a', { href, class: `alert-item ${cls}` },
        icon(({ '#/cleaning': 'tools', '#/channels': 'channels' })[href] || (sub ? 'wallet' : 'inbox')),
        h('span', {}, t, sub ? h('small', {}, sub) : null), h('b', {}, v), icon('right'))))
        : h('div', { class: 'muted' }, 'Всё спокойно: заявок, конфликтов, долгов и поломок нет.')),
    h('div', { class: 'card card-pad' }, h('h2', { style: { marginBottom: '10px' } }, `${month}: итог на сегодня`),
      h('div', { class: 'month-grid' },
        h('div', {}, h('span', { class: 'muted small' }, 'Выручка'), h('b', {}, fmtMoney(m.revenue))),
        h('div', {}, h('span', { class: 'muted small' }, 'Расходы'), h('b', {}, fmtMoney(m.expenses))),
        h('div', {}, h('span', { class: 'muted small' }, 'Прибыль'), h('b', { class: Number(m.profit) < 0 ? 'neg' : 'pos' }, fmtMoney(m.profit))),
        h('div', {}, h('span', { class: 'muted small' }, 'Загрузка'), h('b', {}, `${m.occupancy}%`))),
      h('a', { href: '#/stats', class: 'small', style: { display: 'inline-block', marginTop: '8px' } }, 'Подробнее в отчётах →'))), hints);
}

// ---------- печатный лист ----------
export function printDaySheet(day, data) {
  document.getElementById('print-sheet')?.remove();
  const W = { 'Номер': '9%', 'Гость': '30%', 'Телефон': '21%', 'Гостей': '8%', 'К оплате': '14%', 'Отметка': '18%' };
  const th = (t) => h('th', { style: { textAlign: 'left', borderBottom: '2px solid #000', padding: '5px 6px', fontSize: '13px', width: W[t] } }, t);
  const td = (t) => h('td', { style: { borderBottom: '1px solid #999', padding: '6px', fontSize: '13px' } }, t);
  const section = (title, list, withDue) => {
    const cols = ['Номер', 'Гость', 'Телефон', 'Гостей', withDue ? 'К оплате' : null, 'Отметка'].filter(Boolean);
    const rows = list.length
      ? list.map((b) => h('tr', {}, td(b.room_name), td(b.guest_name || `Гость (${SOURCE[b.source]})`), td(b.guest_phone || '—'),
          td(String(b.guests_count)), withDue ? td(Number(b.total_price) - Number(b.paid_amount) < 0 ? `переплата ${fmtMoney(Number(b.paid_amount) - Number(b.total_price))}` : fmtMoney(Number(b.total_price) - Number(b.paid_amount))) : null,
          h('td', { style: { borderBottom: '1px solid #999', width: '70px' } })))
      : [h('tr', {}, h('td', { colspan: String(cols.length), style: { padding: '6px', color: '#666' } }, 'Нет'))];
    return h('div', { style: { marginBottom: '26px' } },
      h('h2', { style: { margin: '0 0 8px', fontSize: '16px' } }, title),
      h('table', { style: { width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' } },
        h('thead', {}, h('tr', {}, cols.map(th))), h('tbody', {}, rows)));
  };
  const sheet = h('div', { id: 'print-sheet' },
    letterhead((state.me.properties.find((p) => p.id === state.propertyId) || {}).name || 'Флигель'),
    h('h1', { style: { fontSize: '20px', marginBottom: '4px' } }, 'Заезды и выезды'),
    h('p', { style: { marginTop: 0, marginBottom: '18px', color: '#333' } }, `${fmtDate(day)}, ${WD[parseISO(day).getDay()].toLowerCase()}`),
    section('Заезды', data.arrivals, true),
    section('Выезды', data.departures, true),
    section('Проживают', data.staying, false));
  document.body.append(sheet);
  window.print();
}
