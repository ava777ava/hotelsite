// Флигель — интерфейс администратора (раздел «шахматка»). ES-модуль без сборки.
import { autoRefresh } from './app.js';
import { allRooms, bookingDrawer, ensureBoardData } from './booking.js';
import { HK } from './cleaning.js';
import { G, MONTHS_SHORT, SOURCE, STATUS, WD, addDays, api, can, closeModal, diffDays, fmtDate, fmtMoney, fmtPriceCell, fmtShort, h, icon, nightsWord, openModal, pad, parseISO, qs, state, store, toast, toastUndo, todayISO } from './core.js';
import { rateDrawer } from './rates.js';
import { count, holidayName, skeleton, SOURCE_ABBR } from './ui.js';

// «Быстрый старт»: чек-лист для нового аккаунта на шахматке, пока не всё настроено
// Первый вход: три коротких экрана «что здесь есть и с чего начать» (показываются один раз на сотрудника)
function welcomeTour(o) {
  const key = `welcome_${state.me.id}`;
  if (store.get(key) || o.done > 1 || state.me.is_demo) return;
  const slides = [
    ['Добро пожаловать во «Флигель»', 'Здесь все брони — с Авито, Яндекса, сайта и ручные — в одной шахматке. Занять номер дважды система не даст: защита работает на уровне базы данных.'],
    ['С чего начать: около 15 минут', `Под шахматкой — чек-лист «Запуск за 15 минут»: номера и цены, первая бронь, календари площадок, уведомления. Он ведёт шаг за шагом и показывает, сколько осталось (сейчас ~${o.minutes_left} мин).`],
    ['Рутину можно отдать автопилоту', 'Готовые сценарии пишут гостю инструкцию перед заездом, напоминают об оплате и отмечают уборку. Всё включается и выключается в разделе «Автопилот». Подсказки — в «Справке» в меню.'],
  ];
  let i = 0;
  const draw = () => {
    const [title, text] = slides[i];
    const last = i === slides.length - 1;
    openModal(title, h('div', {}, h('p', { style: { fontSize: '16px', lineHeight: '1.55' } }, text), h('div', { class: 'muted small' }, `${i + 1} из ${slides.length}`)),
      [h('button', { class: 'btn ghost', onclick: () => { store.set(key, '1'); closeModal(true); } }, 'Пропустить'), h('span', { class: 'spacer' }),
        h('button', { class: 'btn primary', onclick: () => { if (last) { store.set(key, '1'); closeModal(); } else { i += 1; draw(); } } }, last ? 'Начать' : 'Дальше')]);
  };
  draw();
}

export async function drawOnboarding(box) {
  let o;
  try { o = await api('GET', '/api/onboarding'); } catch { return; }
  welcomeTour(o);
  if (o.done >= o.total) return;
  const bookingUrl = o.booking_page_slug ? `${location.origin}/book/${o.booking_page_slug}` : null;
  const next = o.steps.find((st) => !st.done);
  box.append(h('div', { class: 'card card-pad onboard' },
    h('div', { class: 'onboard-head' }, h('div', {}, h('h3', {}, 'Запуск за 15 минут'), h('div', { class: 'muted small' }, `Сделано ${o.done} из ${o.total}${o.minutes_left ? `, осталось около ${o.minutes_left} мин` : ''} — так сервис начнёт приносить пользу сразу`)),
      h('button', { class: 'btn small ghost', onclick: () => { store.set('onboardHidden', '1'); box.innerHTML = ''; } }, 'Скрыть')),
    h('div', { class: 'bar-h', style: { margin: '10px 0 12px' } }, h('i', { style: { width: `${(o.done / o.total) * 100}%`, background: 'var(--pine)' } })),
    next ? h('a', { class: 'btn primary onboard-next', href: `#/${next.route}` }, `Дальше: ${next.title}`, icon('right')) : null,
    h('button', { class: 'btn small onboard-toggle', onclick: (e) => { const el = e.target.parentNode.querySelector('.onboard-steps'); el.classList.toggle('open'); e.target.textContent = el.classList.contains('open') ? 'Свернуть шаги' : 'Все шаги'; } }, o.done <= 2 ? 'Свернуть шаги' : 'Все шаги'),
    h('div', { class: 'onboard-steps' + (o.done <= 2 ? ' open' : '') }, o.steps.map((st) => h('a', { class: 'onboard-step' + (st.done ? ' done' : ''), href: `#/${st.route}` },
      h('span', { class: 'chk' }, st.done ? '✓' : ''), h('span', {}, st.title)))),
    bookingUrl ? h('div', { class: 'muted small', style: { marginTop: '10px' } }, 'Ваша страница бронирования для гостей: ', h('a', { href: bookingUrl, target: '_blank', rel: 'noopener' }, bookingUrl)) : null));
}

// Ширина клетки шахматки зависит от масштаба: 2 недели — крупно, 3 месяца — мелко
export function applyZoom() {
  const narrow = window.innerWidth < 860;
  const w = { 14: narrow ? 46 : 60, 31: narrow ? 38 : 44, 92: narrow ? 20 : 26 }[state.boardDays] || 44;
  document.documentElement.style.setProperty('--cell', `${w}px`);
}
export const hiddenTypes = () => { try { return new Set(JSON.parse(store.get('board_hidden', '[]'))); } catch { return new Set(); } };

