"""Площадки на тестовом сервере с HOME_MODE=1. Создаёт тестовые аккаунты."""
import os
import sys
import uuid

from playwright.sync_api import expect, sync_playwright


def run(browser, base, width):
    mobile = width < 600
    tz = os.getenv("APP_TIMEZONE", "Europe/Moscow")
    ctx = browser.new_context(viewport={"width": width, "height": 800}, has_touch=mobile,
                              is_mobile=mobile, timezone_id=tz)
    page = ctx.new_page()
    page.set_default_timeout(6000)
    page.on("pageerror", lambda err: print(err))
    api = ctx.request
    token = api.post(base + "/api/auth/register", data={
        "account_name": "Тест", "name": "Владелец", "email": f"{uuid.uuid4()}@example.test",
        "password": "test-password",
    }).json()["token"]
    headers = {"Authorization": "Bearer " + token}
    setup = api.post(base + "/api/setup", headers=headers, data={
        "name": "Дом", "first_number": 101,
        "room_types": [{"name": "Стандарт", "count": 3, "capacity": 2, "base_price": 3500}],
    })
    assert setup.ok, setup.text()
    page.goto(base + "/app/")
    page.evaluate("t => localStorage.setItem('token', t)", token)
    page.goto(base + "/app/#/channels")
    page.reload(wait_until="networkidle")
    skip = page.get_by_role("button", name="Пропустить")
    if skip.is_visible():
        skip.click()

    def click(name):
        page.get_by_role("button", name=name, exact=True).click()

    for tab in ['Подключение','Состояние синхронизации']:
        click(tab)
        expect(page.get_by_text('Домашний сервер · ручное обновление')).to_be_visible()
        assert 'каждые 15 минут' not in page.locator('body').inner_text()
        assert page.locator('.ch-table .copy-line input[readonly]').count()==0
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    click('Обновить всё')
    expect(page.get_by_text('Нет подключённых календарей', exact=True)).to_be_visible()
    ctx.close()
    print(width, "OK")


if __name__ == "__main__":
    with sync_playwright() as pw:
        with pw.chromium.launch(executable_path=os.getenv("PLAYWRIGHT_CHROMIUM")) as browser:
            for width in (360, 1280):
                run(browser, sys.argv[1].rstrip("/"), width)
