"""Offline browser smoke test. Requires Playwright and a completed static build."""
from playwright.sync_api import sync_playwright
import os,json,threading,functools,http.server,time
from pathlib import Path
root=Path(__file__).resolve().parents[1]
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(root/'build')))
threading.Thread(target=srv.serve_forever,daemon=True).start()
origin='http://127.0.0.1:'+str(srv.server_port)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('BG_BROWSER'),args=['--no-sandbox'])
 for role,width in [('business',1280),('business',390),('client',390),('admin',390)]:
  page=b.new_page(viewport={'width':width,'height':850})
  page.set_default_timeout(10000)
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  user={'id':'test','email':'demo@example.invalid','role':'authenticated'}
  profile={**user,'full_name':'Demo','role':role}
  session={'access_token':'demo','refresh_token':'demo','expires_at':int(time.time())+1800,'user':user}
  page.add_init_script("localStorage.bg_lang=localStorage.bg_lang||'ru';localStorage.setItem('sb-xvlvbrgvwyknwhrqrcyq-auth-token',"+json.dumps(json.dumps(session))+");")
  sales=[];approvals=[]
  def route(r):
   if r.request.url.startswith(origin):return r.continue_()
   if 'supabase.co/' not in r.request.url:return r.abort()
   path=r.request.url.split('?')[0].split('/')[-1]
   data={'profiles':[profile],'companies':[{'id':'test','company_name':'Demo','business_type':'Coffee','cashback_rate':5}],'get_client_portal':{'memberships':[{'id':'card','company_id':'test','company_name':'Demo','bonuses_balance':500}]},'get_admin_overview':{'stats':{},'users':[],'businesses':[]}}.get(path,[])
   if path=='bg31':
    args=r.request.post_data_json
    data={'viewer':'test','company':'Demo','role':'owner','rate':5,'customers':[{'id':'abcdef78','name':'Айша','balance':800,'linked':True}],'products':[{'name':'Латте','id':'a','stock':4,'price':2500,'cost':500,'threshold':1}]}
    op=args['op']
    if op=='pending':data=[{'id':'sample','shop':'Demo','due':4500,'amount':500,'earned':225,'expires':'2099-01-01','state':'pending','balance':800}] if role=='client' and not approvals else []
    if op=='yes':approvals.append(args['p'])
    if op=='inbox':data={'jobs':[{'shop':'staff','name':'Demo'}]}
    if op=='costs':data=[{'id':'tx','cost':900}]
    if op=='request':data={'state':'pending','expires':'2099-01-01'}
    if op=='status':data={'state':'yes','expires':'2099-01-01'}
    if args['op']=='sale':
     sales.append(args['p']);data={'paid':2500,'earned':0}
   r.fulfill(json=data)
  page.route('**/*',route)
  page.goto(origin)
  def click(t):page.get_by_text(t,exact=True).filter(visible=True).first.click()
  dialog=page.get_by_role('dialog')
  def lesson(steps):
   for step in steps:
    if step=='cart':dialog.get_by_text('+',exact=True).click()
    elif step=='receipt':dialog.get_by_text('Чек',exact=True).click()
    elif step=='pay':dialog.locator('select').last.select_option('card')
    elif step:
     for n,v in enumerate(step.split('/')):dialog.locator('input').nth(n).fill(v)
    dialog.locator('.btn-primary').last.click()
   dialog.get_by_text('Готово! Учебные данные остались в тренировке.',exact=True).wait_for()
   dialog.locator('.btn-primary').last.click()
   assert not sales
  try:
   if role=='business':
    dialog=page.get_by_role('dialog')
    dialog.get_by_text("Касса",exact=True).click()
    dialog.get_by_text("Продолжить позже").click()
    if width==1280:
     click("Обучение")
     assert dialog.locator('select').first.input_value()=='1'
     lesson(['Капучино','1500/600','cart','12AB34','75','pay','receipt','900','1500','COFFEE',''])
    def nav(t):
     if width<700 and t not in ['Касса','Клиенты','Финансы','Главная']:click('Ещё')
     page.locator(('.bottom-nav' if t in ['Касса','Клиенты','Финансы','Главная'] else '.sheet-list') if width<700 else '.sidebar').get_by_text(t,exact=True).click()
    nav('Касса')
    click('+')
    click('Чеки');page.locator('button.chip').filter(has_text='Касса').first.click()
    click('Далее');click('Продолжить без карты');click('Оплата получена · Записать')
    click('Следующая продажа')
    assert len(sales)==1 and sales[0]['expected']==2500
    page.get_by_label("Быстрая продажа · сумма, ₸").fill('5000')
    click('Далее');page.get_by_label("Код или имя клиента").fill('ABCDEF')
    page.get_by_label("Списать бонусы").fill('500')
    page.get_by_role('button',name='К оплате').click()
    click('Запросить списание');click('Оплата получена · Записать');click('Следующая продажа')
    assert len(sales)==2 and sales[-1]['use']==500
    page.get_by_label('Быстрая продажа · сумма, ₸').fill('350')
    click('Сразу без карты');click('Оплата получена · Записать');click('Следующая продажа')
    assert sales[-1]['expected']==350 and sales[-1]['client'] is None
    for t,sub in [('Склад',''),('Клиенты','Карточки'),('Акции','Предложения'),('Аналитика','Отчёт'),('Профиль','Управление'),('Финансы',''),('Записи','')]:
     nav(t)
     if sub:click(sub)
     page.wait_for_timeout(160)
     assert page.evaluate('document.documentElement.scrollWidth')<=width+2,t
    click("Записать");page.get_by_text("Введите название услуги",exact=True).wait_for()
    page.get_by_label('Услуга').fill('Demo')
    page.locator('input[type=date]').fill("2020-01-01")
    click("Записать");page.get_by_text("Выберите будущее время по Алматы",exact=True).wait_for()
   if role=='client':
    page.get_by_role('dialog').get_by_role('button',name='QR компании').click()
    lesson(['','','75','','525','receipt','','0'])
    click('Подтвердить')
    page.get_by_text("Подтвердить",exact=True).first.wait_for(state="hidden")
    assert approvals==[{'id':'sample'}]
    click('Бонусы');click('Мои чеки');click('Предложения');click('Записи');click('Поддержка')
    page.locator('button.chip').filter(has_text='Работа').click()
    lesson(['Кап','cart','12AB34','100','pay','receipt'])
   if role=='admin':
    click('Подробнее');page.get_by_text('Возвраты',exact=True).first.wait_for()
   if role=='business' and width==390:
    for lang,skip,quick in [('kk','Өткізу','Жылдам сату · сома, ₸'),('en','Skip','Quick sale · amount, ₸')]:
     page.add_init_script("localStorage.removeItem('bg31_onboarded_test');")
     page.evaluate("localStorage.bg_lang='"+lang+"'")
     page.reload()
     dialog.get_by_text(skip,exact=True).first.wait_for()
     dialog.get_by_text(skip,exact=True).first.click()
     page.locator('.bottom-nav button').nth(1).click()
     page.get_by_text(quick,exact=True).first.wait_for()
   assert not errors,errors
   print(role,width,'OK',flush=True)
  except Exception:
   print(errors,page.locator('body').inner_text()[:1250]);raise
  page.close()
 b.close()
srv.shutdown()
