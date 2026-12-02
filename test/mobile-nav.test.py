#!/usr/bin/env python3
"""Проверка mobile-nav.js в WebKit и Chromium: 390x844, is_mobile, has_touch.

Запуск: python3 test/mobile-nav.test.py
Сервер (python3 -m http.server) стартует и останавливается внутри теста.
Скриншоты: test/mnav_<browser>_*.png
"""
import asyncio
import pathlib
import socket
import subprocess
import sys
import time
import urllib.request

from playwright.async_api import async_playwright

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
RESULTS = []  # (browser, name, ok)


def check(br, name, ok, note=''):
    RESULTS.append((br, name, bool(ok)))
    print(f"[{br}] {'PASS' if ok else 'FAIL'} {name}" + (f" ({note})" if note else ''), flush=True)


def start_server():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    port = s.getsockname()[1]
    s.close()
    proc = subprocess.Popen(
        [sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', str(ROOT)],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    url = f'http://127.0.0.1:{port}/test/mobile-nav.fixture.html'
    for _ in range(100):
        try:
            with urllib.request.urlopen(url, timeout=1) as r:
                if r.status == 200:
                    return proc, url
        except Exception:
            time.sleep(0.1)
    proc.kill()
    raise RuntimeError('http.server не запустился')


async def drag(page, x, y, dist, steps=12):
    """Медленная протяжка вниз (медленно, чтобы не считалась флик-жестом)."""
    await page.mouse.move(x, y)
    await page.mouse.down()
    for i in range(1, steps + 1):
        await page.mouse.move(x, y + dist * i / steps)
        await page.wait_for_timeout(30)
    await page.mouse.up()


async def sec_static(page, br):
    dock = page.locator('#mnav')
    check(br, 'нижняя панель видна', await dock.is_visible())
    check(br, 'role=navigation, aria-label=Разделы',
          await dock.get_attribute('role') == 'navigation' and await dock.get_attribute('aria-label') == 'Разделы')
    labels = await page.locator('#mnav .mnav-i').evaluate_all('els => els.map(e => e.getAttribute("aria-label"))')
    check(br, 'пять пунктов: четыре раздела и Ещё', labels == ['Древо', 'Люди', 'Карта', 'Источники', 'Ещё'], str(labels))
    box = await dock.bounding_box()
    ok = (abs(box['x'] - 12) < 1.5 and abs(box['width'] - 366) < 1.5
          and abs(box['height'] - 64) < 1.5 and abs(box['y'] + 64 - (844 - 12)) < 1.5)
    check(br, 'панель: отступ 12 px, высота 64 px, низ 12 px', ok, str(box))
    nav_disp = await page.evaluate("getComputedStyle(document.querySelector('.sidebar nav')).display")
    check(br, 'горизонтальная полоса nav скрыта', nav_disp == 'none', nav_disp)
    check(br, 'класс body.mnav-on выставлен', await page.evaluate("document.body.classList.contains('mnav-on')"))
    fs = await page.evaluate("""() => [getComputedStyle(document.querySelector('.intro p')).fontSize,
        getComputedStyle(document.querySelector('.quickroutes button')).fontSize]""")
    check(br, 'читаемость: .intro p 14px, .quickroutes button 13px', fs == ['14px', '13px'], str(fs))
    sizes = await page.locator('#mnav .mnav-i').evaluate_all(
        'els => els.map(e => { const r = e.getBoundingClientRect(); return [r.width, r.height]; })')
    check(br, 'tap-область пунктов не меньше 44x44', all(w >= 44 and h >= 44 for w, h in sizes), str(sizes))
    await page.screenshot(path=str(HERE / f'mnav_{br}_home.png'))


async def sec_tap_and_scroll(page, br):
    items = page.locator('#mnav .mnav-i')
    await items.nth(2).tap()
    await page.wait_for_timeout(250)
    pressed = await page.evaluate("[...document.querySelectorAll('nav button')].map(b => b.getAttribute('aria-pressed'))")
    check(br, 'тап «Карта» нажимает исходную кнопку', pressed[2] == 'true' and pressed.count('true') == 1, str(pressed))
    log = await page.evaluate('window.__log')
    check(br, 'исходный click() вызван (лог фикстуры)', 'nav:Карта' in log, str(log))
    on = await page.evaluate("document.querySelector('#mnav .mnav-i.on')?.getAttribute('aria-label')")
    check(br, 'активный пункт подсвечен', on == 'Карта', str(on))
    # смена раздела из середины страницы прокручивает наверх
    await page.evaluate('window.scrollTo(0, 700)')
    await page.wait_for_timeout(150)
    await items.nth(1).tap()
    await page.wait_for_timeout(1200)
    y = await page.evaluate('window.scrollY')
    check(br, 'смена раздела прокручивает наверх', y < 5, f'scrollY={y}')


async def sheet_rows(page):
    return await page.evaluate("[...document.querySelectorAll('#mnavMore .mm-row')].map(b => b.lastElementChild.textContent.trim())")


async def sec_sheet(page, br):
    items = page.locator('#mnav .mnav-i')
    more = page.locator('#mnavMore')
    await items.nth(4).tap()
    await page.wait_for_timeout(150)
    attrs = await page.evaluate("""() => { const m = document.getElementById('mnavMore');
        return m ? [m.getAttribute('role'), m.getAttribute('aria-modal'), m.getAttribute('aria-label')] : null; }""")
    check(br, '«Ещё» открывает диалог', await more.is_visible() and attrs == ['dialog', 'true', 'Ещё'], str(attrs))
    rows = await sheet_rows(page)
    check(br, 'строки: остальные разделы и действия',
          rows == ['Исследования', 'Хронология', 'Оформление', 'Поделиться', 'Отчёт', 'Выйти'], str(rows))
    await page.screenshot(path=str(HERE / f'mnav_{br}_sheet.png'))
    await page.keyboard.press('Escape')
    await page.wait_for_timeout(100)
    check(br, 'Escape закрывает «Ещё»', not await more.is_visible())

    await items.nth(4).tap()
    await page.wait_for_timeout(120)
    await page.mouse.click(195, 40)  # подложка над листом
    await page.wait_for_timeout(100)
    check(br, 'тап по подложке закрывает «Ещё»', not await more.is_visible())

    await items.nth(4).tap()
    await page.wait_for_timeout(120)
    await page.locator('#mnavMore .mm-row', has_text='Выйти').tap()
    await page.wait_for_timeout(150)
    log = await page.evaluate('window.__log')
    check(br, 'строка «Выйти» нажимает исходную кнопку и закрывает', 'act:Выйти' in log and not await more.is_visible(), str(log[-1:]))

    await items.nth(4).tap()
    await page.wait_for_timeout(120)
    head = await page.locator('#mnavMore .mm-head').bounding_box()
    await drag(page, head['x'] + head['width'] / 2, head['y'] + head['height'] / 2, 120)
    await page.wait_for_timeout(200)
    check(br, 'протяжка вниз больше 80 px закрывает «Ещё»', not await more.is_visible())

    # перерисовка навигации попадает в «Ещё» без перезагрузки
    await page.evaluate("""() => { const b = document.createElement('button');
        b.innerHTML = '<span>◇</span>Тест<small>1</small>'; document.querySelector('.sidebar nav').appendChild(b); }""")
    await page.wait_for_timeout(300)
    await items.nth(4).tap()
    await page.wait_for_timeout(120)
    rows2 = await sheet_rows(page)
    check(br, 'перерисовка nav учитывается (новый раздел в «Ещё»)', 'Тест' in rows2, str(rows2))
    await page.keyboard.press('Escape')
    await page.evaluate("[...document.querySelectorAll('nav button')].pop().remove()")
    await page.wait_for_timeout(250)
    check(br, 'после удаления раздела панель держит 5 пунктов',
          await page.locator('#mnav .mnav-i').count() == 5)


async def sec_detail(page, br):
    det = page.locator('#detail')
    dock = page.locator('#mnav')
    await page.locator('#openCard').tap()
    await page.wait_for_timeout(400)  # 80 мс наблюдатель + 150 мс переход
    check(br, 'карточка открыта, body.mnav-detail выставлен',
          await det.is_visible() and await page.evaluate("document.body.classList.contains('mnav-detail')"))
    op = await page.evaluate("getComputedStyle(document.getElementById('mnav')).opacity")
    check(br, 'панель скрыта при открытой карточке', op == '0', op)
    await page.screenshot(path=str(HERE / f'mnav_{br}_detail.png'))

    bar = await page.locator('#detail .detailbar').bounding_box()
    x, y = bar['x'] + 50, bar['y'] + bar['height'] / 2
    await drag(page, x, y, 60)
    await page.wait_for_timeout(300)
    tr = await page.evaluate("document.getElementById('detail').style.transform")
    check(br, 'короткая протяжка (60 px): карточка остаётся и возвращается', await det.is_visible() and tr == '', f'transform={tr!r}')

    await drag(page, x, y, 150)
    await page.wait_for_timeout(250)
    check(br, 'протяжка вниз больше 110 px закрывает карточку', await det.is_hidden())
    await page.wait_for_timeout(250)
    op2 = await page.evaluate("getComputedStyle(document.getElementById('mnav')).opacity")
    check(br, 'после закрытия панель снова видна', op2 == '1', op2)
    check(br, 'класс mnav-detail снят', not await page.evaluate("document.body.classList.contains('mnav-detail')"))
    check(br, 'панель на месте', await dock.is_visible())


async def sec_resize(page, br):
    await page.set_viewport_size({'width': 800, 'height': 844})
    await page.wait_for_timeout(400)
    gone = await page.locator('#mnav').count() == 0
    disp = await page.evaluate("getComputedStyle(document.querySelector('.sidebar nav')).display")
    check(br, 'выше 650 px панель убрана, nav снова виден', gone and disp != 'none', f'display={disp}')
    await page.set_viewport_size({'width': 390, 'height': 844})
    await page.wait_for_timeout(400)
    check(br, 'вернулись к 390 px: панель снова активна', await page.locator('#mnav').count() == 1)


async def run_one(pw, br, url):
    launcher = getattr(pw, br)
    try:
        browser = await launcher.launch()
    except Exception as e:
        if br == 'chromium':  # запасной путь: установленный Google Chrome
            try:
                browser = await launcher.launch(channel='chrome')
            except Exception:
                pass
        if 'browser' not in dir():
            msg = str(e).splitlines()[0]
            if 'Executable doesn' in msg or 'playwright install' in msg:
                print(f'[{br}] SKIP браузер не установлен: не проверено', flush=True)
            else:
                check(br, 'браузер запущен', False, msg)
            return
    try:
        ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        await page.goto(url)
        await page.wait_for_selector('#mnav', state='attached', timeout=8000)
        await page.wait_for_timeout(200)
        steps = [sec_static, sec_tap_and_scroll, sec_sheet, sec_detail, sec_resize]
        for fn in steps:
            try:
                await fn(page, br)
            except Exception as e:
                check(br, f'{fn.__name__}: исключение', False, str(e).splitlines()[0])
        check(br, 'ошибок JS на странице нет', not errors, '; '.join(errors)[:200])
    finally:
        await browser.close()


async def main():
    proc, url = start_server()
    try:
        async with async_playwright() as pw:
            for br in ('chromium', 'webkit'):
                try:
                    await run_one(pw, br, url)
                except Exception as e:
                    check(br, 'запуск проверок', False, str(e).splitlines()[0])
    finally:
        proc.terminate()
        proc.wait(timeout=5)
    fails = [r for r in RESULTS if not r[2]]
    print(f'\nИтого: PASS {len(RESULTS) - len(fails)}, FAIL {len(fails)}', flush=True)
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
