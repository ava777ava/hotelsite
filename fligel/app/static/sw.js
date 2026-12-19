// Служебный скрипт «Флигеля»: приложение открывается без интернета (последняя шахматка, «Сегодня», уборка —
// только для чтения). Ответы API кладутся в кэш браузера на этом устройстве и стираются при выходе из аккаунта.
const SHELL = 'fligel-shell-v14';
const API = 'fligel-api-v2';
// Модули интерфейса (static/admin/*.js) должны быть здесь все — это проверяет тест
const SHELL_FILES = ['/app/', '/static/admin/analytics.js', '/static/admin/app.js', '/static/admin/autopilot.js', '/static/admin/autoprice.js', '/static/admin/auth.js', '/static/admin/board.js', '/static/admin/booking.js', '/static/admin/billing.js', '/static/admin/bookings.js', '/static/admin/channels.js', '/static/admin/cleaning.js', '/static/admin/core.js', '/static/admin/finance.js', '/static/admin/guests.js', '/static/admin/help.js', '/static/admin/integrations.js', '/static/admin/invoice.js', '/static/admin/household.js', '/static/admin/notifications.js', '/static/admin/owner.js', '/static/admin/profile.js', '/static/admin/rates.js', '/static/admin/residents.js', '/static/admin/reviews.js', '/static/admin/reports.js', '/static/admin/settings.js', '/static/admin/syncstate.js', '/static/admin/tasks.js', '/static/admin/today.js', '/static/admin/ui.js', '/static/admin/app.css', '/static/admin/fonts/onest-cyrillic-wght-normal.woff2', '/static/admin/fonts/onest-latin-wght-normal.woff2', '/manifest.webmanifest', '/static/icons/icon.svg', '/static/icons/app-calendar.svg', '/static/icons/app-calendar-180.png', '/static/icons/app-calendar-192.png', '/static/icons/app-calendar-512.png', '/static/icons/app-maskable-512.png',
  '/static/admin/desk.css', '/static/admin/coast.svg',
  '/static/welcome/welcome.css', '/static/welcome/access.css', '/static/welcome/house.js',
  '/static/welcome/guesthouse.webp', '/static/welcome/vane.svg',
  '/static/welcome/cormorant-garamond-cyrillic-wght-normal.woff2', '/static/welcome/cormorant-garamond-latin-wght-normal.woff2',
  '/static/welcome/cormorant-garamond-cyrillic-wght-italic.woff2', '/static/welcome/cormorant-garamond-latin-wght-italic.woff2',
];
// Только экраны для чтения; всё остальное (изменения, отчёты, экспорт) всегда идёт напрямую на сервер
const API_READABLE = /^\/api\/(board|today|me|housekeeping|properties\/[0-9a-f-]+|bookings|notifications|badges|landlord\/(board|report|properties))(\?.*)?$/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('fligel-') && ![SHELL, API].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// В Cache Storage не сохраняем заголовок Authorization и параметры поиска гостей.
// Одна и та же ссылка в двух сессиях получает разные ключи.
async function privateKey(req) {
  const input = req.headers.get('Authorization') + '\n' + req.url;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return '/__offline__/' + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function networkFirst(req, cacheName, stamp) {
  let cache, key;
  try {
    cache = await caches.open(cacheName);
    key = stamp ? await privateKey(req) : req;
  } catch { return fetch(req); }

  let res;
  try {
    res = await fetch(req);
  } catch (err) {
    const hit = await cache.match(key);
    if (!hit) throw err;
    if (!stamp) return hit;
    const headers = new Headers(hit.headers);
    headers.set('X-From-Cache', '1');
    return new Response(hit.body, { status: hit.status, headers });
  }
  // Ошибка записи (например, диск заполнен) не должна подменять свежий ответ старым.
  try {
    if (res.ok && !res.redirected) {
      const copy = res.clone();
      if (stamp) {
        if (!res.headers.get('Content-Type')?.includes('application/json')) return res;
        const headers = new Headers(res.headers);
        headers.set('X-Cached-At', String(Date.now()));
        await cache.put(key, new Response(copy.body, { status: res.status, headers }));
      } else {
        await cache.put(key, copy);
      }
    } else if (stamp && [401, 403, 404].includes(res.status)) {
      await cache.delete(key);
    }
  } catch { /* кэш необязателен */ }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    if (req.headers.has('Authorization') && API_READABLE.test(url.pathname + url.search)) e.respondWith(networkFirst(req, API, true));
    return;
  }
  if (url.pathname === '/app/' || url.pathname.startsWith('/static/') || url.pathname === '/manifest.webmanifest') e.respondWith(networkFirst(req, SHELL, false));
});