export async function viewBoard(main) {
  if (!state.boardFrom) state.boardFrom = addDays(todayISO(), -2);
  let focus = G.focusConflict?.property_id === state.propertyId && can('manager') ? G.focusConflict : null;
  G.focusConflict = null;
  let reveal = !!focus;
  applyZoom();
  main.classList.add('planner');
  const head = h('div', { class: 'page-head' }, h('h1', {}, 'Шахматка'));
  const dateTitle = h('span');
  const dateIn = h('input', { type: 'date', lang: 'ru', 'aria-label': 'Начало периода',
    onchange: () => { state.boardFrom = dateIn.value || state.boardFrom; load(true); } });
  const typeFilter = h('div', { class: 'type-filter', id: 'room-types' });
  const typeTitle = h('span');
  const typesButton = h('button', { class: 'btn room-types', hidden: true, 'aria-expanded': 'false', 'aria-controls': 'room-types', onclick: () => {
    typesButton.setAttribute('aria-expanded', String(typeFilter.classList.toggle('expanded')));
  } }, icon('filter'), typeTitle);
  const tools = h('div', { class: 'board-tools' },
    h('label', { class: 'today-date-field' }, dateTitle, icon('down'), dateIn),
    h('div', { class: 'board-step' },
      h('button', { class: 'btn icon', title: 'Раньше (←)', 'aria-label': 'Неделю назад', onclick: () => shift(-7) }, icon('left')),
      h('button', { class: 'btn', onclick: () => G.boardActions.today() }, 'Сегодня'),
      h('button', { class: 'btn icon', title: 'Позже (→)', 'aria-label': 'Неделю вперёд', onclick: () => shift(7) }, icon('right'))),
    typesButton,
    h('div', { class: 'seg zoom-seg', role: 'group', 'aria-label': 'Масштаб' }, [[14, '2 нед', 'Две недели'], [31, 'Месяц', 'Месяц'], [92, '3 мес', 'Три месяца']].map(([n, l, t]) =>
      h('button', { type: 'button', class: state.boardDays === n ? 'on' : '', 'aria-pressed': String(state.boardDays === n), title: t, onclick: (e) => {
        state.boardDays = n; store.set('board_days', String(n)); applyZoom();
        for (const x of e.currentTarget.parentNode.children) {
          x.classList.toggle('on', x === e.currentTarget);
          x.setAttribute('aria-pressed', String(x === e.currentTarget));
        }
        load(true);
      } }, l))),
    can('manager') ? h('button', { class: 'btn primary', onclick: () => bookingDrawer({}, load) }, icon('plus'), 'Бронь') : null);
  head.append(tools);
  const banner = h('div');
  const onboard = h('div');
  const card = h('div', { class: 'card board-card' }, skeleton(9, 'board'));
  main.append(head, banner, typeFilter, card, onboard);
  if (can('manager') && !store.get('onboardHidden')) drawOnboarding(onboard);

  const shift = (n) => { state.boardFrom = addDays(state.boardFrom, n); load(true); };
  G.boardActions = { shift, today: () => { state.boardFrom = addDays(todayISO(), -2); load(true); } };
  let latest = 0;
  const load = async (resetScroll = false) => {
    const request = ++latest;
    dateIn.value = state.boardFrom;
    dateTitle.textContent = fmtDate(state.boardFrom) + ' ' + parseISO(state.boardFrom).getFullYear();
    try {
      const data = await api('GET', (state.me.role === 'landlord' ? '/api/landlord/board?' : '/api/board?') + qs({ property_id: state.propertyId, from: state.boardFrom, days: state.boardDays }));
      if (request !== latest || !main.isConnected) return;
      G.boardData = data;
      if (focus && data.open_conflicts) {
        try {
          const active = await api('GET', '/api/conflicts');
          if (request !== latest || !main.isConnected) return;
          if (!active.some((item) => item.id === focus?.id)) focus = null;
        } catch { /* без сети доступна последняя шахматка */ }
        if (request !== latest || !main.isConnected) return;
      }
      if (focus && (!data.open_conflicts || focus.check_out <= data.days[0] || focus.check_in > data.days.at(-1))) focus = null;
      banner.replaceChildren();
      if (can('manager') && data.open_conflicts) {
        const message = focus
          ? `${SOURCE[focus.channel] || 'Площадка'} · ${focus.target_name} · ${fmtShort(focus.check_in)} — ${fmtShort(focus.check_out)}. `
          : `Конфликтов по всем объектам: ${data.open_conflicts}. `;
        banner.append(h('div', { class: 'banner' }, h('b', {}, '!'),
          h('div', {}, message, h('a', { href: '#/channels' }, focus ? 'Вернуться к конфликтам' : 'Разобрать конфликты'))));
      }
      // при автообновлении не сбрасываем прокрутку шахматки
      const old = card.querySelector('.board-scroll');
      const pos = old && !resetScroll ? [old.scrollLeft, old.scrollTop] : null;
      card.innerHTML = '';
      const hidden = hiddenTypes();
      if (focus) hidden.delete(focus.category_id);
      typeFilter.innerHTML = '';
      const types = data.room_types;
      if (types.every((t) => hidden.has(t.id))) types.forEach((t) => hidden.delete(t.id));
      const visible = types.filter((t) => !hidden.has(t.id));
      typesButton.hidden = types.length <= 1;
      typeTitle.textContent = visible.length === types.length ? 'Все номера' : visible.length === 1 ? visible[0].name : `Выбрано ${visible.length}`;
      if (G.boardData.room_types.length > 1) {
        typeFilter.append(h('span', { class: 'muted small' }, 'Категории:'), ...types.map((t) => h('button', { type: 'button', class: 'chip' + (hidden.has(t.id) ? '' : ' on'), 'aria-pressed': String(!hidden.has(t.id)), onclick: () => {
          focus = null;
          if (hidden.has(t.id)) hidden.delete(t.id); else hidden.add(t.id);
          if (types.every((u) => hidden.has(u.id))) types.forEach((u) => hidden.delete(u.id));
          store.set('board_hidden', JSON.stringify([...hidden])); load();
        } }, t.name)));
      }
      typeFilter.append(h('div', { class: 'source-key' }, sourceKey()));
      card.append(drawBoard({ ...data, room_types: visible }, load, focus));
      if (reveal) {
        reveal = false;
        card.querySelector('.conflict-room .b-side')?.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
      const fresh = card.querySelector('.board-scroll');
      if (pos && fresh) { fresh.scrollLeft = pos[0]; fresh.scrollTop = pos[1]; }
    } catch (ex) {
      if (request !== latest || !main.isConnected) return;
      if (resetScroll || !card.querySelector('.board')) card.replaceChildren(h('div', { class: 'empty' }, ex.message));
    }
  };
  load();
  autoRefresh(load);
}

const roomStatuses = ['dirty', 'cleaning', 'inspect', 'repair'];
const boardSources = ['direct', 'manual', 'avito', 'yandex', 'sutochno', 'ostrovok'];
function sourceKey() {
  return boardSources.map((s) => h('span', {}, h('i', { style: { background: `var(--src-${s})` } }), SOURCE[s]));
}

function showBoardKey() {
  openModal('Обозначения в шахматке', h('div', { class: 'board-key stack' },
    h('div', { class: 'key-example' },
      h('div', { class: 'key-rate' }, h('b', {}, '2'), '3 500'),
      h('div', {}, h('b', {}, '2 свободных номера'), h('div', { class: 'muted small' }, '3 500 ₽ за ночь. В масштабе «3 мес» показано только количество.'))),
    h('div', {}, h('h3', {}, 'Откуда бронь'), h('div', { class: 'key-grid' }, sourceKey())),
    h('div', {}, h('h3', {}, 'Состояние номера'),
      h('div', { class: 'key-grid' }, roomStatuses.map((status) =>
        h('span', {}, h('i', { class: `hk-dot hk-${status}` }), HK[status])))),
    h('div', { class: 'muted small' }, 'Полосатая бронь ждёт подтверждения. Штриховка в строке цен означает, что продажи закрыты.')),
  [h('button', { class: 'btn primary', onclick: () => closeModal(true) }, 'Понятно')]);
}

// Перенос брони перетаскиванием (в другой номер и/или на другие даты) и изменение длины за
// край полоски. Мышь: потянуть сразу. Касание (телефон): сначала долгое нажатие на полоску,
// затем перетащить — иначе нельзя было бы прокручивать шахматку пальцем. После отпускания
// ничего не сохраняется сразу: открывается окно подтверждения с новыми датами и ценой.
// Брони с площадок (b.feed_id) не перетаскиваются — их даты меняются на площадке.
export function bindBarDrag(bar, b, room, draggable, ctx) {
  const { days, cellW, roomRows, reload } = ctx;
  let st = null;
  let justDragged = false;
  let pressTimer = null;
  const begin = (ev, mode, active) => {
    const scroll = bar.closest('.board-scroll');
    st = {
      scroll, nav: document.querySelector('.mobile-nav'), startLeft: scroll.scrollLeft, startTop: scroll.scrollTop,
      id: ev.pointerId, listeners: new AbortController(), left: bar.style.left, width: bar.style.width,
      mode, active, startX: ev.clientX, startY: ev.clientY, moved: false, startCheckIn: b.check_in, startCheckOut: b.check_out,
      roomId: b.room_id, curRoomId: b.room_id, resultCheckIn: b.check_in, resultCheckOut: b.check_out,
    };
    const opts = { signal: st.listeners.signal, capture: true };
    window.addEventListener('blur', cancel, opts);
    window.addEventListener('resize', cancel, opts);
    // При перерисовке шахматки браузер отправляет потерю захвата в document.
    document.addEventListener('lostpointercapture', finish, opts);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') cancel(); }, opts);
    window.addEventListener('pointerdown', cancel, opts);
    document.addEventListener('visibilitychange', cancel, opts);
  };
  bar.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
    if (ev.isPrimary) justDragged = false;
    if (!draggable || !ev.isPrimary || ev.button !== 0) return;
    if (ev.pointerType === 'mouse') {
      const rect = bar.getBoundingClientRect();
      const edge = 10;
      begin(ev, ev.clientX - rect.left < edge ? 'left' : rect.right - ev.clientX < edge ? 'right' : 'move', true);
      bar.setPointerCapture(ev.pointerId);
    } else {
      begin(ev, 'move', false);
      pressTimer = setTimeout(() => {
        if (!st || !bar.isConnected) return cancel();
        st.active = true;
        bar.classList.add('lifted');
        st.tip = h('div', { class: 'move-tip', role: 'status' }, 'Ведите к нужному номеру или дате');
        document.body.append(st.tip);
        st.tip.style.top = `${Math.max(12, st.startY - 94)}px`;
        if (navigator.vibrate) navigator.vibrate(12);
        try { bar.setPointerCapture(ev.pointerId); } catch { cancel(); }
      }, 380);
    }
  });
  // Пока полоска «поднята» долгим нажатием, шахматка не должна прокручиваться вслед за пальцем
  bar.addEventListener('touchmove', (ev) => { if (st?.active && ev.cancelable) ev.preventDefault(); }, { passive: false });
  bar.addEventListener('contextmenu', (ev) => { if (draggable) ev.preventDefault(); });
  // Задержка у края позволяет попасть в крайнюю клетку без прокрутки.
  function edgeSpeed(pos, min, max) {
    const zone = Math.min(36, (max - min) / 4);
    const distance = Math.min(pos - min, max - pos);
    if (distance < 0 || distance >= zone) return 0;
    return (pos - min < max - pos ? -1 : 1) * (80 + 230 * (1 - distance / zone));
  }
  function scrollFrame(now) {
    if (!st) return;
    if (!bar.isConnected) return cancel();
    const { scroll, vx, vy, point } = st;
    st.frame = null;
    if (now < st.nextTick) {
      st.frame = requestAnimationFrame(scrollFrame);
      return;
    }
    const dt = Math.min(now - st.nextTick, 40) / 1000;
    st.nextTick = now;
    const left = scroll.scrollLeft, top = scroll.scrollTop;
    scroll.scrollBy({ left: vx * dt, top: vy * dt, behavior: 'instant' });
    if (left !== scroll.scrollLeft || top !== scroll.scrollTop) st.scrolled = true;
    preview(point);
  }
  function preview(ev) {
    if (ev.pointerId !== st?.id) return;
    if (!bar.isConnected) return cancel();
    const dx = ev.clientX - st.startX;
    if (!st.active) {
      // палец поехал до долгого нажатия — это обычная прокрутка, а не перенос
      if (Math.abs(dx) > 8 || Math.abs(ev.clientY - st.startY) > 8) cancel();
      return;
    }
    const { scroll } = st;
    const dayDelta = Math.round((dx + scroll.scrollLeft - st.startLeft) / cellW);
    let curCheckIn = st.startCheckIn, curCheckOut = st.startCheckOut;
    if (st.mode === 'move') {
      curCheckIn = addDays(st.startCheckIn, dayDelta);
      curCheckOut = addDays(st.startCheckOut, dayDelta);
    } else if (st.mode === 'left') {
      curCheckIn = addDays(st.startCheckIn, dayDelta);
      if (diffDays(curCheckIn, st.startCheckOut) < 1) curCheckIn = addDays(st.startCheckOut, -1);
    } else {
      curCheckOut = addDays(st.startCheckOut, dayDelta);
      if (diffDays(st.startCheckIn, curCheckOut) < 1) curCheckOut = addDays(st.startCheckIn, 1);
    }
    const bounds = scroll.getBoundingClientRect();
    const head = scroll.querySelector('.b-head').getBoundingClientRect();
    const side = scroll.querySelector('.b-side').getBoundingClientRect();
    const rightEdge = Math.min(innerWidth, bounds.left + scroll.clientWidth);
    const nav = st.nav?.getBoundingClientRect();
    const bottomEdge = Math.min(nav?.height ? nav.top : innerHeight, bounds.top + scroll.clientHeight);
    const topEdge = Math.max(0, head.bottom);
    const inside = ev.clientX >= side.right && ev.clientX < rightEdge && ev.clientY >= topEdge && ev.clientY < bottomEdge;
    const nearEdge = inside && (st.moved || Math.hypot(dx, ev.clientY - st.startY) > 8);
    let vx = nearEdge ? edgeSpeed(ev.clientX, side.right, rightEdge) : 0;
    let vy = nearEdge && st.mode === 'move' ? edgeSpeed(ev.clientY, topEdge, bottomEdge) : 0;
    if ((vx < 0 && scroll.scrollLeft <= 0) || (vx > 0 && scroll.scrollLeft >= scroll.scrollWidth - scroll.clientWidth - 0.5)) vx = 0;
    if ((vy < 0 && scroll.scrollTop <= 0) || (vy > 0 && scroll.scrollTop >= scroll.scrollHeight - scroll.clientHeight - 0.5)) vy = 0;
    if (Math.sign(vx) !== Math.sign(st.vx || 0) || Math.sign(vy) !== Math.sign(st.vy || 0)) {
      st.nextTick = performance.now() + 180;
    }
    st.vx = vx;
    st.vy = vy;
    st.point = ev;
    if ((vx || vy) && !st.frame) st.frame = requestAnimationFrame(scrollFrame);
    if (!vx && !vy && st.frame) {
      cancelAnimationFrame(st.frame);
      st.frame = null;
    }
    const hit = inside && roomRows.find((rr) => {
      const r = rr.track.getBoundingClientRect();
      return ev.clientY >= r.top && ev.clientY < r.bottom;
    });
    st.invalid = !hit;
    if (st.tip) {
      st.tip.style.top = `${Math.max(12, ev.clientY - 94)}px`;
      const text = hit ? `№${hit.room.name} · ${fmtDate(curCheckIn)} — ${fmtDate(curCheckOut)}` : 'Отпустите для отмены';
      if (st.tip.textContent !== text) st.tip.textContent = text;
    }
    bar.classList.toggle('outside-grid', !hit);
    if (!hit) { st.moved = true; return; }
    const curRoomId = st.mode === 'move' ? hit.room.id : st.roomId;
    if (Math.abs(dx) > 3 || curRoomId !== st.roomId) st.moved = true;
    if (!st.moved) return;
    bar.classList.add('dragging');
    const ns = diffDays(days[0], curCheckIn), ne = diffDays(days[0], curCheckOut);
    const left = Math.max(0, ns + 0.5) * cellW;
    const right = Math.min(days.length, ne + 0.5) * cellW;
    bar.style.left = `${left + 2}px`;
    bar.style.width = `${Math.max(right - left - 4, 12)}px`;
    // Перемещение узла в другую строку сбрасывает захват указателя в Chromium.
    if (st.mode === 'move') {
      const dy = hit.track.getBoundingClientRect().top - bar.parentElement.getBoundingClientRect().top;
      bar.style.translate = `0 ${dy}px`;
    }
    st.curRoomId = curRoomId;
    st.resultCheckIn = curCheckIn;
    st.resultCheckOut = curCheckOut;
  }
  function cancel() {
    if (st) finish({ pointerId: st.id, type: 'cancel' });
  }
  function finish(ev) {
    if (ev.pointerId !== st?.id) return;
    clearTimeout(pressTimer);
    if (ev.type === 'pointerup' && st.active && st.moved && bar.isConnected) preview(ev);
    const done = st; st = null;
    cancelAnimationFrame(done.frame);
    done.listeners.abort();
    done.tip?.remove();
    bar.classList.remove('dragging', 'lifted', 'outside-grid');
    bar.style.left = done.left;
    bar.style.width = done.width;
    bar.style.translate = '';
    if (bar.hasPointerCapture(done.id)) bar.releasePointerCapture(done.id);
    if (!done.moved && !done.tip && ev.type === 'pointerup') return;
    justDragged = true;
    if (!bar.isConnected || !done.active || !done.moved || done.invalid || ev.type !== 'pointerup') {
      if (done.scrolled) done.scroll.scrollTo(done.startLeft, done.startTop);
      return;
    }
    const change = {};
    if (done.resultCheckIn !== done.startCheckIn) change.check_in = done.resultCheckIn;
    if (done.resultCheckOut !== done.startCheckOut) change.check_out = done.resultCheckOut;
    if (done.curRoomId !== done.roomId) change.room_id = done.curRoomId;
    if (Object.keys(change).length) moveDialog(b, change, reload);
  }
  bar.addEventListener('pointermove', preview);
  bar.addEventListener('pointerup', finish);
  bar.addEventListener('pointercancel', finish);
  bar.addEventListener('click', (ev) => {
    if (state.me.role === 'landlord') return;
    if (justDragged && ev.detail) { justDragged = false; ev.preventDefault(); return; }
    bookingDrawer(b, reload, draggable ? () => moveDialog(b, {}, reload) : null);
  });
}

