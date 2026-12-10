"""Exercise a moving-camera clip in Chromium. Supply a video with people and parallax."""
import argparse
import base64
import json
import tempfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("clip")
parser.add_argument("--url", default="https://c15r-lab.on.parc.land/depth-splats?studio")
parser.add_argument("--mode", choices=["scan", "follow", "bake"], default="scan")
parser.add_argument("--chromium")
args = parser.parse_args()

with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
    browser = pw.chromium.launch(executable_path=args.chromium, args=["--enable-unsafe-swiftshader"])
    page = browser.new_page()
    page.set_default_timeout(300000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(args.url)
    find = page.locator
    click = lambda name: find("#" + name).click()

    def download(button):
        with page.expect_download() as event:
            click(button)
        path = Path(tmp, event.value.suggested_filename)
        event.value.save_as(path)
        return path

    def open_tool(group):
        if not find("#inspector").is_visible():
            click("tools")
        find("#advanced").check()
        if find("#" + group).get_attribute("open") is None:
            find("#" + group + " summary").click()

    with page.expect_file_chooser() as picked:
        click("openFiles")
    picked.value.set_files(args.clip)
    page.wait_for_function("document.querySelector('video').readyState>=2")
    page.evaluate("video.pause();video.currentTime=0")
    if args.mode == "bake":
        open_tool("videoOptions")
        click("close")
        page.evaluate("P.fps=4")
        click("bake")
        page.wait_for_function("Boolean(baked)")
        click("studioBtn")
    if args.mode == "follow":
        click("watch")
    else:
        open_tool("videoOptions")
        click("buildSet")
    page.wait_for_function("""() => {
      const root=Array.from(document.querySelectorAll('div')).find(e=>e.shadowRoot?.querySelector('#rail')).shadowRoot;
      return !root.querySelector('nav').inert && root.querySelectorAll('#rail button').length>=2
    }""", timeout=900000)
    open_tool("displayOptions")
    click("compareCoverage")
    print(find("#gain").inner_text())
    open_tool("performance")
    find("#showActors").check()
    find("#moment").fill(find("#moment").get_attribute("max"))
    open_tool("sheetOptions")
    find("#width").select_option("512")
    sheet = Image.open(download("channels"))
    layout = json.loads(base64.b64decode(sheet.info["DepthSplats"]))
    open_tool("projectOptions")
    project = json.loads(download("backup").read_text())
    assert layout["performance"] == project["moment"]
    assert project["showActors"]
    assert any(any(base64.b64decode(o["actorZ"])) for o in project["items"])
    if args.mode == "bake":
        assert any(o["depthSource"] == "Bake" for o in project["items"])
    expect(find("#saved")).to_have_text("Saved locally", timeout=120000)
    page.reload()
    open_tool("performance")
    expect(find("#showActors")).to_be_checked(timeout=120000)
    assert find("#moment").input_value() == find("#moment").get_attribute("max")
    assert not errors, errors
    print(len(project["items"]), "observations, performance lineage and reload passed")
    browser.close()
