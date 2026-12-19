// Флигель — интерфейс администратора (раздел «вход и регистрация»). ES-модуль без сборки.
import { currentRoute, render } from './app.js';
import { api, h, icon, openDrawer, pad, state, store, toast } from './core.js';
import { count } from './ui.js';

// ---------- вход и регистрация ----------
function authShell(...children) {
  return h('main', { class: 'welcome auth' },
    h('div', { class: 'auth-art' },
      h('a', { class: 'auth-wordmark', href: '/', 'aria-label': 'Флигель, на главную' }, 'Флигель'),
      h('div', { class: 'auth-calendar', 'aria-hidden': 'true' },
        h('div', { class: 'auth-calendar-top' }, h('span', {}, 'РАСПИСАНИЕ'), h('span', { class: 'auth-calendar-status' }, '')),
        h('div', { class: 'auth-calendar-month' }, 'Май', h('span', {}, '2026')),
        h('div', { class: 'auth-calendar-grid' },
          ...['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24'].map((day, i) =>
            h('span', { class: `auth-calendar-day${i === 9 ? ' booked' : i === 13 ? ' arrival' : ''}` }, day))),
        h('div', { class: 'auth-calendar-foot' }, h('span', {}, 'Заезды'), h('b', {}, 'Сегодня · 2')))),
    h('div', { class: 'auth-form' }, h('div', { class: 'auth-inner' }, children)));
}

const symbols = {
  account_name: '<path d="M3 21h18M6 21V4h12v17M10 8h1m2 0h1m-4 4h1m2 0h1m-4 9v-5h4v5"/>',
  email: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  password: '<rect x="5" y="10" width="14" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M3 3l18 18"/>',
};
function fieldIcon(name) {
  if (name === 'name') return icon('user');
  return h('span', { html: '<svg viewBox="0 0 24 24" aria-hidden="true">' + symbols[name] + '</svg>' }).firstChild;
}

function authField(input, label, extra) {
  const key = input.name;
  input.id = 'auth-' + key;
  let toggle;
  if (key === 'password') {
    toggle = h('button', {
      type: 'button', class: 'reveal', 'aria-label': 'Показать пароль',
      onclick: () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        toggle.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
      },
    }, fieldIcon('eye'));
  }
  return h('div', { class: 'auth-field' },
    h('div', { class: 'auth-label' }, h('label', { for: input.id }, label), extra),
    h('div', { class: 'auth-control' }, fieldIcon(key), input, toggle));
}