// Подтверждение переноса брони: новые даты и номер можно поправить, цена пересчитывается по тарифам
// (или остаётся прежней / вводится вручную) — и только после «Подтвердить» уходит на сервер.
export async function moveDialog(b, change, reload) {
  await ensureBoardData();
  const rooms = allRooms();
  const roomName = (id) => { const r = rooms.find((x) => x.id === id); return r ? `№${r.name} · ${r.type}` : '—'; };
  const oldTotal = Number(b.total_price || 0);
  const paid = Number(b.paid_amount || 0);
  const money = (v) => Number(v).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ₽';
  const f = {};
  const note = h('div', { class: 'note', style: { display: 'none' } });
  f.room_id = h('select', { class: 'input', onchange: () => requote() }, rooms.map((r) => h('option', { value: r.id, selected: r.id === (change.room_id || b.room_id) }, `№${r.name} · ${r.type}`)));
  let duration = diffDays(change.check_in || b.check_in, change.check_out || b.check_out);
  f.check_in = h('input', { class: 'input', type: 'date', value: change.check_in || b.check_in, onchange: () => {
    if (f.check_in.value) f.check_out.value = addDays(f.check_in.value, duration);
    requote();
  } });
  f.check_out = h('input', { class: 'input', type: 'date', value: change.check_out || b.check_out, onchange: () => {
    if (f.check_in.value && f.check_out.value > f.check_in.value) duration = diffDays(f.check_in.value, f.check_out.value);
    requote();
  } });
  f.price = h('input', { class: 'input', money: true, type: 'number', inputmode: 'decimal', min: 0, value: oldTotal, oninput: () => { priceMode = 'custom'; drawPriceMode(); drawSummary(); } });
  let priceMode = 'keep';
  let tariff = null; // стоимость по тарифам на выбранные даты и номер
  let tariffOld = null; // по тарифам на прежние даты — чтобы понять, была ли цена «автоматической»
  const modeBox = h('div', { class: 'seg', style: { marginBottom: '10px', width: '100%' } });
  const hint = h('div', { class: 'muted small', style: { marginBottom: '12px' } });
  const summary = h('div', { class: 'move-summary' });
  const drawPriceMode = () => {
    modeBox.innerHTML = '';
    [['recalc', 'По тарифу'], ['keep', 'Как было']].forEach(([k, l]) => modeBox.append(h('button', {
      type: 'button', class: priceMode === k ? 'on' : '', style: { flex: 1 }, disabled: k === 'recalc' && tariff === null,
      onclick: () => { priceMode = k; f.price.value = k === 'recalc' ? tariff : oldTotal; drawPriceMode(); drawSummary(); },
    }, l)));
    hint.textContent = tariff === null ? 'Считаю стоимость по тарифам…'
      : `По тарифам на новые даты: ${money(tariff)}. Прежняя стоимость: ${money(oldTotal)}. Можно ввести свою сумму.`;
  };
  const nightsOf = (ci, co) => ci && co ? Math.max(diffDays(ci, co), 0) : 0;
  const drawSummary = () => {
    const ci = f.check_in.value, co = f.check_out.value;
    const total = Number(f.price.value || 0);
    const diff = Math.round((total - oldTotal) * 100) / 100;
    summary.innerHTML = '';
    summary.append(...[
      h('div', { class: 'move-row' }, h('span', { class: 'lbl' }, 'Было'),
        h('span', {}, `${roomName(b.room_id)} · ${fmtShort(b.check_in)} — ${fmtShort(b.check_out)} (${nightsOf(b.check_in, b.check_out)} ${nightsWord(nightsOf(b.check_in, b.check_out))}) · ${money(oldTotal)}`)),
      h('div', { class: 'move-row now' }, h('span', { class: 'lbl' }, 'Станет'),
        h('span', {}, `${roomName(f.room_id.value)} · ${ci ? fmtShort(ci) : '—'} — ${co ? fmtShort(co) : '—'} (${nightsOf(ci, co)} ${nightsWord(nightsOf(ci, co))}) · `, h('b', {}, money(total)),
          diff ? h('span', { class: diff > 0 ? 'delta up' : 'delta down' }, ` ${diff > 0 ? '+' : '−'}${money(Math.abs(diff))}`) : null)),
      paid ? h('div', { class: 'muted small', style: { marginTop: '6px' } }, `Оплачено ${money(paid)}, ${paid > total ? 'переплата' : 'доплатить'} ${money(Math.abs(total - paid))}`) : null,
    ].filter(Boolean));
  };
  let timer, revision = 0;
  const amount = (q) => Math.max(0, Math.round((Number(q.total) - Number(b.discount_amount || 0)) * 100) / 100);
  async function quoteFor(room, ci, co) {
    return api('GET', '/api/bookings/quote?' + qs({ room_id: room, check_in: ci, check_out: co, exclude: b.id, guests: b.guests_count, rate_plan_id: b.rate_plan_id }));
  }
  function requote() {
    clearTimeout(timer);
    const current = ++revision;
    confirmBtn.disabled = true;
    tariff = null;
    drawPriceMode();
    note.style.display = 'none';
    drawSummary();
    timer = setTimeout(async () => {
      const ci = f.check_in.value, co = f.check_out.value;
      if (!ci || !co || co <= ci) { note.className = 'note bad'; note.textContent = 'Дата выезда должна быть позже даты заезда'; note.style.display = ''; return; }
      try {
        const q = await quoteFor(f.room_id.value, ci, co);
        if (current !== revision) return;
        tariff = amount(q);
        const changed = f.room_id.value !== b.room_id || ci !== b.check_in || co !== b.check_out;
        confirmBtn.disabled = !!q.busy || !changed;
        if (priceMode === 'recalc') f.price.value = tariff;
        const warn = [];
        if (q.busy) warn.push(q.busy);
        if (q.closed_dates.length && b.status !== 'blocked') warn.push('Продажи на часть дат закрыты');
        if (q.nights < q.min_stay && b.status !== 'blocked') warn.push(`Минимальный срок — ${q.min_stay} ${nightsWord(q.min_stay)}`);
        if (warn.length) { note.className = 'note bad'; note.textContent = warn.join('. '); note.style.display = ''; } else note.style.display = 'none';
      } catch (err) {
        if (current !== revision) return;
        note.className = 'note bad';
        note.textContent = err.message;
        note.append(h('button', { class: 'btn small', onclick: requote }, 'Проверить ещё раз'));
        note.style.display = '';
        hint.textContent = '';
        return;
      }
      drawPriceMode(); drawSummary();
    }, 200);
  }
  // была ли прежняя цена посчитана автоматически: тогда по умолчанию пересчитываем
  try {
    tariffOld = amount(await quoteFor(b.room_id, b.check_in, b.check_out));
    if (tariffOld === oldTotal) priceMode = 'recalc';
  } catch { /* оставим «как было» */ }
  const confirmBtn = h('button', { class: 'btn primary', onclick: async () => {
    if (b.status !== 'blocked' && (!f.price.value || !Number.isFinite(Number(f.price.value)))) return toast('Проверьте стоимость');
    confirmBtn.disabled = true;
    const fields = [f.room_id, f.check_in, f.check_out, f.price, ...modeBox.children];
    fields.forEach((field) => { field.disabled = true; });
    const payload = b.status === 'blocked' ? {} : { total_price: f.price.value || 0 };
    if (f.room_id.value !== b.room_id) payload.room_id = f.room_id.value;
    if (f.check_in.value !== b.check_in) payload.check_in = f.check_in.value;
    if (f.check_out.value !== b.check_out) payload.check_out = f.check_out.value;
    try {
      const updated = await api('PATCH', `/api/bookings/${b.id}`, { ...payload, expected_updated_at: b.updated_at });
      closeModal(); reload();
      toastUndo('Бронь перенесена', () => api('PATCH', `/api/bookings/${b.id}`,
        { expected_updated_at: updated.updated_at, room_id: b.room_id, check_in: b.check_in, check_out: b.check_out,
          total_price: b.status === 'blocked' ? undefined : b.total_price }), reload);
    } catch (ex) {
      fields.forEach((field) => { field.disabled = false; });
      note.className = 'note bad';
      note.textContent = ex.message;
      note.style.display = '';
      confirmBtn.disabled = false;
    }
  } }, 'Подтвердить перенос');
  const title = b.status === 'blocked' ? 'Перенести закрытые даты?' : `Перенести бронь${b.guest_name ? ` «${b.guest_name}»` : ''}?`;
  openModal(title, h('div', {}, note, summary,
    h('label', { class: 'field' }, h('span', {}, 'Номер'), f.room_id),
    h('div', { class: 'row2' }, h('label', { class: 'field' }, h('span', {}, 'Заезд'), f.check_in), h('label', { class: 'field' }, h('span', {}, 'Выезд'), f.check_out)),
    b.status === 'blocked' ? null : [h('div', { class: 'field' }, h('span', {}, 'Стоимость'), modeBox, f.price), hint]),
  [h('button', { class: 'btn', onclick: () => closeModal(true) }, 'Отмена'), h('span', { class: 'spacer' }), confirmBtn],
  () => reload());
  drawPriceMode(); drawSummary(); requote();
}

