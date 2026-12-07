from pathlib import Path
from playwright.sync_api import sync_playwright
import json
p=Path(__file__).resolve().parent.parent
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True)
    page=browser.new_page(viewport={'width':1440,'height':1000})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto((p/'index.html').as_uri())
    page.screenshot(path=str(p/'desktop-review.png'),full_page=True)
    assert page.title() == 'Revezza · Escalas'
    assert page.locator('.brand').inner_text() == 'Revezza'
    assert page.locator('.brand-logo').evaluate('(img) => img.complete && img.naturalWidth === 256')
    assert page.locator('link[rel=icon]').get_attribute('href') == page.locator('.brand-logo').get_attribute('src')
    print('BOOT',page.locator('h1').inner_text(),errors)
    print('STATE',page.evaluate('({valid:valid(db),people:W().people.length,version:db.version})'))
    page.get_by_role('button',name='Gerar escala',exact=True).click()
    page.get_by_role('button',name='Gerar prévia',exact=True).click()
    assert page.locator('#preview').inner_text()
    before=page.evaluate('JSON.stringify(W().grid)')
    assert page.evaluate('JSON.stringify(W().grid)')==before
    page.get_by_role('button',name='Aplicar proposta',exact=True).click()
    assert page.evaluate('JSON.stringify(W().grid)')!=before
    page.locator('#undo').click()
    assert page.evaluate('JSON.stringify(W().grid)')==before
    page.locator('[data-cell]').first.click()
    page.locator('#cellChoice').select_option('a')
    page.locator('#saveCell').click()
    assert page.locator('.working').count()==1
    page.locator('#undo').click()
    page.locator('[data-tab="Turnos"]').click()
    page.locator('[data-edit-kind]').first.click()
    page.locator('#editRecord input[name="name"]').fill('Noite')
    page.locator('#editRecord input[name="start"]').fill('18:00')
    page.locator('#editRecord input[name="end"]').fill('02:00')
    page.locator('#editRecord input[name="bs"]').fill('22:00')
    page.locator('#editRecord input[name="be"]').fill('23:00')
    page.get_by_role('button',name='Salvar cadastro',exact=True).click()
    assert page.evaluate('valid(db)')
    assert page.evaluate('duration(W().shifts[0])')==420
    page.reload()
    assert page.evaluate('W().shifts[0].end')=='02:00'
    assert page.evaluate('locked')==False
    print('OVERNIGHT + RELOAD OK')
    result=page.evaluate('''() => {
      const w=base(); w.people=[{id:'p',name:'Teste',role:'Salão',limit:44,off:[]}];
      w.shifts=[{id:'night',name:'Noite',start:'18:00',end:'02:00',bs:'22:00',be:'23:00'}];
      w.needs=[{id:'need',role:'Salão',start:'23:00',end:'02:00',qty:[1,0,0,0,0,0,0]}];
      set(w,'p',0,'night');
      const s=slots(w);return {next:s.filter(x=>x.d===1).length, covered:s.every(x=>coverage(w,x)===1),rest:restOK(w,w.people[0],1,{start:'09:00',end:'17:00',bs:'12:00',be:'13:00'})};
    }''')
    assert result=={'next':8,'covered':True,'rest':False},result
    page.locator('#nextWeek').click()
    page.locator('#createEmpty').click()
    assert page.evaluate('W().people.length')==6
    assert page.evaluate('Object.keys(W().grid).length')==0
    page.locator('[data-tab="Equipe"]').click()
    page.locator('[data-edit-kind]').first.click()
    page.locator('#editRecord input[name="name"]').fill('Nome novo')
    page.get_by_role('button',name='Salvar cadastro',exact=True).click()
    assert page.evaluate('db.weeks[monday(week,-7)].people[0].name')=='Lia'
    print('HISTORY OK')
    page.locator('[data-tab="Escala"]').click()
    page.set_viewport_size({'width':375,'height':812})
    page.reload()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert page.locator('.day-list').count()==1
    page.screenshot(path=str(p/'mobile-review.png'),full_page=True)
    print('MOBILE OK', errors)
    assert not errors,errors
    browser.close()
