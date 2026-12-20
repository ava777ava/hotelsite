"""Перенос и фактическое проживание. Запуск на тестовом сервере с RESIDENT_KEY."""
import os
import sys
import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright


def check_gestures(ctx, page, bar, rooms, mobile, today):
    """Проверяем реальные события Chromium до сохранения переноса."""
    modal = page.locator(".modal")
    tip = page.locator(".move-tip")
    scroll = page.locator(".board-scroll")
    box = bar.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    track = page.locator(".b-track").nth(2).bounding_box()
    target = track["y"] + track["height"] / 2
    day = page.locator(".b-cell").first.bounding_box()["width"]

    def reset():
        expect(page.locator(".move-tip, .dragging, .lifted, .modal, .drawer")).to_have_count(0)
        assert bar.bounding_box() == box

    if mobile:
        session = ctx.new_cdp_session(page)

        def touch(kind, *points):
            session.send("Input.dispatchTouchEvent", {
                "type": "touch" + kind,
                "touchPoints": [dict(x=a, y=b, id=i) for i, (a, b) in enumerate(points)],
            })

        def hold():
            touch("Start", (x, y))
            expect(tip).to_be_visible()

        # Быстрый свайп прямо по брони должен прокручивать календарь.
        left = scroll.evaluate("el => el.scrollLeft")
        touch("Start", (x, y))
        touch("Move", (x - 35, y))
        touch("Move", (x - 95, y))
        page.wait_for_function("left => document.querySelector('.board-scroll').scrollLeft > left", arg=left)
        page.wait_for_timeout(150)
        touch("End")
        scroll.evaluate("(el, left) => el.scrollLeft = left", left)
        reset()

        # Не отпуская палец, прокручиваем обе оси и возвращаемся к началу.
        rect = scroll.bounding_box()
        right = rect["x"] + rect["width"] - 8
        nav = page.locator(".mobile-nav").bounding_box()
        bottom = min(rect["y"] + rect["height"], nav["y"]) - 8
        hold()
        touch("Move", (right, bottom))
        page.wait_for_function("""() => {
            const el = document.querySelector('.board-scroll');
            return el.scrollLeft > 65 && el.scrollTop > 65;
        }""", timeout=3000)
        touch("Move", (x, y))
        stopped = scroll.evaluate("el => [el.scrollLeft, el.scrollTop]")
        page.wait_for_timeout(240)
        assert scroll.evaluate("el => [el.scrollLeft, el.scrollTop]") == stopped
        # Продолжаем до последней строки, затем проверяем предварительные даты.
        touch("Move", (right, bottom))
        page.wait_for_function("""() => {
            const el = document.querySelector('.board-scroll');
            return el.scrollLeft + el.clientWidth >= el.scrollWidth &&
                   el.scrollTop + el.clientHeight >= el.scrollHeight;
        }""", timeout=6000)
        expect(tip).to_contain_text("115")
        offset = scroll.evaluate("el => el.scrollLeft") - left
        shift = int((right - x + offset) / day + 0.5)
        touch("End")
        expect(modal.locator("select")).to_have_value(rooms[-1]["id"])
        dates = modal.locator("input[type=date]")
        expect(dates.first).to_have_value(str(today + timedelta(days=shift)))
        expect(dates.last).to_have_value(str(today + timedelta(days=shift + 3)))
        with page.expect_response(lambda response: "/api/board?" in response.url):
            modal.get_by_role("button", name="Отмена", exact=True).click()
        expect(modal).to_have_count(0)
        scroll.evaluate("(el, left) => el.scrollTo(left, 0)", left)
        reset()

        hold()
        touch("Move", (right, bottom))
        page.wait_for_function("() => document.querySelector('.board-scroll').scrollTop > 50", timeout=3000)
        touch("Cancel")
        reset()

        hold()
        touch("End")
        reset()
        hold()
        touch("Move", (x, target))
        expect(tip).to_contain_text("103")
        touch("Cancel")
        reset()
        hold()
        touch("Start", (x, y), (x - 40, y))
        touch("End")
        reset()
        hold()
        touch("Move", (x, target))
        touch("Move", (x, 20))
        expect(tip).to_contain_text("отмены")
        touch("End")
        reset()
        hold()
        touch("Move", (x, target))
        touch("Move", (x + day, target))
        expect(tip).to_contain_text("103")
        touch("End")
    else:
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, target)
        page.keyboard.press("Escape")
        page.mouse.up()
        reset()
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, target)
        page.mouse.move(x + day, target)
        page.mouse.up()

    expect(modal.locator("select")).to_have_value(rooms[2]["id"])
    dates = modal.locator("input[type=date]")
    expect(dates.first).to_have_value(str(today + timedelta(days=1)))
    expect(dates.last).to_have_value(str(today + timedelta(days=4)))
    expect(tip).to_have_count(0)
    modal.get_by_role("button", name="Отмена", exact=True).click()
    expect(modal).to_have_count(0)
    expect(page.locator(".b-track").first.locator(".bar")).to_contain_text("Пробная бронь")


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
        "room_types": [{"name": "Стандарт", "count": 15, "capacity": 2, "base_price": 3500}],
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
    expect(page.locator(".rate-label").first).to_be_visible()
    page.locator(".board-key-button").click()
    expect(page.locator(".board-key")).to_contain_text("Нужна уборка")
    click("Понятно")
    expect(page.locator(".board-key")).to_have_count(0)
    check_gestures(ctx, page, bar, rooms, mobile, today)
    if mobile:
        bar.tap()
    else:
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