export function drawBoard(data, reload, focus = null) {
  const days = data.days;
  const today = todayISO();
  const cellW = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--cell'), 10) || 44;
  const affected = (d) => focus && d >= focus.check_in && d < focus.check_out;
  const dayClass = (d, i) => {
    const dt = parseISO(d); const c = [];
    if (dt.getDay() === 0 || dt.getDay() === 6) c.push('we');
    if (d === today) c.push('today');
    if (dt.getDate() === 1 && i > 0) c.push('month-start');
    if (holidayName(d)) c.push('holiday');
    return c.join(' ');
  };
  const board = h('div', { class: 'board' + (cellW < 30 ? ' compact' : '') });
  // заголовок с датами
  const headRow = h('div', { class: 'b-row b-head' }, h('button', { type: 'button', class: 'b-side board-key-button', title: 'Обозначения в шахматке', 'aria-label': 'Номер и обозначения в шахматке', onclick: showBoardKey }, 'Номер', icon('help')));
  days.forEach((d, i) => {
    const dt = parseISO(d);
    const dnote = (data.date_notes || {})[d];
    headRow.append(h('div', { class: 'b-day ' + dayClass(d, i) + (affected(d) ? ' conflict-night' : '') + (dnote ? ' has-note' : ''), title: [holidayName(d), dnote ? `Заметка: ${dnote}` : (can('manager') ? 'Нажмите, чтобы добавить заметку на эту дату' : '')].filter(Boolean).join('\n'),
      onclick: () => can('manager') && dateNoteDialog(d, dnote, reload) },
      dt.getDate() === 1 || i === 0 ? h('span', { class: 'b-month' }, MONTHS_SHORT[dt.getMonth()]) : null,
      h('span', { class: 'n' }, dt.getDate()), h('span', { class: 'w' }, WD[dt.getDay()])));
  });
  board.append(headRow);

  const byRoom = {};
  const flags = data.guest_flags || {};
  data.bookings.forEach((b) => (byRoom[b.room_id] ||= []).push(b));

  // выделение диапазона мышью; на телефоне — касание
  let sel = null;
  let lastPointer = 'mouse';
  const clearSel = () => board.querySelectorAll('.b-cell.sel').forEach((c) => c.classList.remove('sel'));
  const paintSel = () => {
    clearSel(); if (!sel) return;
    const [a, b] = [Math.min(sel.start, sel.end), Math.max(sel.start, sel.end)];
    for (let i = a; i <= b; i++) sel.cells[i]?.classList.add('sel');
  };
  const finishSel = () => {
    if (!sel) return;
    const [a, b] = [Math.min(sel.start, sel.end), Math.max(sel.start, sel.end)];
    const room = sel.room; sel = null;
    setTimeout(clearSel, 300);
    if (can('manager')) bookingDrawer({ room_id: room.id, check_in: days[a], check_out: addDays(days[b], 1) }, reload);
  };
  document.removeEventListener('pointerup', window.__boardPointerUp || (() => {}));
  window.__boardPointerUp = finishSel;
  document.addEventListener('pointerup', finishSel);

  const roomRows = [];
  data.room_types.forEach((t) => {
    const roomIds = new Set(t.rooms.map((r) => r.id));
    const typeRow = h('div', { class: 'b-row b-type' },
      h('div', { class: 'b-side', title: t.name }, h('span', { class: 'category-name' }, t.name), h('span', { class: 'category-count' }, t.rooms.length),
        h('span', { class: 'rate-label' }, cellW < 30 ? 'Свободно' : 'Цена, ₽')));
    days.forEach((d) => {
      const rate = t.rates[d];
      const price = rate?.price ?? t.base_price;
      const busy = data.bookings.filter((b) => roomIds.has(b.room_id) && b.check_in <= d && b.check_out > d).length;
      const free = t.rooms.length - busy;
      typeRow.append(h('div', {
        class: 'b-price' + (rate?.price != null ? ' custom' : '') + (rate?.closed ? ' closed' : ''),
        title: `${fmtDate(d)}: ${fmtMoney(price)}${rate?.min_stay ? `, от ${count(rate.min_stay, 'night')}` : ''}${rate?.closed ? ', продажи закрыты' : ''}. Свободно: ${free}`,
        onclick: () => can('manager') && rateDrawer(t, d, reload),
      }, fmtPriceCell(price), h('span', { class: 'free' + (free <= 0 ? ' zero' : '') }, free)));
    });
    board.append(typeRow);

    t.rooms.forEach((room) => {
      const target = focus && (focus.room_id ? focus.room_id === room.id : focus.room_type_id === t.id);
      const track = h('div', { class: 'b-track' });
      roomRows.push({ room, track });
      const cells = days.map((d, i) => {
        const c = h('div', { class: 'b-cell ' + dayClass(d, i) + (target && affected(d) ? ' conflict-night' : ''), 'data-i': i });
        c.addEventListener('click', (e) => {
          // на телефоне протягивать неудобно: касание = бронь на одну ночь
          if (lastPointer !== 'mouse' && can('manager')) bookingDrawer({ room_id: room.id, check_in: d, check_out: addDays(d, 1) }, reload);
        });
        c.addEventListener('pointerdown', (e) => {
          lastPointer = e.pointerType;
          if (e.button !== 0 || e.pointerType !== 'mouse') return;
          e.preventDefault();
          sel = { room, start: i, end: i, cells }; paintSel();
        });
        c.addEventListener('pointerenter', () => { if (sel && sel.room === room) { sel.end = i; paintSel(); } });
        return c;
      });
      track.append(...cells);
      (byRoom[room.id] || []).forEach((b) => {
        let s = diffDays(days[0], b.check_in);
        let e = diffDays(days[0], b.check_out);
        const cutL = s < 0; const cutR = e >= days.length;
        const left = cutL ? 0 : (s + 0.5) * cellW;
        const right = cutR ? days.length * cellW : (e + 0.5) * cellW;
        const nights = diffDays(b.check_in, b.check_out);
        const label = b.status === 'blocked' ? 'Закрыто' : (b.guest_name || SOURCE[b.source]);
        const width = Math.max(right - left - 4, 12);
        const tiny = width < 60 || (width < 95 && flags[b.id]?.birthday);
        const name = label.trim().split(/\s+/);
        let caption = label;
        if (tiny) caption = name.slice(0, width < 29 ? 1 : 2).map((word) => word[0]).join('').toUpperCase();
        else if (width < 80) caption = name[0];
        else if (width < 135 && name.length > 1) caption = `${name[0]} ${name[1][0]}.`;
        const source = b.status !== 'blocked' && b.guest_name && width >= 34
          ? (tiny ? SOURCE_ABBR[b.source] : SOURCE[b.source]) : null;
        const draggable = can('manager') && !b.feed_id;
        const bar = h('div', {
          role: state.me.role === 'landlord' ? null : 'button',
          tabindex: state.me.role === 'landlord' ? null : '0',
          'aria-label': `${label}, номер ${room.name}, ${fmtDate(b.check_in)} — ${fmtDate(b.check_out)}, ${SOURCE[b.source]}, ${STATUS[b.status]}`,
          onkeydown: (ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); bar.click(); }
          },
          class: `bar ${b.status}${target && b.check_in < focus.check_out && b.check_out > focus.check_in ? ' conflict-overlap' : ''}${tiny ? ' tiny' : ''}${b.group_id ? ' grouped' : ''}${cutL ? ' cut-left' : ''}${cutR ? ' cut-right' : ''}${draggable ? ' draggable' : ''}`,
          style: { left: `${left + 2}px`, width: `${width}px` },
          title: `${label} · ${SOURCE[b.source]} · ${STATUS[b.status]}\n${fmtDate(b.check_in)} — ${fmtDate(b.check_out)}, ${nights} ${nightsWord(nights)}`
            + (draggable ? '\nПеретащите, чтобы перенести, или потяните за край, чтобы изменить длину' : ''),
        }, h('span', { class: 'bar-copy' }, h('span', { class: 'ttl' }, h('span', { 'aria-hidden': 'true' }, caption), h('span', { class: 'accessible-name' }, label)),
          source ? h('span', { class: 'src' }, source) : null),
        flags[b.id]?.blacklisted ? h('span', { class: 'flag', title: 'Гость в чёрном списке' }, '⛔') : null,
        flags[b.id]?.birthday ? h('span', { class: 'flag', title: `День рождения гостя: ${fmtDate(flags[b.id].birthday)}` }, '🎂') : null);
        bar.style.setProperty('--channel', `var(--src-${b.status === 'blocked' ? 'blocked' : b.source}, var(--src-other))`);
        bindBarDrag(bar, b, room, draggable, { days, cellW, roomRows, reload });
        track.append(bar);
      });
      const status = roomStatuses.includes(room.hk_status) ? HK[room.hk_status] : null;
      board.append(h('div', { class: 'b-row b-room' + (target ? ' conflict-room' : '') },
        h('div', { class: 'b-side' }, h('span', {}, room.name, status ? h('i', { class: `hk-dot hk-${room.hk_status}`, title: `${HK[room.hk_status]}${room.hk_note ? ': ' + room.hk_note : ''}` }) : null), h('span', { class: 'rt' }, status || t.name)), track));
    });
  });

  if (!data.room_types.length) board.append(h('div', { class: 'empty' }, 'Номеров пока нет. Добавьте их в настройках.'));

  const noteEntries = Object.entries(data.date_notes || {}).sort();
  const notesBox = noteEntries.length ? h('div', { class: 'date-notes' }, noteEntries.map(([d, t]) => h('span', { class: 'date-note', onclick: () => can('manager') && dateNoteDialog(d, t, reload) }, h('b', {}, fmtDate(d)), ` — ${t}`))) : null;
  const legend = h('div', { class: 'legend' },
    boardSources.map((s) => h('span', {}, h('i', { class: 'dot', style: { background: `var(--src-${s})` } }), SOURCE[s])),
    h('span', {}, h('i', { class: 'dot', style: { background: 'repeating-linear-gradient(135deg,#9AA296 0 3px,#C9CEC5 3px 6px)' } }), 'Даты закрыты'),
    h('span', {}, 'Штриховка — заявка, ждёт подтверждения'),
    can('manager') ? h('span', { style: { marginLeft: 'auto' } }, matchMedia('(pointer: coarse)').matches
      ? 'Коснитесь клетки для новой брони. Удерживайте бронь для переноса. Задержитесь у края для прокрутки.' : 'Протяните по свободным клеткам, чтобы создать бронь') : null);
  const scroll = h('div', { class: 'board-scroll' }, board);
  return h('div', {}, scroll, notesBox, legend);
}

export function dateNoteDialog(day, text, reload) {
  const input = h('textarea', { class: 'input', placeholder: 'Например: День города — цены выше, ждём много заездов' }, text || '');
  openModal(`Заметка на ${fmtDate(day)}`, h('div', {}, h('label', { class: 'field' }, h('span', {}, 'Видят все сотрудники'), input)),
    [text ? h('button', { class: 'btn ghost danger', onclick: async () => { await api('PUT', '/api/date-notes', { day, text: '', property_id: state.propertyId }); closeModal(); reload(); } }, 'Удалить') : null, h('span', { class: 'spacer' }),
      h('button', { class: 'btn', onclick: () => closeModal(true) }, 'Отмена'),
      h('button', { class: 'btn primary', onclick: async () => { try { await api('PUT', '/api/date-notes', { day, text: input.value, property_id: state.propertyId }); closeModal(); reload(); } catch (ex) { toast(ex.message, true); } } }, 'Сохранить')]);
}
