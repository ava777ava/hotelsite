import { G, api, closeDrawer, downloadCsv, h, icon, addDays, openDrawer, qs, state, todayISO, toast } from './core.js';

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

// Из карточки открываем только проживающих выбранной брони.
export async function stayDialog(booking, trigger) {
  const actions = trigger.parentElement;
  const existing = actions.nextElementSibling;
  if (existing?.classList.contains('booking-stays')) {
    existing.remove();
    trigger.setAttribute('aria-expanded', 'false');
    return;
  }
  if (G.drawerDirty) return toast('Сначала сохраните изменения брони');
  trigger.disabled = true;
  const panel = h('div', { class: 'booking-stays', role: 'status' }, 'Открываем журнал…');
  actions.after(panel);
  trigger.setAttribute('aria-expanded', 'true');
  try {
    const [b] = await api('GET', '/api/residents?' + qs({
      property_id: booking.property_id || state.propertyId, booking_id: booking.id,
      from: booking.check_in, to: booking.check_in,
    }));
    if (!trigger.isConnected) return;
    if (!b || b.id !== booking.id || b.room_id !== booking.room_id || b.status !== 'confirmed' || b.check_in !== booking.check_in || b.check_out !== booking.check_out) {
      panel.textContent = 'Бронь изменилась. Откройте её заново.';
      return;
    }
    const edit = (person, leaving = false) => {
      if (G.drawerDirty) return toast('Сначала сохраните изменения брони');
      editor(b, person, null, leaving);
    };
    panel.replaceChildren(h('strong', {}, '№ ' + b.room + ' · Внесено гостей ' + b.people.length + ' из ' + b.guests_count));
    for (const person of b.people) {
      panel.append(h('div', { class: 'booking-resident' },
        h('span', {}, person.name, h('small', {}, person.departure ? 'Выехал ' + dateText(person.departure) : 'С ' + dateText(person.arrival))),
        person.departure ? null : button('Оформить выезд', () => edit(person, true), 'small')));
    }
    if (b.people.length < b.guests_count) {
      panel.append(b.check_in > todayISO() ? 'Заезд с ' + dateText(b.check_in) :
        button(b.people.length ? 'Добавить гостя' : 'Заселить гостя', () => edit({}), 'primary'));
    }
  } catch (err) { panel.textContent = err.message; }
  finally { trigger.disabled = false; }
}

function editor(b, p, reload, leaving = false) {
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
  const body = h('div', {class: 'stayForm'},
    h('p', {}, 'Только при законном основании. В кадре оставьте ФИО и дату рождения паспорта РФ. Фото обрабатывается на сервере Флигеля. Проверьте также галерею телефона.'),
    photo, scan, message, field('name', 'ФИО как в документе *'), field('country', 'Гражданство *'),
    field('arrival', 'Дата заезда *', 'date', b.check_out <= todayISO() ? '' : todayISO()), field('departure', 'Дата выезда', 'date'),
    field('birth', 'Дата рождения', 'date'),
    h('details', {}, h('summary', {}, 'Реквизиты документа'),field('kind', 'Вид документа, например «Паспорт РФ»'),
    field('number', 'Серия и номер')), h('label', {}, verified, ' Сверено с документом'));
  f.country.placeholder = 'Страна или «Без гражданства»';
  f.name.placeholder = 'Фамилия, имя и отчество';
  scan.prepend(icon('camera'));
  const note = body.querySelector('p');
  const context = h('div', {class:'stayContext'},h('strong',{}, b.guest_name || 'Бронь без имени'),
    h('div',{},icon('calendar'),dateText(b.check_in)+' — '+dateText(b.check_out)));
  body.prepend(context);
  if (leaving) {
    body.replaceChildren(context, h('h2',{},p.name),f.departure.parentElement,verified.parentElement);
    verified.nextSibling.textContent=' Гость выехал, дата верна';
  } else {
    context.after(h('div',{class:'stayScan'},scan,note));
    f.departure.parentElement.hidden=!p.id;
    f.name.parentElement.after(f.birth.parentElement);
  }
  f.arrival.min = b.check_in;
  f.arrival.max = [todayISO(), addDays(b.check_out, -1)].sort()[0];
  f.departure.min = p.arrival || b.check_in;
  f.departure.max = todayISO() < b.check_out ? todayISO() : b.check_out;
  if (leaving) {
    if (!p.departure) f.departure.value = todayISO() <= b.check_out ? todayISO() : '';
    body.append(message);
  }
  if (!leaving && (p.number || p.kind)) body.querySelector('details').open = true;


  body.oninput = e => { if (e.target !== verified) verified.checked = false; };
  async function submit(remove) {
    if (remove && !confirm('Удалить запись из внутреннего журнала?')) return;
    if (!remove) {
      for (const k of ['name','country','arrival',...(leaving?['departure']:[])]) {
        if (!f[k].value.trim()) { f[k].focus(); return toast('Заполните поле «'+f[k].parentElement.textContent.replace('*','').trim()+'»'); }
      }
      if (!verified.checked) return toast(leaving?'Подтвердите дату выезда':'Сверьте сведения с документом');
    }
    save.disabled = true;
    try {
      await api('POST', '/api/residents/' + b.id, { id: p.id, version: p.version, remove,
        ...Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value])) });
      closeDrawer();
      await reload?.();
      toast(remove?'Запись удалена':leaving?'Выезд оформлен':p.id?'Данные обновлены':'Гость заселён');
    } catch (err) { toast(err.message); }
    finally { save.disabled = false; }
  }
  const save = button(leaving ? 'Подтвердить выезд' : p.id ? 'Сохранить изменения' : 'Заселить гостя', () => submit(false), 'primary');
  openDrawer((leaving ? 'Выезд' : p.id ? 'Карточка гостя' : 'Заселение') + ' · № ' + b.room, body, h('div', { class: 'board-tools stayFormActions' },
    p.id && !leaving ? button('Удалить', () => submit(true), 'ghost danger') : null, save), { guard: true });
}

