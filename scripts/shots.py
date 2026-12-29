"""Drive the Memento UI end-to-end in headless Chromium and capture screenshots for review/docs."""
import sys, time, pathlib, json
from playwright.sync_api import sync_playwright

EXE = r"C:\Users\user\AppData\Local\ms-playwright\chromium-1255\chrome-win64\chrome.exe"
URL = "http://127.0.0.1:8787/"
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else r"C:\Users\user\AppData\Local\Temp\opencode\memento-shots")
OUT.mkdir(parents=True, exist_ok=True)
USER = sys.argv[2] if len(sys.argv) > 2 else "godwin"

def wait_reply(page, timeout=60000):
    page.wait_for_function("() => !document.querySelector('#sendBtn').disabled", timeout=timeout)
    page.wait_for_timeout(700)

def send(page, text):
    page.fill("#input", text)
    page.click("#sendBtn")
    page.wait_for_timeout(250)
    wait_reply(page)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=EXE, headless=True)
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    # fresh learner for deterministic shots
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_timeout(1200)
    page.evaluate("""async () => { await fetch('/api/reset', {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({userId: localStorage.getItem('memento.userId') || 'godwin'})}); }""")
    page.evaluate("localStorage.setItem('memento.userId','godwin')")
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_timeout(1500)
    page.screenshot(path=str(OUT / "01-empty.png"))

    send(page, "My exam is on 20 January 2027.")
    page.screenshot(path=str(OUT / "02-exam-stored.png"))

    send(page, "I'm weakest at cryptography.")
    page.screenshot(path=str(OUT / "03-weak-stored.png"))

    # new session
    page.click("#newSessionBtn")
    page.wait_for_timeout(1500)
    page.screenshot(path=str(OUT / "04-new-session-recall.png"))
    send(page, "When is my exam?")
    page.screenshot(path=str(OUT / "05-recall-exam.png"))

    send(page, "Actually my exam moved to 5 March 2027.")
    page.screenshot(path=str(OUT / "06-updated.png"))

    send(page, "Quiz me")
    page.screenshot(path=str(OUT / "07-quiz.png"))
    # click the correct option (B for g1)
    page.locator(".quiz-card").last.locator(".quiz-opt").nth(1).click()
    page.wait_for_timeout(250)
    wait_reply(page)
    page.screenshot(path=str(OUT / "08-quiz-answered.png"))

    send(page, "How am I doing?")
    page.screenshot(path=str(OUT / "09-progress.png"))

    page.click(".tab[data-tab='trace']")
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / "10-trace.png"))
    page.click(".tab[data-tab='proof']")
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / "11-proof.png"))
    page.click(".tab[data-tab='memory']")

    send(page, "Forget my exam date.")
    page.screenshot(path=str(OUT / "12-forgotten.png"))

    page.click("#newSessionBtn")
    page.wait_for_timeout(1200)
    send(page, "When is my exam?")
    page.screenshot(path=str(OUT / "13-forgotten-new-session.png"))

    print("errors:", errors[:10])
    print("shots:", sorted(x.name for x in OUT.glob("*.png")))
    b.close()
