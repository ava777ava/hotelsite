import { api, closeDrawer, downloadCsv, h, openDrawer, qs, state, todayISO, toast } from './core.js';

const button = (text, onclick, cls = '') => h('button', { class: 'btn ' + cls, type: 'button', onclick }, text);
const dateText = s => s.split('-').reverse().join('.');

async function recognize(file) {
  const img = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  const image = canvas.toDataURL('image/jpeg', 0.84).split(',')[1];
  canvas.width = 0;
  return api('POST', '/api/residents/scan', { image });
}

function editor(b, p, reload) {
  const f = {};
  const field = (key, label, type = 'text', initial = '') => {
    f[key] = h('input', { class: 'input', type, autocomplete: 'off', value: p[key] ?? initial, maxlength: 160 });
    return h('label', {}, label, f[key]);
  };
  const message = h('div', { role: 'status' });
  const verified = h('input', { type: 'checkbox' });
  const photo = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
  const scan = button('Сфотографировать страницу с ФИО', () => photo.click());
  photo.onchange = async () => {
    const file = photo.files[0];
    photo.value = '';
    if (!file) return;
    save.disabled = scan.disabled = true;
    message.textContent = 'Распознаём…';
    try {
      const result = await recognize(file);
      for (const key of ['name', 'birth']) if (result[key]) f[key].value = result[key];
      verified.checked = false;
      message.textContent = result.name || result.birth ? 'Проверьте каждое поле по оригиналу.' : 'Не удалось прочитать данные. Заполните вручную.';
    } catch (err) { message.textContent = err.message; }
    finally { save.disabled = scan.disabled = false; }
  };
  const body = h('div', { style: { display: 'grid', gap: '12px', gridTemplateColumns: 'minmax(0,1fr)' } },
    h('p', {}, 'Только при законном основании. В кадре оставьте ФИО и дату рождения паспорта РФ. Фото обрабатывается на сервере Флигеля. Проверьте также галерею телефона.'),
    photo, scan, message, field('name', 'ФИО как в документе *'), field('country', 'Гражданство или «Без гражданства» *'),
    field('arrival', 'Фактический заезд *', 'date', todayISO()), field('departure', 'Фактический выезд (при выбытии)', 'date'),
    h('small', {}, 'Дополнительные сведения заполняйте только при необходимости.'),
    field('birth', 'Дата рождения', 'date'), field('kind', 'Вид документа, например «Паспорт РФ»'),
    field('number', 'Серия и номер'), h('label', {}, verified, ' Сверено с документом'));
  body.oninput = e => { if (e.target !== verified) verified.checked = false; };
  async function submit(remove) {
    if (remove && !confirm('Удалить запись из внутреннего журнала?')) return;
    if (!remove && !verified.checked) return toast('Сверьте сведения с документом');
    save.disabled = true;
    try {
      await api('POST', '/api/residents/' + b.id, { id: p.id, version: p.version, remove,
        ...Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value])) });
      closeDrawer();
      await reload();
    } catch (err) { toast(err.message); }
    finally { save.disabled = false; }
  }
  const save = button('Сохранить', () => submit(false), 'primary');
  openDrawer('Номер ' + b.room, body, h('div', { class: 'board-tools' },
    p.id ? button('Удалить', () => submit(true)) : null, save), { guard: true });
}

export async function viewResidents(main) {
  const dateInput = title => h('input', { type: 'date', class: 'input', value: todayISO(), 'aria-label': title });
  const from = dateInput('Начало'), to = dateInput('Конец');
  const list = h('div', { style: { display: 'grid', gap: '12px', gridTemplateColumns: 'minmax(0,1fr)' } });
  const property = state.propertyId;
  let ticket = 0;
  async function load() {
    const current = ++ticket;
    const url = '/api/residents?' + qs({ property_id: property, from: from.value, to: to.value });
    list.textContent = 'Загрузка…';
    try {
      const rows = await api('GET', url);
      if (current !== ticket) return;
      list.replaceChildren();
      if (!rows.length) { list.textContent = 'За этот период нет подтверждённых броней или записей.'; return; }
      const total = rows.reduce((n, b) => n + b.people.length, 0);
      if (total) list.append(button('Скачать Excel · ' + total, () => {
        if (confirm('В файле будут персональные данные без шифрования. Скачать?')) downloadCsv(url + '&xlsx=1', 'Проживание.xlsx');
      }));
      for (const b of rows) {
        const card = h('div', { class: 'card', style: { padding: '16px', overflowWrap: 'anywhere' } },
          h('strong', {}, '№ ' + b.room + ' · ' + (b.guest_name || 'Без имени')),
          h('p', {}, dateText(b.check_in) + ' — ' + dateText(b.check_out) + ' · Внесено ' + b.people.length + ' из ' + b.guests_count));
        for (const p of b.people) {
          card.append(h('p', {}, button(p.name + ' · Изменить', () => editor(b, p, load), 'small'),
            ' ' + dateText(p.arrival) + (p.departure ? ' — ' + dateText(p.departure) : ' · Выезд не отмечен')));
        }
        if (b.status !== 'confirmed') card.append('Проверьте статус брони');
        else if (b.people.length < b.guests_count && b.check_in <= todayISO()) card.append(button('Добавить проживающего', () => editor(b, {}, load), 'primary'));
        list.append(card);
      }
    } catch (err) { if (current === ticket) list.textContent = err.message; }
  }
  main.append(h('h1', {}, 'Журнал проживания'),
    h('p', {}, 'Внутренний учёт по датам брони, включая день выезда. Вносите каждого гостя отдельно, включая детей.'),
    h('p', {}, 'Сведения не отправляются в МВД. Для иностранцев сразу проверьте сроки уведомлений о прибытии и убытии.'),
    h('details', { class: 'card', style: { padding: '14px', marginBottom: '14px' } },
      h('summary', {}, 'Как вести журнал и когда обращаться в МВД'),
      h('p', {}, 'При заселении сверьте документ каждого человека. Укажите день фактического прибытия. При выезде откройте «Изменить» и внесите день выбытия. Сохраняйте подтверждения подачи отдельно.'),
      h('p', {}, 'Граждане РФ. Уточните в подразделении по вопросам миграции, применяется ли к объекту гостиничный порядок. Если да, общий срок передачи сведений о прибытии и выбытии составляет сутки. Есть исключения, в том числе по регистрации в том же регионе. Статья 5 Закона № 5242-1.'),
      h('p', {}, 'Иностранцы. Для средств размещения по общему правилу уведомите о прибытии в течение следующего рабочего дня, об убытии — не позднее 12 часов следующего рабочего дня. Уточните применимые исключения. Статьи 20, 22 и 23 Закона № 109-ФЗ.')),
    h('div', { class: 'board-tools' }, h('label', {}, 'С ', from), h('label', {}, 'По ', to)), list);
  from.onchange = to.onchange = load;
  await load();
}
