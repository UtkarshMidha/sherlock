"""Live click-through of the Sherlock UI (system Chrome, headless). Usage:
   uv run --with playwright python scripts/e2e_ui.py <frontend_url> [screenshot_dir]
The frontend must be in live mode against a backend whose CORS allows its origin."""
import re
import sys
import time

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3001"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
errors, failed = [], []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("requestfailed", lambda r: failed.append(f"{r.method} {r.url} {r.failure}"))
    pg.on("response", lambda r: failed.append(f"{r.status} {r.request.method} {r.url}") if r.status >= 400 and ":8000" in r.url else None)
    def step(name):
        pg.screenshot(path=f"{OUT}/{name}.png"); print("ok", name, flush=True)
    pg.goto(BASE + "/"); pg.get_by_text("Requests").first.wait_for(); step("01_inbox")
    pg.get_by_role("button", name=re.compile("Simulate incoming request")).first.click()
    pg.get_by_text("Anna Schmidt").first.wait_for(timeout=30000); step("02_simulated")
    pg.get_by_text("Anna Schmidt").first.click()
    pg.wait_for_url(re.compile(r"/cases/")); pg.get_by_text("anna.schmidt@example.org").first.wait_for(); step("03_case")
    pg.get_by_role("button", name=re.compile("Verify identity")).first.click()
    pg.get_by_role("button", name=re.compile("Confirm identity")).click()
    pg.get_by_text("Identity verified").first.wait_for(); step("04_verified")
    pg.get_by_role("button", name=re.compile("Run Sherlock")).first.click()
    t = time.time()
    pg.get_by_text(re.compile("Draft ready")).first.wait_for(timeout=300000)
    print(f"   run finished in UI after {time.time()-t:.0f}s"); step("05_run_done")
    pg.get_by_role("button", name=re.compile("Review findings")).first.click()
    pg.get_by_text("Zustellung A-80114").first.wait_for(timeout=30000); step("06_findings")
    pg.get_by_text("Zustellung A-80114").first.click()
    pg.get_by_text("[Person").first.wait_for(timeout=30000); step("07_drawer_H7")
    pg.keyboard.press("Escape")
    pg.goto(pg.url.split("?")[0] + "?tab=package")
    pg.get_by_text("No third-party data in the package").first.wait_for(timeout=60000); step("08_package")
    pg.get_by_role("button", name=re.compile("^Approve$")).first.click()
    dlg = pg.get_by_role("dialog")
    if dlg.get_by_role("checkbox").count():
        dlg.get_by_role("checkbox").first.click()
    dlg.get_by_role("button", name=re.compile("Approve")).last.click()
    pg.get_by_text("Approved. Ready to send.").first.wait_for(timeout=30000); step("09_approved")
    pg.goto(pg.url.split("?")[0] + "?tab=audit"); pg.get_by_text("approved").first.wait_for(timeout=30000); step("10_audit")
    pg.goto(BASE + "/benchmark"); pg.get_by_text(re.compile("Measured")).first.wait_for(timeout=30000); step("11_benchmark")
    b.close()
print("console errors:", errors[:10])
print("failed/4xx requests:", failed[:10])
