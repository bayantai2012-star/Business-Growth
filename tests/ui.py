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
  page.add_init_script("localStorage.bg_lang='ru';localStorage.bg_onboarded_test='1';localStorage.setItem('sb-xvlvbrgvwyknwhrqrcyq-auth-token',"+json.dumps(json.dumps(session))+");")
  sales=[]
  def route(r):
   if r.request.url.startswith(origin):return r.continue_()
   if 'supabase.co/' not in r.request.url:return r.abort()
   path=r.request.url.split('?')[0].split('/')[-1]
   data={'profiles':[profile],'companies':[{'id':'test','company_name':'Demo','business_type':'Coffee','cashback_rate':5}],'get_client_portal':{'memberships':[{'id':'card','company_id':'test','company_name':'Demo','bonuses_balance':500}]},'get_admin_overview':{'stats':{},'users':[],'businesses':[]}}.get(path,[])
   if path=='bg3':
    args=r.request.post_data_json
    data={'company':'Demo','role':'owner','rate':5,'customers':[],'products':[{'name':'Латте','id':'a','stock':4,'price':2500,'cost':500,'threshold':1}]}
    if args['op']=='sale':
     sales.append(args['p']);data={'paid':2500,'earned':0}
   r.fulfill(json=data)
  page.route('**/*',route)
  page.goto(origin)
  def click(t):page.get_by_text(t,exact=True).filter(visible=True).first.click()
  try:
   if role=='business':
    if width<700:click('Ещё')
    page.locator('.sheet-list' if width<700 else '.sidebar').get_by_text('Касса',exact=True).click()
    click('+')
    click('Записать продажу')
    page.get_by_role('status').first.wait_for()
    assert len(sales)==1 and sales[0]['expected']==2500
    for t in ['Каталог','Склад','Карточки','Предложения','Отчёт','Записи','Условия','Филиалы','Сотрудники','Журнал','Чеки']:
     page.locator('button.chip').filter(has_text=t).first.click()
     assert page.evaluate('document.documentElement.scrollWidth')<=width+2,t
   if role=='client':
    click('Подтвердить списание');page.locator('input[type=number]').first.wait_for()
    click('Мои чеки');click('Записи');click('Поддержка')
   if role=='admin':
    click('Подробнее');page.get_by_text('Возвраты',exact=True).first.wait_for()
   assert not errors,errors
   print(role,width,'OK',flush=True)
  except Exception:
   print(errors,page.locator('body').inner_text()[:520]);raise
  page.close()
 b.close()
srv.shutdown()
