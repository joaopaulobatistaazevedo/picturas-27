import json
import os
from urllib.parse import urlsplit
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
        page.get_by_role('button', name='Listen').first.click()
        second = page.get_by_role('checkbox', name='Remove pause 2')
        second.uncheck()
        second_start = page.get_by_role('spinbutton', name='Start in milliseconds').nth(1)
        edited_start = str(int(second_start.input_value()) + 10)
        second_start.fill(edited_start)
        assert not second.is_checked()
        savings = page.get_by_test_id('silence-savings').inner_text()
        page.get_by_role('button',name='Save',exact=True).click()
        page.wait_for_timeout(800)
        page.reload()
        page.get_by_role('button',name='Remove silence').click()
        page.get_by_role('button',name='Listen').first.wait_for()
        assert page.locator('select').first.input_value() == 'gentle'
        assert second.is_visible() and not second.is_checked()
        assert second_start.input_value() == edited_start
        second.check()
        assert page.get_by_test_id('silence-savings').inner_text() != savings
        second.uncheck()
        assert page.get_by_test_id('silence-savings').inner_text() == savings
        assert page.get_by_role('slider',name='Minimum pause 1000 ms').count() == 1
        attempts = 0

        def interrupted_analysis(route):
            method = route.request.method
            path = urlsplit(route.request.url).path
            if method == 'POST':
                outcome = 'failed' if not attempts else 'cancelled'
                route.fulfill(status=202, json={'id': f'interrupted-analysis-{outcome}', 'status': 'pending'})
            elif path.endswith('interrupted-analysis-failed'):
                route.fulfill(status=200, json={'status': 'failed', 'error': 'Test analysis failed'})
            elif path.endswith('interrupted-analysis-cancelled'):
                status = 'cancelled' if method == 'DELETE' else 'pending'
                route.fulfill(status=200, json={'status': status})
            else:
                route.continue_()

        interrupted_route = '**/silence-analysis**'
        page.route(interrupted_route, interrupted_analysis)
        page.get_by_role('button', name='Analyze').click()
        page.get_by_role('alert').filter(has_text='Test analysis failed').wait_for()
        assert second.is_visible() and not second.is_checked()
        assert second_start.input_value() == edited_start
        attempts += 1
        page.get_by_role('button', name='Analyze').click()
        cancel = page.get_by_role('button', name='Cancel analysis')
        with page.expect_response(lambda response: response.request.method == 'DELETE'
                                  and urlsplit(response.url).path.endswith('interrupted-analysis-cancelled')) as result:
            cancel.click()
        assert result.value.json()['status'] == 'cancelled'
        cancel.wait_for(state='detached')
        assert second_start.input_value() == edited_start
        assert page.get_by_test_id('silence-savings').inner_text() == savings
        page.unroute(interrupted_route, interrupted_analysis)
        print('Previous review restored after worker failure and retained during cancellation')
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
        page_picker = page.get_by_role('combobox', name='Pause page')
        page_picker.select_option('39')
        last = page.get_by_role('checkbox', name='Remove pause 2000')
        last.uncheck()
        page_picker.select_option('0')
        page_picker.select_option('39')
        assert not last.is_checked()
        measurements = []
        for index in range(30):
            page_picker.select_option('0' if index % 2 == 0 else '39')
            number = 1 if index % 2 == 0 else 2000
            checkbox = page.get_by_role('checkbox', name=f'Remove pause {number}', exact=True)
            checkbox.evaluate("""target => {
                const summary = document.querySelector('[data-testid="silence-savings"]');
                const previous = summary.textContent;
                window.savingsPaintMs = new Promise((resolve, reject) => {
                    let started;
                    const observer = new MutationObserver(() => {
                        if (started === undefined || summary.textContent === previous) return;
                        observer.disconnect();
                        clearTimeout(timeout);
                        requestAnimationFrame(() => requestAnimationFrame(() => {
                            resolve(performance.now() - started);
                        }));
                    });
                    const timeout = setTimeout(() => {
                        observer.disconnect();
                        reject(new Error('Savings did not update'));
                    }, 2000);
                    observer.observe(summary, { childList: true, subtree: true, characterData: true });
                    target.addEventListener('click', () => { started = performance.now(); },
                        { once: true });
                });
            }""")
            checkbox.click()
            measurements.append(page.evaluate('window.savingsPaintMs'))
        assert len(measurements) == 30
        assert max(measurements) <= 100, f'Selection update took {max(measurements):.1f} ms'
        print(f'2000-cut review: 30 click-to-paint updates, '
              f'max {max(measurements):.1f} ms (limit 100 ms)')
    finally:
        browser.close()
