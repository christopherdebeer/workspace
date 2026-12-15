"""Run with Python, Playwright Chromium and Pillow. Pass a Studio URL to test a deployment."""
import base64
import json
import sys
import tempfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright, expect


def exercise(page, directory):
    page.goto(sys.argv[1] if len(sys.argv) > 1 else "https://c15r-lab.on.parc.land/depth-splats?studio")
    find = page.locator
    rail = find("#rail button")

    def upload(button, path):
        with page.expect_file_chooser() as event:
            find(button).click()
        event.value.set_files(path)
        page.wait_for_function("!Array.from(document.querySelectorAll('div')).find(e=>e.shadowRoot?.querySelector('#rail')).shadowRoot.querySelector('aside').inert")

    def download(button, path):
        with page.expect_download() as event:
            find(button).click()
        event.value.save_as(path)

    find("#sample").click()
    find("#tools").click()
    find("#advanced").check()
    find("#importOptions summary").click()
    find("#auto").uncheck()
    find("#still").click()
    find("#frameTools").click()
    page.get_by_text("Labels & masks", exact=True).click()
    find("#paint").click()
    find("#edit").click()
    find("#done").click()
    find("#tools").click()
    find("#sheetOptions summary").click()
    find("#sweep").click()
    find("#width").select_option("512")
    sheet = directory / "sheet.png"
    download("#export", sheet)
    image = Image.open(sheet)
    assert "DepthSplats" in image.info
    upload("#add", sheet)
    expect(rail).to_have_count(6)
    image.info.clear()
    edited = directory / "edited.png"
    image.save(edited)
    find("#importOptions summary").click()
    find("#layout").select_option(index=2)
    upload("#add", edited)
    expect(rail).to_have_count(11)
    backup = directory / "project.json"
    find("#projectOptions summary").click()
    download("#backup", backup)
    data = json.loads(backup.read_text())
    assert [o["kind"] for o in data["items"]] == ["observed"] + ["render"] * 5 + ["refined"] * 5
    for item in data["items"][1:]:
        assert not item["enabled"] and item["parent"] == data["items"][0]["id"]
        assert any(base64.b64decode(item["m"]))
    expect(find("#saved")).to_have_text("Saved locally")
    page.reload()
    expect(rail).to_have_count(11)
    page.set_viewport_size({"width": 390, "height": 844})
    expect(find("#gl")).to_be_visible()
    page.wait_for_timeout(300)
    assert find("#gl").bounding_box()["width"] <= 390
    page.on("dialog", lambda dialog: dialog.accept())
    find("#tools").click()
    find("#projectOptions summary").click()
    find("aside #reset").click()
    upload("#restore", backup)
    expect(rail).to_have_count(11)


if __name__ == "__main__":
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
        browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        exercise(page, Path(tmp))
        assert not errors, errors
        browser.close()
