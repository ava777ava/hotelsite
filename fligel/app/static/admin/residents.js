import { api, closeDrawer, downloadCsv, h, icon, openDrawer, qs, state, todayISO, toast } from './core.js';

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
  const body = h('div', { style: { display: 'grid', gap: '12px', gridTemplateColumns: 'minmax(0,1fr)' } },
    h('p', {}, 'Только при законном основании. В кадре оставьте ФИО и дату рождения паспорта РФ. Фото обрабатывается на сервере Флигеля. Проверьте также галерею телефона.'),
    photo, scan, message, field('name', 'ФИО как в документе *'), field('country', 'Гражданство или «Без гражданства» *'),
    field('arrival', 'Фактический заезд *', 'date', todayISO()), field('departure', 'Выезд по факту', 'date'),
    h('details', {}, h('summary', {}, 'Дата рождения и документ'),
    field('birth', 'Дата рождения', 'date'), field('kind', 'Вид документа, например «Паспорт РФ»'),
    field('number', 'Серия и номер')), h('label', {}, verified, ' Сверено с документом'));
  body.className = 'stayForm';
  if (leaving) f.departure.value = todayISO();
  if (p.birth || p.number || p.kind) body.querySelector('details').open = true;

  scan.addEventListener('click', () => body.querySelector('details').open = true);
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
  const save = button(leaving ? 'Подтвердить выезд' : p.id ? 'Сохранить изменения' : 'Заселить гостя', () => submit(false), 'primary');
  openDrawer((leaving ? 'Выезд' : p.id ? 'Карточка гостя' : 'Заселение') + ' · № ' + b.room, body, h('div', { class: 'board-tools' },
    p.id ? button('Удалить', () => submit(true)) : null, save), { guard: true });
}

export async function viewResidents(main) {
  const el = (cls, ...children) => h('div', {class: cls}, ...children);
  const date = title => h('input', {class:'input', type:'date', value:todayISO(), 'aria-label':title});
  const from = date('Начало'), to = date('Конец');
  const search = h('input', {class:'input search-field', type:'search', placeholder:'Имя или номер комнаты', 'aria-label':'Поиск'});
  const list = el('stayList'), tabs = el('type-filter stayChips'), summary = el('pill none num');
  const property = state.propertyId;
  let filter = 0, rows = [], request = 0, url;
  const exportBtn = button('Excel', () => {
    if (confirm('Скачать записи за выбранный период по всем номерам? Файл содержит персональные данные.')) downloadCsv(url+'&xlsx=1','Проживание.xlsx');
  });
  exportBtn.prepend(icon('download'));
  const short = s => new Date(s+'T12:00').toLocaleDateString('ru',{day:'numeric',month:'short'}).replace('.','');
  function render() {
    const missing = b => Math.max(0,b.guests_count-b.people.length);
    const due = b => b.check_out<=todayISO() && b.people.some(p=>!p.departure);
    const groups = [rows,rows.filter(missing),rows.filter(due),rows.filter(b=>b.people.length && b.people.every(p=>p.departure) && !missing(b))];
    const n = rows.reduce((sum,b)=>sum+missing(b),0);
    summary.textContent = n ? 'Осталось заселить: ' + n : 'Все гости внесены';
    if (!rows.length) summary.textContent='Броней за этот период нет';
    if (!groups[filter].length) filter=0;
    tabs.replaceChildren(...['Все номера','Заселение','К выезду','Выехали'].map((t,i)=>{
      const btn=h('button',{type:'button',class:'chip'+(filter===i?' on':''),onclick:()=>{filter=i;render();}},t+' · '+groups[i].length);
      btn.disabled=!groups[i].length;
      return btn;
    }));
    exportBtn.disabled=!rows.some(b=>b.people.length);
    const query=search.value.trim().toLowerCase();
    const body=h('tbody');
    const labels=['Номер','Бронь на имя','Период','Заселено','Статус',''];
    const cell=(i,value)=>h('td',{'data-l':labels[i]||null,class:i===5?'wide':''},value);
    list.replaceChildren(el('table-wrap',h('table',{class:'list cards-mobile'},
      h('thead',{},h('tr',{},labels.map(text=>h('th',{},text)))),body)));
    for (const b of groups[filter].filter(b=>[b.room,b.guest_name,...b.people.map(p=>p.name)].join(' ').toLowerCase().includes(query))
      .sort((a,b)=>Number(!!missing(b))-Number(!!missing(a)) || Number(due(b))-Number(due(a)))) {
      const people=el('stayPeople');
      const done=b.people.length && b.people.every(p=>p.departure) && !missing(b);
      const add = missing(b)>0 && b.status==='confirmed' && b.check_in<=todayISO();
      const card=h('tr',{},cell(0,h('strong',{},b.room)),cell(1,b.guest_name||'Без имени'),
        cell(2,short(b.check_in)+' — '+short(b.check_out)),cell(3,b.people.length+' из '+b.guests_count),
        cell(4,h('span',{class:'pill '+(missing(b)?'warn':done?'none':due(b)?'bad':'ok')},
          missing(b)?'Ждём ещё: '+missing(b):done?'Выехали':due(b)?'К выезду':'Проживают')));
      const details=h('tr',{class:'stayDetails',hidden:true},h('td',{colspan:6,class:'wide'},people));
      const toggle=button('Гости ⌄',()=>{
        details.hidden=!details.hidden;
        toggle.textContent=details.hidden?'Гости ⌄':'Свернуть ⌃';
        toggle.setAttribute('aria-expanded',String(!details.hidden));
      },'small');
      for(const p of b.people) people.append(el('stayPerson',el('',p.name,el('muted',dateText(p.arrival)+(p.departure?' — '+dateText(p.departure):' · Проживает'))),
        button('Изменить',()=>editor(b,p,load)),p.departure?null:button('Оформить выезд',()=>editor(b,p,load,true))));
      const active=b.people.filter(p=>!p.departure);
      card.append(cell(5,el('stayActions',b.people.length?toggle:null,
        add?button(b.people.length?'+ Добавить гостя':'Заселить',()=>editor(b,{},load),'primary'):
        due(b)?button('Оформить выезд',()=>active.length===1?editor(b,active[0],load,true):toggle.click(),'primary'):
        !b.people.length?'Заезд '+short(b.check_in):null)));
      body.append(card,details);
    }
    if(!body.children.length) list.replaceChildren(el('empty','Нет совпадений. Проверьте даты и поиск.'));
  }
  async function load(){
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
  from.onchange=to.onchange=load;
  main.append(el('page-head stayTitle',h('h1',{},'Журнал проживания'),exportBtn),
    el('board-tools stayTools',search,from,'—',to,button('Сегодня',()=>{from.value=to.value=todayISO();load();})),
    tabs,el('card',el('card-head',h('h2',{},'Заселение и выезд'),summary),list),
    h('details',{class:'stayHelp'},h('summary',{},'Как вести журнал и уведомлять МВД'),
      h('p',{},'Выберите период по датам брони. Вносите каждого гостя отдельно, включая детей. Для исправления данных или досрочного выезда откройте «Гости». Excel содержит все записи за период.'),
      h('p',{},'Журнал не отправляет сведения в МВД. Для граждан РФ уточните применимость гостиничного порядка и исключений по статье 5 Закона № 5242-1. Для иностранных граждан сразу проверьте сроки по статьям 20–23 Закона № 109-ФЗ.')));
  await load();
}
