"""Перенос и фактическое проживание. Запуск на тестовом сервере с RESIDENT_KEY."""
import os
import sys
import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright


def run(browser, base, width):
    mobile = width < 600
    tz = os.getenv("APP_TIMEZONE", "Europe/Moscow")
    today = datetime.now(ZoneInfo(tz)).date()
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
    rooms = api.get(base + "/api/board", headers=headers).json()["room_types"][0]["rooms"]
    for room, name in zip(rooms, ["Пробная бронь", "Сосед"]):
        result = api.post(base + "/api/bookings", headers=headers, data={
            "guest_name": name, "room_id": room["id"], "check_in": str(today),
            "check_out": str(today + timedelta(days=3)), "guests_count": 2,
        })
        assert result.ok, result.text()
    page.goto(base + "/app/")
    page.evaluate("t => localStorage.setItem('token', t)", token)
    page.goto(base + "/app/#/board")
    page.reload(wait_until="networkidle")
    skip = page.get_by_role("button", name="Пропустить")
    if skip.is_visible():
        skip.click()

    def click(name):
        page.get_by_role("button", name=name, exact=True).click()

    bar = page.locator(".bar").filter(has_text="Пробная бронь")
    bar.click()
    click("Перенести")
    modal = page.locator(".modal")
    dates = modal.locator("input[type=date]")
    dates.first.fill(str(today + timedelta(days=1)))
    expect(dates.last).to_have_value(str(today + timedelta(days=4)))
    dates.first.fill(str(today))
    modal.locator("select").select_option(rooms[1]["id"])
    expect(modal.locator(".note")).to_contain_text("занят")
    expect(modal.locator(".primary")).to_be_disabled()
    modal.locator("select").select_option(rooms[2]["id"])
    click("Подтвердить перенос")
    expect(modal).to_have_count(0)
    page.reload(wait_until="networkidle")
    bar.click()
    expect(page.locator(".room-pick select")).to_have_value(rooms[2]["id"])
    click("Заезд и выезд")
    click("Заселить гостя")
    page.get_by_placeholder("Фамилия, имя и отчество").fill("Тестовый Гость")
    page.get_by_label("Гражданство *").fill("РФ")
    page.locator(".stayForm input[type=checkbox]").check()
    click("Заселить гостя")
    expect(page.locator(".drawer")).to_have_count(0)
    bar.click()
    click("Заезд и выезд")
    click("Оформить выезд")
    page.locator(".stayForm input[type=checkbox]").check()
    click("Подтвердить выезд")
    expect(page.locator(".drawer")).to_have_count(0)
    bar.click()
    click("Заезд и выезд")
    expect(page.locator(".booking-resident")).to_contain_text("Выехал")
    expect(page.get_by_role("button", name="Добавить гостя", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    ctx.close()
    print(width, "OK")


if __name__ == "__main__":
    with sync_playwright() as pw:
        with pw.chromium.launch(executable_path=os.getenv("PLAYWRIGHT_CHROMIUM")) as browser:
            for width in (360, 1280):
                run(browser, sys.argv[1].rstrip("/"), width)
