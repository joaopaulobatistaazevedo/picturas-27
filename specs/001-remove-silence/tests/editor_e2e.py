import json
from playwright.sync_api import sync_playwright
from fixture import login, project
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(ignore_https_errors=True, viewport={'width':1500,'height':1000})
    page.set_default_timeout(6500)
    page.add_init_script("localStorage.setItem('session', JSON.stringify("+json.dumps({'user':login['user'],'token':login['jwt']})+"))")
    page.goto('https://localhost:8080/dashboard/'+project['_id']+'?view=carousel&mode=edit')
    try:
        page.get_by_role('button',name='Remove silence').click()
        page.get_by_role('button',name='Analyze').click()
        page.get_by_role('button',name='Listen').first.click()
        page.get_by_role('button',name='Save',exact=True).click()
        page.wait_for_timeout(800)
        page.reload()
        page.get_by_role('button',name='Remove silence').click()
        page.get_by_role('button',name='Listen').first.wait_for()
        print('Saved review restored in browser')
    finally:
        browser.close()
