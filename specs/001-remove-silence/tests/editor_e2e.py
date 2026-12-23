import json
import os
import time
from playwright.sync_api import sync_playwright
from fixture import login, project
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE'))
    page = browser.new_page(ignore_https_errors=True, viewport={'width':1500,'height':1000})
    page.set_default_timeout(6500)
    page.add_init_script("localStorage.setItem('session', JSON.stringify("+json.dumps({'user':login['user'],'token':login['jwt']})+"))")
    page.goto('https://localhost:8080/dashboard/'+project['_id']+'?view=carousel&mode=edit')
    try:
        page.get_by_role('button',name='Remove silence').click()
        profile = page.locator('select').first
        profile.select_option('gentle')
        page.get_by_role('button',name='Analyze').click()
        page.get_by_role('button',name='Listen').first.click()
        page.get_by_role('button',name='Save',exact=True).click()
        page.wait_for_timeout(800)
        page.reload()
        page.get_by_role('button',name='Remove silence').click()
        page.get_by_role('button',name='Listen').first.wait_for()
        assert page.locator('select').first.input_value() == 'gentle'
        assert page.get_by_role('slider',name='Minimum pause 1000 ms').count() == 1
        page.locator('select').first.select_option('aggressive')
        assert page.get_by_role('alert').filter(has_text='Settings changed. Analyze again').is_visible()
        assert page.get_by_role('button',name='Save',exact=True).is_disabled()
        print('Saved review and options restored; changed settings require reanalysis')

        synthetic_options = {
            'profile': 'aggressive', 'background_music': False,
            'threshold_db': -30, 'minimum_ms': 400, 'margin_ms': 80,
        }
        synthetic_cuts = [[index * 2000, index * 2000 + 1000] for index in range(2000)]
        def synthetic_analysis(route):
            if route.request.method == 'POST':
                route.fulfill(status=202, content_type='application/json', body=json.dumps({
                    'id': 'silence-analysis-performance-fixture', 'status': 'pending',
                    'options': synthetic_options,
                }))
            elif 'silence-analysis-performance-fixture' in route.request.url:
                route.fulfill(status=200, content_type='application/json', body=json.dumps({
                    'id': 'silence-analysis-performance-fixture', 'status': 'ready',
                    'options': synthetic_options,
                    'result': {'cuts': synthetic_cuts, 'durationMs': 5_000_000, 'reason': None},
                }))
            else:
                route.continue_()
        page.route('**/silence-analysis**', synthetic_analysis)
        page.get_by_role('button',name='Analyze').click()
        page.get_by_role('checkbox',name='Remove pause 2000').wait_for()
        measurements = []
        checkbox = page.get_by_role('checkbox', name='Remove pause 1', exact=True)
        for _ in range(30):
            summary = page.locator('p').filter(has_text='selected for removal').first
            previous = summary.inner_text()
            started = time.perf_counter()
            if checkbox.is_checked():
                checkbox.uncheck(force=True)
            else:
                checkbox.check(force=True)
            page.wait_for_function("""previous => [...document.querySelectorAll('p')]
                .some(element => element.textContent.includes('selected for removal')
                    && element.textContent !== previous)""", arg=previous)
            measurements.append((time.perf_counter() - started) * 1000)
        assert len(measurements) == 30
        assert max(measurements) <= 100, f'Selection update took {max(measurements):.1f} ms'
        print(f'2000-cut review: 30 selection updates, max {max(measurements):.1f} ms')
    finally:
        browser.close()
