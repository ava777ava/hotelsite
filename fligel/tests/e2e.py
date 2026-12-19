"""Сквозные сценарии «как человек» в настоящем браузере (для CI и ручной проверки).

Запуск (чистая база, сервер на localhost:8000):  python tests/e2e.py [http://localhost:8000]

1) Владелец: регистрация → создание объекта → бронь с оплатой → отчёт показывает выручку → шахматка не даёт занять тот же номер.
2) Гость: страница бронирования → заявка → администратор видит заявку и подтверждает → бронь в шахматке подтверждена.
Каждый сценарий — на компьютере (1280 px) и на телефоне (390 px)."""
import os
import sys
import time

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sys.exit("Нужен playwright: pip install playwright && playwright install chromium")

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000").rstrip("/")
# Браузер и сервер должны одинаково определять день заезда в полночь по времени гостиницы.
HOTEL_TIMEZONE = os.environ.get("APP_TIMEZONE", "Europe/Moscow").strip() or "Europe/Moscow"
VIEWPORTS = {"компьютер": {"width": 1280, "height": 800}, "телефон": {"width": 390, "height": 844}}


def scenario(browser, label, vp, problems):
    mobile = label == "телефон"
    stamp = f"{int(time.time())}{'m' if mobile else 'd'}"
    email, password = f"e2e{stamp}@example.ru", "e2e-password-1"
    ctx = browser.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, timezone_id=HOTEL_TIMEZONE)
    page = ctx.new_page()
    page.on("pageerror", lambda e: problems.append(f"[{label}] ошибка скрипта: {e}"))
    page.on("console", lambda m: problems.append(f"[{label}] консоль: {m.text}") if m.type == "error" else None)

    def step(name):
        print(f"  [{label}] {name}")

    # ---- 1. владелец ----
    step("главная, пример шахматки и вход")
    page.goto(f"{BASE}/", wait_until="networkidle")
    page.locator(".flight-control").click()
    page.get_by_role("button", name="Продолжить анимацию").click()
    page.get_by_role("button", name="Загрузка", exact=True).click()
    page.wait_for_selector("#occupancy:visible")
    page.get_by_role("button", name="Брони", exact=True).click()
    page.wait_for_selector("#week:visible")
    page.get_by_role("link", name="Войти", exact=True).click()
    page.wait_for_selector(".auth-calendar:visible")
    if page.locator("fligel-house").count():
        problems.append(f"[{label}] старый флюгер всё ещё показан на экране входа")
    page.get_by_role("button", name="Показать пароль").click()
    page.wait_for_selector('input[name=password][type=text]')
    page.get_by_role("button", name="Скрыть пароль").click()
    page.wait_for_selector('input[name=password][type=password]')

    step("регистрация")
    page.get_by_role("link", name="Зарегистрироваться").click()
    page.fill("input[name=account_name]", f"Отель E2E {stamp}")
    page.fill("input[name=name]", "Ирина Тестова")
    page.fill("input[name=email]", email)
    page.fill("input[name=password]", password)
    page.click("button[type=submit]")
    page.wait_for_selector("text=Добавим ваш объект", timeout=10000)

    step("создание объекта")
    page.get_by_role("button", name="Создать шахматку").click()
    page.wait_for_selector(".bar, .b-cell, .board", state="attached", timeout=10000)
    # приветственные экраны (один раз) — пропускаем
    try:
        page.get_by_role("button", name="Пропустить").click(timeout=3000)
    except Exception:  # noqa: BLE001
        pass

    if mobile:
        step("нижняя навигация и новая бронь")
        mobile_links = page.locator("nav.mobile-nav a").all_inner_texts()
        if mobile_links[:4] != ["Сегодня", "Шахматка", "Брони", "Гости"]:
            problems.append(f"[{label}] основные разделы не помещаются в мобильную навигацию: {mobile_links}")
        page.goto(f"{BASE}/app/#/today")
        page.wait_for_selector(".today-date-field > span")
        date_before = page.locator(".today-date-field > span").inner_text()
        page.get_by_role("button", name="Следующий день").click()
        if page.locator(".today-date-field > span").inner_text() == date_before:
            problems.append(f"[{label}] переключатель даты не обновил выбранный день")
        test_year = int(page.locator(".today-date-field input[type=date]").input_value()[:4]) + 1
        page.locator(".today-date-field input[type=date]").fill(f"{test_year}-12-22")
        if not page.locator(".today-date-field > span").inner_text().startswith("22 декабря"):
            problems.append(f"[{label}] поле выбора даты не обновило русскую подпись")
        page.get_by_role("button", name="Сегодня", exact=True).click()
        font = page.locator("body").evaluate("el => getComputedStyle(el).fontFamily")
        if not font.startswith("Onest"):
            problems.append(f"[{label}] основной шрифт не Onest: {font}")
        overflow = page.evaluate("document.documentElement.scrollWidth > window.innerWidth")
        if overflow:
            problems.append(f"[{label}] мобильная страница прокручивается по горизонтали")
        page.wait_for_selector(".today-overview")
        blocks = page.locator(".today-content > *").evaluate_all("els => els.map(el => el.className.split(' ')[0])")
        if blocks[:3] != ["kpis", "agenda", "today-overview"]:
            problems.append(f"[{label}] список гостей должен быть сразу под показателями дня")
        if page.locator(".week-day").count() != 7 or page.locator(".week-day[aria-current=date][aria-pressed=true]").count() != 1:
            problems.append(f"[{label}] неверно отмечен текущий день недели")
        page.locator(".agenda-tabs [value=out]").click()
        page.wait_for_selector(".stay-list[aria-label='Выезды']")
        page.locator("button.mobile-new-book").click()
        page.wait_for_selector(".drawer")
        page.wait_for_selector(".free-box .chip.on", timeout=5000)
        if page.locator(".drawer .room-pick select option:checked").inner_text().split(" · ")[0] != page.locator(".free-box .chip.on").inner_text():
            problems.append(f"[{label}] в форме не выбран свободный номер")
        if not page.locator(".drawer").get_by_text("Новая бронь").count():
            problems.append(f"[{label}] быстрая кнопка не открыла создание брони")
        page.keyboard.press("Escape")
        page.wait_for_selector(".drawer", state="detached")

    step("простое меню и модули")
    page.goto(f"{BASE}/app/#/board")
    page.wait_for_selector(".bar, .b-cell, .board", state="attached", timeout=10000)
    if not mobile:
        links = page.locator("nav.nav a").all_inner_texts()
        expected = {"Шахматка", "Сегодня", "Уборка", "Брони", "Гости", "Журнал проживания",
                    "Цены", "Финансы", "Отчёты", "Площадки", "Настройки"}
        if set(links) != expected or len(links) != len(expected):
            problems.append(f"[{label}] неверный набор разделов в начальном меню владельца: {links}")
    page.goto(f"{BASE}/app/#/settings")
    page.wait_for_selector("#modules-card", timeout=10000)
    page.get_by_role("switch", name="Автопилот и отзывы").click()
    page.wait_for_selector("[role=switch][aria-label^='Автопилот и отзывы: включён']", timeout=10000)
    if not mobile and not page.locator("nav.nav a", has_text="Автопилот").count():
        problems.append(f"[{label}] после включения модуля раздел не появился в меню")
    page.get_by_role("switch", name="Автопилот и отзывы").click()
    page.wait_for_selector("[role=switch][aria-label^='Автопилот и отзывы: выключен']", timeout=10000)

    step("бронь с оплатой")
    page.goto(f"{BASE}/app/#/board")
    page.wait_for_selector(".b-cell", state="attached", timeout=10000)
    page.locator("button:visible", has_text="Бронь").first.click()
    page.wait_for_selector(".drawer", timeout=5000)
    drawer = page.locator(".drawer")
    drawer.locator("label:has-text('Гость') input").first.fill("Анна Гостева")
    drawer.locator("input[type=tel]").fill("9001112233")
    drawer.get_by_role("button", name="Оплачено полностью").click()
    drawer.get_by_role("button", name="Создать").click()
    page.wait_for_selector(".drawer", state="detached", timeout=8000)
    page.wait_for_selector(".bar:has-text('Анна')", state="attached", timeout=8000)

    step("отчёт показывает выручку")
    page.goto(f"{BASE}/app/#/stats")
    page.wait_for_selector(".kpis", timeout=10000)
    body = page.inner_text("#app").replace("\xa0", " ").replace("\u202f", " ")
    if "Выручка" not in body:
        problems.append(f"[{label}] в отчёте нет блока «Выручка»")
    if "3 500" not in body and "3500" not in body:
        problems.append(f"[{label}] в отчёте не видна сумма брони 3 500 ₽")

    step("тот же номер занять нельзя")
    r = page.request.get(f"{BASE}/api/me", headers={"Authorization": "Bearer " + page.evaluate("localStorage.getItem('token')")})
    if r.status != 200:
        problems.append(f"[{label}] /api/me вернул {r.status}")
    token = page.evaluate("localStorage.getItem('token')")
    hdr = {"Authorization": f"Bearer {token}"}
    board = page.request.get(f"{BASE}/api/board", headers=hdr).json()
    booking = board["bookings"][0]
    again = page.request.post(f"{BASE}/api/bookings", headers=hdr, data={"room_id": booking["room_id"], "check_in": booking["check_in"], "check_out": booking["check_out"], "guest_name": "Дубль"})
    if again.status != 409:
        problems.append(f"[{label}] двойная бронь не отклонена: {again.status}")

    # ---- 2. гость ----
    step("гость: заявка на странице бронирования")
    slug = page.request.get(f"{BASE}/api/me", headers=hdr).json()["properties"][0]["public_slug"]
    guest = browser.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, timezone_id=HOTEL_TIMEZONE).new_page()
    guest.on("pageerror", lambda e: problems.append(f"[{label}/гость] ошибка скрипта: {e}"))
    guest.goto(f"{BASE}/book/{slug}?lang=ru", wait_until="networkidle")
    guest.wait_for_selector(".opt .btn", timeout=10000)
    guest.locator(".opt .btn").first.click()
    guest.fill("input[name=guest_name]", "Пётр Приезжий")
    guest.fill("input[name=guest_phone]", "9003334455")
    guest.check("input[name=consent]")
    guest.click("#bf button[type=submit]")
    guest.wait_for_selector("text=Заявка отправлена", timeout=8000)

    step("администратор подтверждает заявку")
    page.goto(f"{BASE}/app/#/bookings")
    page.wait_for_selector("text=Приезжий", timeout=10000)
    if mobile:
        page.locator(".show-filters").click()
        page.wait_for_selector(".extra-filters:visible")
        page.locator(".show-filters").click()
        page.locator("button[aria-label='Заявки с сайта']").click()
        page.wait_for_selector(".booking-entry:has-text('Приезжий')")
        page.set_viewport_size({"width": 900, "height": 390})
        page.wait_for_selector("td[data-l='Гость']:has-text('Приезжий')")
        page.set_viewport_size(vp)
        page.wait_for_selector(".booking-entry:has-text('Приезжий')")
    page.get_by_role("button", name="Подтвердить").first.click()
    page.wait_for_timeout(1200)
    from datetime import date, timedelta
    span = f"from={date.today() - timedelta(days=30)}&to={date.today() + timedelta(days=60)}"
    after = page.request.get(f"{BASE}/api/bookings?{span}", headers=hdr).json()
    mine = [b for b in after if b["guest_name"] == "Пётр Приезжий"]
    if not mine or mine[0]["status"] != "confirmed":
        problems.append(f"[{label}] заявка гостя не подтвердилась: {[b['status'] for b in mine]}")
    ctx.close()


def main() -> int:
    problems: list[str] = []
    with sync_playwright() as p:
        kwargs = {"executable_path": os.environ["PLAYWRIGHT_CHROMIUM"]} if os.environ.get("PLAYWRIGHT_CHROMIUM") else {}
        browser = p.chromium.launch(**kwargs)
        for label, vp in VIEWPORTS.items():
            try:
                scenario(browser, label, vp, problems)
            except Exception as e:  # noqa: BLE001
                problems.append(f"[{label}] сценарий прерван: {str(e).splitlines()[0]}")
        browser.close()
    if problems:
        print("ПРОБЛЕМЫ:")
        for pr in problems:
            print(" -", pr)
        return 1
    print("Сквозные сценарии пройдены на компьютере и телефоне.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