export function viewAuth() {
  const login = location.hash !== '#register';
  const err = h('div', { class: 'note bad', role: 'alert', hidden: true });
  const fields = {};
  const field = (name, label, placeholder, autocomplete, type = 'text', extra) => {
    const input = h('input', {
      class: 'input', type, name, placeholder, autocomplete, required: true,
      minlength: autocomplete === 'new-password' ? 8 : null,
    });
    input.addEventListener('input', () => input.classList.remove('invalid'));
    fields[name] = input;
    return authField(input, label, extra);
  };
  const submit = h('button', { class: 'wide-button', type: 'submit' }, login ? 'Войти' : 'Создать аккаунт');
  const form = h('form', {
    class: login ? 'login' : 'register',
    onsubmit: async (e) => {
      e.preventDefault();
      submit.disabled = true;
      err.hidden = true;
      try {
        const payload = Object.fromEntries(Object.entries(fields).map(([k, el]) => [k, el.value]));
        const res = await api('POST', login ? '/api/auth/login' : '/api/auth/register', payload);
        store.set('token', res.token);
        state.me = await api('GET', '/api/me');
        location.hash = '#/' + currentRoute();
        render();
      } catch (ex) {
        err.textContent = ex.message;
        err.hidden = false;
        fields[ex.data?.field]?.classList.add('invalid');
      } finally { submit.disabled = false; }
    },
  },
  h('div', { class: 'auth-caption' }, login ? 'Личный кабинет' : 'Регистрация'),
  h('h1', {}, login ? ['С ', h('em', {}, 'возвращением')] : ['Создайте ', h('em', {}, 'аккаунт')]),
  err,
  login ? null : [
    field('account_name', 'Название объекта или компании', 'Гостевой дом «Чайка»', 'organization'),
    field('name', 'Ваше имя', 'Например, Анна', 'name'),
  ],
  field('email', 'Электронная почта', 'name@example.ru', 'email', 'email'),
  field('password', 'Пароль', login ? 'Введите пароль' : 'Не менее 8 символов', login ? 'current-password' : 'new-password', 'password',
    login ? h('button', { type: 'button', class: 'forgot', onclick: () => forgotPasswordDrawer(fields.email.value) }, 'Забыли пароль?') : null),
  submit,
  login ? null : h('p', { class: 'auth-legal' },
    'Регистрируясь, вы принимаете ', h('a', { href: '/legal/terms', target: '_blank', rel: 'noopener' }, 'условия использования'),
    ', ', h('a', { href: '/legal/privacy', target: '_blank', rel: 'noopener' }, 'политику конфиденциальности'),
    ' и даёте ', h('a', { href: '/legal/pdn-consent', target: '_blank', rel: 'noopener' }, 'согласие на обработку персональных данных'), '.'),
  h('div', { class: 'auth-switch' }, login ? 'Ещё нет аккаунта? ' : 'Уже есть аккаунт? ',
    login ? h('a', { href: '#register' }, 'Зарегистрироваться') : h('a', { href: '#' }, 'Войти')));
  return authShell(form);
}

export function forgotPasswordDrawer(prefillEmail) {
  const err = h('div', { class: 'note bad', style: { display: 'none' } });
  const ok = h('div', { class: 'note ok', style: { display: 'none' } });
  const email = h('input', { class: 'input', type: 'email', required: true, value: prefillEmail || '' });
  const submit = h('button', { class: 'btn primary', onclick: async () => {
    submit.disabled = true; err.style.display = 'none';
    try {
      const r = await api('POST', '/api/auth/forgot-password', { email: email.value });
      ok.textContent = r.message; ok.style.display = 'block'; email.disabled = true; submit.disabled = true;
    } catch (ex) { err.textContent = ex.message; err.style.display = 'block'; submit.disabled = false; }
  } }, 'Отправить ссылку');
  openDrawer('Восстановление пароля', h('div', {}, err, ok,
    h('label', { class: 'field' }, h('span', {}, 'Email'), email)), [h('span', { class: 'spacer' }), submit]);
}

export function viewResetPassword() {
  const token = new URLSearchParams(location.hash.split('?')[1] || '').get('token') || '';
  const err = h('div', { class: 'note bad', role: 'alert', hidden: !!token },
    token ? '' : 'В ссылке нет кода. Запросите восстановление пароля заново.');
  const ok = h('div', { class: 'note ok', role: 'status', hidden: true });
  const password = h('input', { class: 'input', name: 'password', type: 'password', autocomplete: 'new-password',
    placeholder: 'Не менее 8 символов', minlength: 8, required: true });
  const submit = h('button', { class: 'wide-button', type: 'submit', disabled: !token }, 'Сохранить');
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    err.hidden = true;
    submit.disabled = true;
    try {
      const r = await api('POST', '/api/auth/reset-password', { token, password: password.value });
      ok.textContent = r.message;
      ok.hidden = false;
      form.hidden = true;
      setTimeout(() => { location.hash = ''; }, 2500);
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      submit.disabled = false;
    }
  } },
  h('div', { class: 'auth-caption' }, 'Восстановление доступа'),
  h('h1', {}, 'Новый ', h('em', {}, 'пароль')),
  err, authField(password, 'Пароль'), submit,
  h('div', { class: 'auth-switch' }, h('a', { href: '#' }, 'Вернуться ко входу')));
  return authShell(form, ok);
}

