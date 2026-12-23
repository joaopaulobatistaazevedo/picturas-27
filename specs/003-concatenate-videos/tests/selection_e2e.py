import json
from playwright.sync_api import sync_playwright
from client import login, project, upload, call, route, s

clips = upload(2)
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(ignore_https_errors=True, viewport={"width":1500,"height":1000})
    page.set_default_timeout(10000)
    page.add_init_script("localStorage.setItem('session', JSON.stringify("+json.dumps(
        {"user":login["user"],"token":login["jwt"]})+"))")
    page.goto("https://localhost:8080/dashboard/"+project["_id"]+"?view=carousel&mode=edit")
    page.get_by_role("button",name="Join videos").click()
    for i in range(2):
        page.get_by_role("checkbox",name=f"clip{i}.mp4").check()
    page.get_by_text("2.00 s · 1 operation",exact=True).wait_for()
    assert page.locator("video[data-clip]").count()==2
    page.get_by_text("No audio",exact=True).wait_for()
    page.get_by_role("button",name="Move clip1.mp4 up").click()
    with page.expect_response(lambda r:r.url.endswith("/tool") and r.request.method=="POST") as result:
        page.get_by_role("button",name="Save",exact=True).click()
    assert result.value.status==201
    saved=call("GET",route,200).json()
    assert saved["tools"][0]["params"]["sourceIds"]==[x["_id"] for x in reversed(clips)]
    s.headers["X-Project-Version"]=str(saved["version"])
    call("DELETE",route+"/img/"+clips[0]["_id"],409)
    print("Selection, order, cost and deletion guard passed")
    page.reload()
    page.get_by_role("button",name="Apply",exact=True).click()
    page.wait_for_url("**mode=results**",timeout=30000)
    assert len(call("GET",route+"/process/url",200).json()["imgs"])==1
    print("Apply opened the joined result")
    s.headers["X-Project-Version"]=str(call("GET",route,200).json()["version"])
    removed=call("DELETE",route+"/tool/"+saved["tools"][0]["_id"],204)
    s.headers["X-Project-Version"]=removed.headers["X-Project-Version"]
    call("DELETE",route+"/img/"+clips[0]["_id"],204)
    print("Deletion after deselection passed")
