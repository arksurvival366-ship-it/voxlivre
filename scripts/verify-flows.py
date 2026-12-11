from pathlib import Path
import json, math, struct, wave, zipfile, re
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts'
FIX = OUT / 'fixtures'
FIX.mkdir(parents=True, exist_ok=True)
# Des fichiers de test réels, jamais injectés dans la bibliothèque livrée.
from reportlab.pdfgen import canvas
pdf = FIX / 'Histoire A.pdf'
c = canvas.Canvas(str(pdf)); c.drawString(72, 720, 'Document de test VOXLIVRE'); c.save()
epub = FIX / 'Histoire B.epub'
with zipfile.ZipFile(epub, 'w') as z:
    z.writestr('mimetype', 'application/epub+zip', compress_type=zipfile.ZIP_STORED)
    z.writestr('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
    z.writestr('book.opf', '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">test</dc:identifier><dc:title>Histoire B</dc:title><dc:language>fr</dc:language></metadata><manifest><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter"/></spine></package>')
    z.writestr('chapter.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Test</title></head><body><p>Un texte de test.</p></body></html>')
audio = FIX / 'Signal de test.wav'
with wave.open(str(audio), 'w') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
    w.writeframes(b''.join(struct.pack('<h', int(2500 * math.sin(2 * math.pi * 440 * i / 16000))) for i in range(16000 * 12)))
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':393, 'height':852}, is_mobile=True, has_touch=True, accept_downloads=True)
    errors=[]
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://localhost:8081/', wait_until='domcontentloaded', timeout=120000)
    page.get_by_text('Ma bibliothèque', exact=False).first.wait_for()
    for path in [pdf, epub]:
        with page.expect_file_chooser() as chooser:
            page.get_by_role('button', name=re.compile('^Importer un (autre )?livre$')).last.click()
        chooser.value.set_files(str(path))
        page.get_by_text(path.stem, exact=True).wait_for(state='visible')
    page.get_by_role('button', name='Ouvrir Histoire A dans le Studio').click()
    page.get_by_text('Voix de narration', exact=True).wait_for(state='visible')
    page.get_by_role('radio', name=re.compile('Histoire B')).click()
    page.get_by_role('button', name='Préparer une conversion').click()
    page.get_by_text('File de conversion', exact=True).wait_for(state='visible')
    page.get_by_role('button', name='Annuler Histoire B').wait_for(state='visible')
    page.get_by_text('Moteur requis', exact=True).wait_for(state='visible')
    page.get_by_text('0 %', exact=True).wait_for(state='visible')
    page.get_by_role('button', name='Annuler Histoire B').click()
    page.get_by_text('Annulée', exact=True).wait_for(state='visible')
    page.get_by_role('tab', name=re.compile('Studio')).click()
    page.get_by_role('radio', name='Gabriel, profil futur').click()
    page.get_by_role('button', name='Enregistrer les réglages').click()
    page.get_by_text('Réglages enregistrés', exact=True).wait_for()
    page.get_by_role('button', name='Compris', exact=True).click()
    page.wait_for_function('JSON.parse(localStorage.getItem("@voxlivre/library/v1")).data.settings.voiceId === "gabriel"')
    page.get_by_role('tab', name=re.compile('Écoute')).click()
    page.get_by_role('button', name='Importer un fichier audio').wait_for(state='visible')
    with page.expect_file_chooser() as chooser:
        page.get_by_role('button', name='Importer un fichier audio').click()
    chooser.value.set_files(str(audio))
    play = page.get_by_role('button', name='Lire le fichier audio', exact=True)
    expect(play).to_be_enabled(timeout=15000)
    play.click()
    page.get_by_role('button', name='Pause', exact=True).wait_for()
    page.wait_for_timeout(800)
    page.get_by_role('button', name='Pause', exact=True).click()
    slider = page.get_by_role('slider', name='Position de lecture')
    slider.scroll_into_view_if_needed()
    slider.tap(position={'x':slider.bounding_box()['width']/2, 'y':20})
    page.get_by_text(re.compile('^0:0[56]$')).wait_for(state='visible')
    page.get_by_role('button', name='Avancer de 15 secondes').click()
    page.get_by_text('0:12', exact=True).first.wait_for()
    page.get_by_role('tab', name=re.compile('Exports')).click()
    page.get_by_role('button', name='Télécharger le fichier').wait_for(state='visible')
    with page.expect_download() as download:
        page.get_by_role('button', name='Télécharger le fichier').click()
    assert download.value.suggested_filename == audio.name
    expect(page.get_by_role('button', name='Créer une archive ZIP')).to_be_disabled()
    page.reload(wait_until='domcontentloaded', timeout=120000)
    page.get_by_text('Pas encore de fichier audio.', exact=True).wait_for(state='visible')
    saved = page.evaluate('JSON.parse(localStorage.getItem("@voxlivre/library/v1")).data')
    assert saved['settings']['voiceId'] == 'gabriel'
    assert saved['books'] == [] and saved['audio'] == []
    assert not errors, errors
    result = {'result':'passed', 'surface':'Expo Web, viewport smartphone', 'flows':['Import PDF/EPUB', 'Changement livre Studio', 'Tâche bloquée 0 %', 'Annulation', 'Réglages sauvegardés', 'Import WAV', 'Lecture/pause', 'Recherche temporelle', 'Export téléchargement', 'ZIP désactivé', 'Rechargement web honnête'], 'page_errors':errors, 'native_device_tested':False}
    (OUT / 'flow-check.json').write_text(json.dumps(result, ensure_ascii=False, indent=2))
    print('Parcours réels : imports, Studio, tâche bloquée, audio et export validés.')
    browser.close()