// ---------- мастер первого запуска ----------
export function viewWizard() {
  const types = [{ name: 'Стандарт', count: 8, capacity: 2, base_price: 3500 }, { name: 'Делюкс', count: 4, capacity: 3, base_price: 5500 }];
  const f = {};
  const list = h('div');
  const total = h('span', { class: 'muted' });
  const err = h('div', { class: 'note bad', style: { display: 'none' } });
  const drawTypes = () => {
    list.innerHTML = '';
    types.forEach((t, i) => {
      const inp = (key, label, type = 'text') => h('label', { class: 'field' }, h('span', {}, label),
        h('input', { class: 'input', type, value: t[key], min: type === 'number' ? 0 : null, oninput: (e) => { t[key] = e.target.value; recount(); } }));
      list.append(h('div', { class: 'type-row' }, inp('name', 'Категория'), inp('count', 'Номеров', 'number'),
        inp('capacity', 'Гостей', 'number'), inp('base_price', 'Цена за ночь', 'number'),
        h('button', { class: 'btn icon ghost del', type: 'button', title: 'Убрать категорию', 'aria-label': 'Убрать категорию', style: { marginBottom: '10px' }, disabled: types.length === 1,
          onclick: () => { types.splice(i, 1); drawTypes(); } }, icon('close'))));
    });
    recount();
  };
  const recount = () => { const n = types.reduce((s, t) => s + (Number(t.count) || 0), 0); total.textContent = `Всего номеров: ${n}. Нумерация с ${f.first?.value || 101}.`; };
  const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Создать шахматку');
  const form = h('form', {
    class: 'card card-pad',
    onsubmit: async (e) => {
      e.preventDefault(); submit.disabled = true; err.style.display = 'none';
      try {
        const prop = await api('POST', '/api/setup', {
          name: f.name.value, address: f.address.value, phone: f.phone.value, first_number: f.first.value, room_types: types,
        });
        state.me = await api('GET', '/api/me');
        state.propertyId = prop.id; store.set('propertyId', prop.id);
        location.hash = '#/board'; render();
        toast('Готово: номера созданы');
      } catch (ex) { err.textContent = ex.message; err.style.display = 'block'; } finally { submit.disabled = false; }
    },
  },
  h('h2', { style: { marginBottom: '14px' } }, 'Объект'),
  err,
  h('label', { class: 'field' }, h('span', {}, 'Название'), f.name = h('input', { class: 'input', required: true, value: state.me.account_name })),
  h('div', { class: 'row2' },
    h('label', { class: 'field' }, h('span', {}, 'Адрес'), f.address = h('input', { class: 'input' })),
    h('label', { class: 'field' }, h('span', {}, 'Телефон для гостей'), f.phone = h('input', { class: 'input', type: 'tel' }))),
  h('h2', { style: { margin: '10px 0 14px' } }, 'Номера'),
  list,
  h('div', { style: { display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', margin: '4px 0 18px' } },
    h('button', { class: 'btn small', type: 'button', onclick: () => { types.push({ name: '', count: 1, capacity: 2, base_price: 3000 }); drawTypes(); } }, icon('plus'), 'Категория'),
    h('label', { class: 'check small' }, 'Первый номер', f.first = h('input', { class: 'input', type: 'number', value: 101, style: { width: '90px', height: '32px' }, oninput: recount })),
    total),
  submit);
  drawTypes();
  return h('div', { class: 'wizard' },
    h('div', { class: 'brand', style: { marginBottom: '18px', padding: 0 } }, h('div', { class: 'brand-mark' }), h('div', { class: 'brand-name', style: { color: 'var(--ink)' } }, 'Флигель')),
    h('h1', { style: { marginBottom: '6px' } }, 'Добавим ваш объект'),
    h('p', { class: 'muted', style: { marginTop: 0, marginBottom: '20px' } }, 'Категории номеров и цены можно поменять потом в настройках.'),
    form);
}
