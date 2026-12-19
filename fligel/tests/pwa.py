"""Мобильная проверка PWA на локальном сервере с данными app.demo."""
import os
import sys
import time

from playwright.sync_api import expect, sync_playwright


def wait_until(page, expression):
    deadline = time.monotonic() + 10
    while not page.evaluate(expression):
        if time.monotonic() >= deadline:
            raise AssertionError(expression)
        page.wait_for_timeout(100)


def check(browser, url):
    context = browser.new_context(viewport={"width": 360, "height": 780}, is_mobile=True, has_touch=True)
    page = context.new_page()
    page.set_default_timeout(10000)
    page.goto(url + "#/today")
    wait_until(page, "!!navigator.serviceWorker.controller")
    page.locator("input[type=email]").fill("demo@fligel.ru")
    page.locator("input[type=password]").fill("demo12345")
    page.locator("button[type=submit]").click()
    expect(page.locator(".account-toggle")).to_be_visible()
    for route in ("guests", "residents", "cleaning", "board", "today"):
        page.goto(url + "#/" + route)
        page.reload(wait_until="networkidle")
        expect(page.locator("main h1")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), route

    expect(page.locator(".today-overview")).to_be_visible()
    context.set_offline(True)
    page.reload(wait_until="networkidle")
    expect(page.locator(".today-overview")).to_be_visible()
    expect(page.locator(".net-banner")).to_be_visible()
    # Запрос с другой сессией не должен получить профиль из общего кэша.
    assert not page.evaluate("""async () => {
        try { return (await fetch('/api/me', {headers: {Authorization: 'Bearer unrelated'}})).ok }
        catch { return false }
    }""")
    for route, selector in (("board", ".board-scroll"), ("cleaning", ".hk-card"), ("today", ".today-overview")):
        page.goto(url + "#/" + route)
        expect(page.locator(selector).first).to_be_visible()
    context.set_offline(False)
    expect(page.locator(".net-banner")).to_have_count(0)
    page.locator("button.mobile-new-book").click()
    guest = page.locator(".drawer input[placeholder='Имя и фамилия']")
    guest.fill("Проверка черновика")
    page.set_viewport_size({"width": 780, "height": 360})
    expect(guest).to_have_value("Проверка черновика")
    page.set_viewport_size({"width": 360, "height": 780})
    wait_until(page, "!!localStorage.getItem('draft_booking')")
    context.set_offline(True)
    expect(page.locator(".net-banner")).to_be_visible()
    context.set_offline(False)
    expect(page.locator(".net-banner")).to_have_count(0)
    expect(guest).to_have_value("Проверка черновика")
    page.reload(wait_until="networkidle")
    page.locator(".account-toggle").click()
    page.get_by_role("button", name="Выйти из аккаунта").click()
    expect(page.locator("input[type=email]")).to_be_visible()
    wait_until(page, "async () => !(await caches.keys()).some(k => k.startsWith('fligel-api'))")
    assert page.evaluate("['draft_booking','guests_q','token'].every(k => !localStorage.getItem(k))")
    context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        with pw.chromium.launch(executable_path=os.getenv("PLAYWRIGHT_CHROMIUM")) as chromium:
            check(chromium, (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000").rstrip("/") + "/app/")
    print("Мобильная вёрстка, офлайн-доступ, черновик и выход проверены.")