export async function viewResidents(main) {
  const el = (cls, ...children) => h('div', {class: cls}, ...children);
  const date = title => h('input', {class:'input', type:'date', value:todayISO(), 'aria-label':title});
  const from = date('Начало'), to = date('Конец');
  const search = h('input', {class:'input search-field', type:'search', placeholder:'Имя или номер', 'aria-label':'Поиск'});
  const list = el('stayList'), tabs = el('type-filter stayChips'), summary = el('staySummary');
  const property = state.propertyId;
  let filter = 0, rows = [], request = 0, url;
  const exportBtn = button('Excel', () => {
    if (confirm('Скачать записи за выбранный период по всем номерам? Файл содержит персональные данные.')) downloadCsv(url+'&xlsx=1','Проживание.xlsx');
  });
  exportBtn.prepend(icon('download'));
  exportBtn.title = 'Скачать журнал за выбранный период';
  const short = s => new Date(s+'T12:00').toLocaleDateString('ru',{day:'numeric',month:'short'}).replace('.','');
  const period = h('details',{class:'stayPeriod'});
  const caption = h('summary',{class:'btn'});
  const apply = button('Применить',()=>{
    if (!from.value || !to.value || from.value>to.value) return toast('Проверьте начало и конец периода');
    period.open=false;
    load();
  },'primary');
  let start=from.value, end=to.value;
  period.ontoggle=()=>{if(period.open){from.value=start;to.value=end;}};
  function shift(n) {
    period.open=false;
    from.value=to.value=n?addDays(n<0?start:end,n):todayISO();
    load();
  }
  period.append(caption,el('card stayRange',h('label',{},'Начало',from),h('label',{},'Конец',to),
    el('board-tools',button('Сегодня',()=>shift(0)),apply)));
  const arrow=(n,label)=>{
    const btn=button(icon(n<0?'left':'right'),()=>shift(n),'icon');
    btn.setAttribute('aria-label',label);
    return btn;
  };
  const dates=el('stayDates',arrow(-1,'Предыдущий день'),period,arrow(1,'Следующий день'));
  const labelDate=s=>new Date(s+'T12:00').toLocaleDateString('ru',{day:'numeric',month:'long'});
  const footer=el('stayFooter');
  function render() {
    const missing = b => Math.max(0,b.guests_count-b.people.length);
    const due = b => b.check_out<=todayISO() && b.people.some(p=>!p.departure);
    const groups = [rows,rows.filter(missing),rows.filter(due),rows.filter(b=>b.people.length && b.people.every(p=>p.departure) && !missing(b))];
    const n = rows.reduce((sum,b)=>sum+missing(b),0);
    summary.textContent = n ? 'Осталось заселить: ' + n : 'Все гости внесены';
    const names=['Все брони','Заселение','К выезду','Выехали'];
    tabs.replaceChildren(...names.map((t,i)=>h('button',{type:'button',class:'chip'+(filter===i?' on':''),
      'aria-pressed':filter===i,onclick:()=>{filter=i;render();}},icon(['list','checkIn','checkOut','tasks'][i]),t,h('b',{},groups[i].length))));
    exportBtn.disabled=!rows.some(b=>b.people.length);
    const query=search.value.trim().toLowerCase();
    let shown=0;
    footer.replaceChildren();
    const body=h('tbody');
    const labels=['Номер','Бронь на имя','Даты проживания','Гости','Статус',''];
    const cell=(i,value)=>h('td',{'data-l':labels[i]||null,class:i===5?'wide':''},value);
    list.replaceChildren(el('table-wrap',h('table',{class:'list stayTable'},
      h('thead',{},h('tr',{},labels.map(text=>h('th',{},text)))),body)));
    for (const b of groups[filter].filter(b=>[b.room,b.guest_name,...b.people.map(p=>p.name)].join(' ').toLowerCase().includes(query))
      .sort((a,b)=>Number(!!missing(b))-Number(!!missing(a)) || Number(due(b))-Number(due(a)))) {
      shown++;
      const people=el('stayPeople');
      const done=b.people.length && b.people.every(p=>p.departure) && !missing(b);
      const add = missing(b)>0 && b.status==='confirmed' && b.check_in<=todayISO();
      const card=h('tr',{class:'stayBooking'},cell(0,h('strong',{class:'stayRoom'},b.room)),cell(1,b.guest_name||'Без имени'),
        cell(2,short(b.check_in)+' — '+short(b.check_out)),cell(3,el('stayCount',icon('user'),h('span',{},h('b',{},b.people.length), ' / '+b.guests_count))),
        cell(4,h('span',{class:'pill '+(missing(b)?'warn':done?'none':due(b)?'bad':'ok')},
          missing(b)?(b.check_in>todayISO()?'Ожидается':b.people.length?'Ждём ещё '+missing(b):'Ждём заезда'):done?'Выезд завершён':due(b)?'К выезду':'Проживание')));
      const details=h('tr',{class:'stayDetails',hidden:true},h('td',{colspan:6,class:'wide'},people));
      const toggle=button('Гости',()=>{
        details.hidden=!details.hidden;
        toggle.textContent=details.hidden?'Гости':'Свернуть';
        toggle.setAttribute('aria-expanded',String(!details.hidden));
      },'small ghost stayToggle');
      toggle.setAttribute('aria-expanded','false');
      for(const p of b.people) people.append(el('stayPerson',icon('user'),el('',h('strong',{},p.name),el('muted',dateText(p.arrival)+(p.departure?' — '+dateText(p.departure):' · Проживает'))),
        button('Изменить',()=>editor(b,p,load)),p.departure?null:button('Оформить выезд',()=>editor(b,p,load,true))));
      const active=b.people.filter(p=>!p.departure);
      card.append(cell(5,el('stayActions',b.people.length?toggle:null,
        add?button(b.people.length?'Добавить гостя':'Заселить',()=>editor(b,{},load),'primary small'):
        due(b)?button('Оформить выезд',()=>active.length===1?editor(b,active[0],load,true):toggle.click(),'small'):
        !b.people.length?'Заезд '+short(b.check_in):null)));
      if (add) card.querySelector('.primary').prepend(icon(b.people.length?'plus':'checkIn'));
      body.append(card,details);
    }
    if(!shown) {
      list.replaceChildren(el('stayEmpty',icon(query?'search':'tasks'),h('h2',{},query?'Гость не найден':filter===1?'Все гости внесены':filter===2?'Выездов нет':'Нет записей за период'),
        button('Показать все брони',()=>{filter=0;search.value='';if(!rows.length)shift(0);else render();})));
    } else {
      footer.append(h('span',{},'Показано броней: '+shown+' из '+rows.length),summary);
    }
  }
  async function load(){
    start=from.value;end=to.value;
    caption.replaceChildren(icon('calendar'), start===end?(start===todayISO()?'Сегодня, ':'')+labelDate(start):short(start)+' — '+short(end));
    footer.replaceChildren();
    const current=++request;
    exportBtn.disabled=true;
    rows=[]; tabs.replaceChildren(); summary.textContent=''; list.textContent='Загрузка…';
    url='/api/residents?'+qs({property_id:property,from:from.value,to:to.value});
    try{
      const data=await api('GET',url);
      if(current===request){rows=data;render();}
    }catch(err){if(current===request)list.textContent=err.message;}
  }
  search.oninput=render;
  period.onkeydown=e=>{if(e.key==='Escape')period.open=false;};
  main.addEventListener('click',e=>{if(!period.contains(e.target))period.open=false;});

  main.append(el('page-head stayTitle',h('h1',{},'Журнал проживания'),exportBtn),
    el('stayTools',dates,el('staySearch',icon('search'),search)),
    el('card stayPanel',tabs,list,footer),
    h('details',{class:'stayHelp'},h('summary',{},icon('help'),'Как вести журнал и уведомлять МВД',icon('right')),
      h('p',{},'Выберите период по датам брони. Вносите каждого гостя отдельно, включая детей. Для исправления данных или досрочного выезда откройте «Гости». Excel содержит все записи за период.'),
      h('p',{},'Журнал не отправляет сведения в МВД. Для граждан РФ уточните применимость гостиничного порядка и исключений по статье 5 Закона № 5242-1. Для иностранных граждан сразу проверьте сроки по статьям 20–23 Закона № 109-ФЗ.')));
  await load();
}
