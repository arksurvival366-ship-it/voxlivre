from pathlib import Path
import json
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts'
OUT.mkdir(exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 393, 'height': 852}, device_scale_factor=2, is_mobile=True, has_touch=True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://localhost:8081/', wait_until='domcontentloaded', timeout=120000)
    page.get_by_text('Ma bibliothèque', exact=False).first.wait_for(timeout=30000)
    page.screenshot(path=str(OUT / 'voxlivre-mobile.png'))
    assert page.get_by_role('tab').count() == 5
    assert page.get_by_role('button', name='Importer un livre', exact=True).count() >= 1
    for name, heading in [('Studio', 'Voix de narration'), ('Conversions', 'File de conversion'), ('Écoute', 'Place à l’écoute.'), ('Exports', 'Fichiers audio')]:
        page.get_by_role('tab', name=name, exact=False).click()
        page.get_by_text(heading, exact=True).wait_for(state='visible')
        page.wait_for_timeout(350)
        page.screenshot(path=str(OUT / f'{name.lower().replace("é", "e")}.png'))
    page.get_by_role('tab', name='Bibliothèque', exact=False).click()
    assert not errors, errors
    (OUT / 'preview-check.json').write_text(json.dumps({'viewport': [393, 852], 'tabs': 5, 'page_errors': errors, 'result': 'passed'}, ensure_ascii=False, indent=2))
    print('Aperçu smartphone : cinq onglets, aucun plantage JavaScript.')
    browser.close()
