from pathlib import Path

from playwright.sync_api import sync_playwright


def exercise(page):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto((Path(__file__).resolve().parent.parent / 'index.html').as_uri())

    def navigate(tab):
        if page.locator('#menu').is_visible():
            page.locator('#menu').click()
        page.locator(f'[data-tab="{tab}"]').click()

    page.evaluate("set(W(),'p0',0,'a'); update('')")
    page.locator('#schedulePublish').click()
    page.locator('#publishRevision').click()
    assert 'Lia: Abertura' in page.locator('#publicationText').input_value()
    page.locator('#closeDialog').click()

    page.locator('#scheduleTemplates').click()
    page.locator('#saveTemplate input[name=name]').fill('Semana normal')
    page.locator('#saveTemplate input[name=withGrid]').check()
    page.get_by_role('button',name='Salvar modelo da semana atual').click()
    assert page.get_by_role('button',name='Usar Semana normal').is_visible()
    page.locator('#closeDialog').click()

    navigate('Hoje')
    monday = page.evaluate('week')
    page.locator('#operationDate').evaluate("(el, date) => { el.value=date; el.dispatchEvent(new Event('change',{bubbles:true})); }",monday)
    page.get_by_role('button',name='Registrar falta',exact=True).click()
    page.locator('#confirmAbsence').click()
    assert not page.locator('[data-use-person="p0"]').count()
    assert not page.locator('[data-use-person="p3"]').count()
    page.locator('[data-use-person="p1"]').click()
    assert page.evaluate("get(W(),'p1',0)")=='a'
    assert page.evaluate("get(W(),'p0',0)")==''

    navigate('Escala')
    page.locator('#schedulePublish').click()
    page.locator('#publishRevision').click()
    notice = page.locator('#publicationText').input_value()
    assert 'Lia: Abertura' in notice and 'turno removido' in notice and 'Ravi: Abertura' in notice
    page.locator('#closeDialog').click()

    navigate('Custos e vendas')
    page.locator('#editRates').click()
    page.locator('#costEditor input[name=p1]').fill('25')
    page.get_by_role('button',name='Salvar custos').click()
    assert '175,00' in page.locator('.budget-summary strong').inner_text()
    page.locator('#importSales').click()
    file = {'name':'vendas.csv','mimeType':'text/csv','buffer':f'data;hora;pedidos;vendas\n{monday};18:00;26;1240,50\n'.encode()}
    page.locator('#salesFile').set_input_files(file)
    page.locator('#saveSales').click()
    assert '1.240,50' in page.locator('#app').inner_text()
    assert '26' in page.locator('.budget-panel').last.inner_text()

    navigate('Planejador')
    page.locator('#visualGenerate').click()
    assert page.locator('.proposal-cost').is_visible()
    page.locator('#keepScenario').click()
    page.locator('#planDay').select_option('4')
    page.locator('#visualGenerate').click()
    assert 'Prévia guardada' in page.locator('.proposal-cost').inner_text()

    navigate('Escala')
    page.locator('#nextWeek').click()
    page.locator('#createEmpty').click()
    page.locator('#scheduleTemplates').click()
    page.get_by_role('button',name='Usar Semana normal').click()
    page.locator('#modelNeeds').check()
    page.locator('#applyTemplate').click()
    assert page.evaluate("get(W(),'p0',0)")=='a'
    assert page.evaluate("get(W(),'p1',0)")==''
    assert page.evaluate('valid(db)')
    page.reload()
    assert page.evaluate('operations().templates.length')==1
    assert page.evaluate('operations().sales.length')==1
    assert page.evaluate('operations().absences.length')==1
    assert page.evaluate('Object.values(operations().publications)[0].length')==2
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    navigate('Semanas e backup')
    with page.expect_download() as exported:
        page.locator('#backup').click()
    path=exported.value.path()
    restored=page.context.browser.new_page()
    restored.on('dialog',lambda dialog:dialog.accept())
    restored.goto(page.url)
    restored.locator('[data-tab="Semanas e backup"]').click()
    restored.locator('#restore').set_input_files(str(path))
    restored.wait_for_function('operations().sales.length===1')
    assert restored.evaluate('operations().templates.length===1 && operations().absences.length===1')
    restored.close()
    assert not errors,errors


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch()
        for width in (1440,375):
            page=browser.new_page(viewport={'width':width,'height':900})
            exercise(page)
            print(f'{width}px: substituição, publicação, modelos, custos, CSV e recarga OK')
            page.close()
