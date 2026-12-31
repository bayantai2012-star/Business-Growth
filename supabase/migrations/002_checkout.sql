-- 3.1 keeps the original application and data intact.
alter table bg3.offers add column discount numeric(5,2) not null default 0 check(discount between 0 and 99);
alter table bg3.receipts add column savings numeric(14,2) not null default 0;
create table bg3.consent(
 id uuid primary key,shop uuid not null references public.companies on delete cascade,
 client uuid not null references public.clients on delete cascade, cashier uuid not null references public.profiles on delete cascade,
 cart jsonb not null, amount numeric not null, payable numeric not null, earned numeric not null,
 state text not null default 'pending',expires timestamptz not null default now()+interval '3 minutes');
create index on bg3.consent(client,expires);
create table bg3.shifts(id uuid primary key default gen_random_uuid(),shop uuid references public.companies on delete cascade, staff uuid references public.profiles on delete set null,started timestamptz default now(),ended timestamptz);
create unique index active_shift on bg3.shifts(shop,staff) where ended is null;
alter table bg3.consent enable row level security;
alter table bg3.shifts enable row level security;
revoke all on bg3.consent,bg3.shifts from public,anon,authenticated;
create function bg3.run31(op text,p jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 me uuid:=auth.uid(); s uuid:=coalesce((p->>'shop')::uuid,me); k uuid:=(p->>'id')::uuid;
 cid uuid:=(p->>'client')::uuid; loc uuid:=(p->>'branch')::uuid;
 perm text; label text:=left(trim(p->>'name'),100); note text;
 cust public.clients; prod bg3.products; oldsale bg3.receipts; cfg bg3.preferences;
 lines jsonb:='[]'; item jsonb; qty int; gross numeric:=0; costs numeric:=0;
 spend numeric:=coalesce((p->>'use')::numeric,0); bonus numeric:=0; due numeric; tid uuid;
 rate numeric; today date:=(now() at time zone 'Asia/Almaty')::date;
 pct numeric:=0; saved numeric:=0; cons bg3.consent; startat timestamptz; dur int; promo uuid; hits int; outval jsonb:='{}';
begin
 if me is null then raise exception 'Войдите заново';end if;
 if op='pending' then
 return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'shop',co.company_name,'amount',r.amount,'due',r.payable,'earned',r.earned,'balance',c.bonuses_balance,'expires',r.expires,'state',r.state) order by r.expires desc) from bg3.consent r join public.clients c on c.id=r.client join public.companies co on co.id=r.shop where c.user_id=me and r.expires>now() and r.state in ('pending','yes')),'[]');
 elsif op in ('yes','no') then
 update bg3.consent r set state=op where r.id=k and r.expires>clock_timestamp() and (r.state='pending' or (op='no' and r.state='yes')) and exists(select from public.clients c where c.id=r.client and c.user_id=me);
 if not found then raise exception 'Запрос уже закрыт. Попросите кассира повторить.';end if;return '{}';
 elsif op='ticket' then
 insert into bg3.tickets(author,body) values(me,p->>'text'); return '{}';
 elsif op='inbox' then
 return jsonb_build_object('tickets',(select jsonb_agg(to_jsonb(t) order by at desc) from bg3.tickets t where author=me),
 'jobs',(select jsonb_agg(jsonb_build_object('shop',shop,'name',company_name,'permission',permission)) from bg3.team join public.companies on id=shop where member=me),
 'receipts',(select jsonb_agg(to_jsonb(r)-'cost'-'operator'-'tx' order by r.at desc) from bg3.receipts r join public.clients c on c.id=r.client where c.user_id=me),
 'offers',(select jsonb_agg(to_jsonb(o)-'budget') from bg3.offers o join bg3.targets t on o.id=t.offer join public.clients c on c.id=t.client where c.user_id=me and o.ends>=today),
 'bookings',(select jsonb_agg(to_jsonb(b) order by starts desc) from bg3.bookings b join public.clients c on c.id=b.client where c.user_id=me),
 'approvals',(select jsonb_agg(to_jsonb(a)) from bg3.approvals a join public.clients c on c.id=a.client where c.user_id=me and expires>now()));
 elsif op in ('admin','reply') then
 if not exists(select from public.profiles where id=me and role='admin') then raise exception 'Нет доступа';end if;
 if op='reply' then update bg3.tickets set reply=left(p->>'text',1500) where id=k; return '{}';end if;
 return jsonb_build_object('tickets',(select jsonb_agg(to_jsonb(t) order by at desc) from bg3.tickets t),
 'daily',(select jsonb_agg(z) from (select (created_at at time zone 'Asia/Almaty')::date as day,count(*) as registrations from public.profiles group by 1 order by 1 desc limit 14) z),
 'logs',(select jsonb_agg(to_jsonb(a) order by at desc) from (select id,shop,kind,at from bg3.audit order by id desc limit 100)a),
 'count',(select count(*) from bg3.receipts where voided is null),'refunds',(select count(*) from bg3.receipts where voided is not null));
 end if;
 if op='book' and exists(select from public.clients where id=cid and user_id=me and company_id=s) then perm:='client';
 elsif op='cancel' and exists(select from bg3.bookings b join public.clients c on c.id=b.client where b.id=k and b.shop=s and c.user_id=me) then perm:='client';
 elsif me=s and exists(select from public.companies where id=s) then perm:='owner';
 else select permission into perm from bg3.team where shop=s and member=me;end if;
 if perm is null then raise exception 'Нет доступа';end if;
 if op in ('status','withdraw') then
 if op='withdraw' then update bg3.consent set state='cancel' where id=k and cashier=me and shop=s and state in ('pending','yes');end if;
 select * into cons from bg3.consent where id=k and cashier=me and shop=s;
 return jsonb_build_object('expires',cons.expires,'state',case when cons.expires<now() then 'expired' else cons.state end);end if;
 if op='costs' and perm='owner' then
 return coalesce((select jsonb_agg(jsonb_build_object('id',tx,'cost',cost)) from bg3.receipts where shop=s and voided is null),'[]');end if;
 if op='workspace' then
 return jsonb_build_object(
 'viewer',me,
 'shifts',(select jsonb_agg(to_jsonb(x) order by started desc) from (select h.*,(select count(*) from bg3.receipts r where r.shop=s and r.operator=h.staff and r.voided is null and r.at between h.started and coalesce(h.ended,now())) as sales,(select coalesce(sum(r.paid),0) from bg3.receipts r where r.shop=s and r.operator=h.staff and r.voided is null and r.at between h.started and coalesce(h.ended,now())) as turnover from bg3.shifts h where shop=s and (staff=me or perm='owner') order by started desc limit 100)x),
 'role',perm,'company',(select company_name from public.companies where id=s),'rate',(select cashback_rate from public.companies where id=s),
 'settings',(select to_jsonb(a) from bg3.preferences a where shop=s),
 'branches',(select jsonb_agg(to_jsonb(a) order by name) from bg3.locations a where shop=s),
 'products',(select jsonb_agg(case when perm='cashier' then to_jsonb(a)-'cost' else to_jsonb(a) end order by name) from bg3.products a where shop=s),
 'receipts',(select jsonb_agg(case when perm='cashier' then to_jsonb(a)-'cost' else to_jsonb(a) end order by at desc) from bg3.receipts a where shop=s and (perm<>'cashier' or operator=me)),
 'customers',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'balance',bonuses_balance,'linked',user_id is not null,'last',last_purchase_date,'visits',purchases_count,'spent',total_spent) order by name) from public.clients where company_id=s and perm<>'analyst'),
 'notes',(select jsonb_agg(to_jsonb(n)) from bg3.notes n join public.clients c on c.id=n.client where c.company_id=s and perm in ('owner','manager')),
 'bookings',(select jsonb_agg(to_jsonb(b) order by starts) from bg3.bookings b where shop=s and perm<>'analyst'),
 'offers',(select jsonb_agg(case when perm='cashier' then jsonb_build_object('code',o.code,'discount',o.discount) else to_jsonb(o) end) from bg3.offers o where shop=s),
 'team',(select jsonb_agg(to_jsonb(t)||jsonb_build_object('name',a.full_name,'email',a.email)) from bg3.team t join public.profiles a on a.id=t.member where shop=s and perm='owner'),
 'logs',(select jsonb_agg(to_jsonb(l) order by id desc) from (select * from bg3.audit where shop=s and perm='owner' order by id desc limit 150)l));
 end if;
 if perm='analyst' or (perm='cashier' and op not in ('sale','book','request','open_shift','end_shift')) or (perm='manager' and op in ('team','settings','branch','import')) then raise exception 'Нет доступа';end if;
 select cashback_rate into strict rate from public.companies where id=s for update;
 if loc is not null and not exists(select from bg3.locations where id=loc and shop=s) then raise exception 'Нет филиала';end if;
 if cid is not null then select * into strict cust from public.clients where company_id=s and id=cid for update; end if;
 select * into cfg from bg3.preferences where shop=s;
 case op
 when 'open_shift' then
 insert into bg3.shifts(shop,staff) values(s,me);
 when 'end_shift' then
 update bg3.shifts set ended=now() where shop=s and staff=me and ended is null;
 if not found then raise exception 'Смена уже закрыта';end if;
 when 'settings' then
 insert into bg3.preferences values(s,(p->>'min_bill')::numeric,(p->>'cap')::numeric,(p->>'vip')::int,(p->>'dormant')::int,(p->>'goal')::numeric)
 on conflict(shop) do update set min_bill=excluded.min_bill,cap=excluded.cap,vip=excluded.vip,dormant=excluded.dormant,goal=excluded.goal;
 when 'branch' then insert into bg3.locations(shop,name) values(s,label);
 when 'team' then
 if p->>'permission'='remove' then delete from bg3.team where shop=s and member=k;
 else
 select a.id into strict k from public.profiles a join auth.users u on u.id=a.id where lower(a.email)=lower(trim(p->>'email')) and a.role='client' and u.email_confirmed_at is not null;
 insert into bg3.team values(s,k,p->>'permission') on conflict(shop,member) do update set permission=excluded.permission;
 end if;
 when 'import' then
 if jsonb_typeof(p->'rows')<>'array' or jsonb_array_length(p->'rows')>500 then raise exception 'Лимит 500 строк';end if;
 hits:=0;
 for item in select * from jsonb_array_elements(p->'rows') loop
 if length(trim(item->>'name'))>0 and length(regexp_replace(item->>'phone','[^0-9]','','g')) between 7 and 15 and
 not exists(select from public.clients where company_id=s and regexp_replace(phone,'[^0-9]','','g')=regexp_replace(item->>'phone','[^0-9]','','g')) then
 insert into public.clients(company_id,name,phone,email) values(s,left(trim(item->>'name'),100),left(item->>'phone',40),left(item->>'email',180));hits:=hits+1;
 end if;
 end loop;outval:=jsonb_build_object('imported',hits);
 when 'product' then
 insert into bg3.preferences(shop) values(s) on conflict do nothing;
 insert into bg3.products(shop,branch,name,sku,category,price,cost,stock,threshold)
 values(s,loc,label,nullif(trim(p->>'sku'),''),p->>'category',(p->>'price')::numeric,(p->>'cost')::numeric,(p->>'stock')::int,(p->>'threshold')::int);
 note:=label;
 when 'stock' then
 qty:=(p->>'qty')::int;
 update bg3.products set stock=stock+qty where id=k and shop=s and stock is not null and qty<>0 returning name into strict note;
 note:=note||' · '||qty;
 when 'archive' then update bg3.products set archived=not archived where id=k and shop=s returning name into strict note;
 when 'note' then
 if cid is null then raise exception 'Выберите клиента';end if;
 insert into bg3.notes values(cid,left(p->>'tag',50),left(p->>'note',1500)) on conflict(client) do update set tag=excluded.tag,note=excluded.note;
 update public.clients set name=coalesce(nullif(label,''),name) where id=cid;
 when 'offer' then
 if (p->>'ends')::date<today or length(trim(p->>'code'))<2 then raise exception 'Проверьте срок и промокод';end if;
 insert into bg3.offers(shop,title,code,ends,budget,discount) values(s,label,upper(trim(p->>'code')),(p->>'ends')::date,(p->>'budget')::numeric,coalesce((p->>'discount')::numeric,0)) returning id into promo;
 insert into bg3.targets select promo,c.id from public.clients c where company_id=s and user_id is not null and
 (case p->>'segment' when 'all' then true when 'vip' then purchases_count>=coalesce(cfg.vip,6) or total_spent>=100000 when 'lost' then last_purchase_date<=today-coalesce(cfg.dormant,30) when 'single' then purchases_count=1 else c.id=cid end);
 get diagnostics hits=row_count;
 if hits=0 then raise exception 'Нет участников с аккаунтом в этой группе';end if;
 insert into public.notifications(company_id,user_id,title,message) select s,c.user_id,label,upper(p->>'code')||' · '||(p->>'ends') from public.clients c join bg3.targets t on t.client=c.id where t.offer=promo;
 outval:=jsonb_build_object('sent',hits);
 when 'book' then
 if coalesce(length(label),0)=0 then raise exception 'Введите название услуги';end if;
 if nullif(p->>'start','') is null then raise exception 'Выберите дату и время';end if;
 startat:=(p->>'start')::timestamptz;
 if startat<=now() then raise exception 'Выберите будущее время по Алматы';end if;
 if startat>now()+interval '1 year' then raise exception 'Выберите дату в пределах года';end if;
 if (p->>'minutes') is null or (p->>'minutes') !~ '^[0-9]{1,3}$' then raise exception 'Укажите от 5 до 480 минут';end if;
 dur:=(p->>'minutes')::int;
 if dur not between 5 and 480 then raise exception 'Укажите от 5 до 480 минут';end if;
 note:=coalesce(nullif(trim(p->>'specialist'),''),'—');
 if exists(select from bg3.bookings where shop=s and status='booked' and lower(specialist)=lower(note) and starts<startat+make_interval(mins=>dur) and starts+make_interval(mins=>minutes)>startat) then raise exception 'Время занято';end if;
 insert into bg3.bookings(shop,client,service,starts,minutes,specialist) values(s,cid,label,startat,dur,note);
 insert into public.business_notifications(company_id,title,message) values(s,label,to_char(startat at time zone 'Asia/Almaty','DD.MM.YYYY HH24:MI')||' · '||note);
 when 'cancel' then update bg3.bookings set status='cancelled' where shop=s and id=k and status='booked' returning service into strict note;
 when 'sale','request' then
 if k is null or coalesce(p->>'payment','') not in ('card','cash','qr') then raise exception 'Выберите способ оплаты';end if;
 if exists(select from bg3.receipts where shop=s and id=k and operator=me) then return jsonb_build_object('id',k);end if;
 if jsonb_typeof(p->'items')<>'array' or jsonb_array_length(p->'items')>100 then raise exception 'Проверьте корзину';end if;
 for item in select * from jsonb_array_elements(p->'items') loop
 qty:=(item->>'qty')::int;
 if qty is null or qty<1 or qty>9999 then raise exception 'Проверьте количество';end if;
 if item->>'id'='quick' then
 if qty<>1 or coalesce((item->>'price')::numeric,0) not between 0.01 and 999999999 or coalesce((item->>'cost')::numeric,0) not between 0 and 999999999 then raise exception 'Проверьте сумму быстрой продажи';end if;
 gross:=gross+round((item->>'price')::numeric,2);costs:=costs+coalesce(round((item->>'cost')::numeric,2),0);
 lines:=lines||jsonb_build_array(jsonb_build_object('name',coalesce(nullif(left(trim(item->>'name'),90),''),'Быстрая продажа'),'qty',1,'price',round((item->>'price')::numeric,2))); continue;
 end if;
 select * into strict prod from bg3.products where id=(item->>'id')::uuid and shop=s and not archived and branch is not distinct from loc for update;
 if prod.stock<qty then raise exception 'Не хватает товара на складе';end if;
 if op='sale' then update bg3.products set stock=stock-qty where id=prod.id;end if;
 gross:=gross+qty*prod.price; costs:=costs+qty*prod.cost;
 lines:=lines||jsonb_build_array(jsonb_build_object('id',prod.id,'name',prod.name,'qty',qty,'price',prod.price));
 end loop;
 if (p->>'expected')::numeric is distinct from gross then raise exception 'Состав чека изменился. Обновите данные';end if;
 if coalesce(trim(p->>'code'),'')<>'' then
 select o.id,o.discount into promo,pct from bg3.offers o join bg3.targets t on o.id=t.offer where o.shop=s and o.code=upper(trim(p->>'code')) and t.client=cid and o.ends>=today;
 if not found then raise exception 'Код не подходит этой карте или истёк';end if;
 if exists(select from bg3.receipts where campaign=promo and client=cid and voided is null) then raise exception 'Промокод использован';end if;
 end if;
 saved:=round(gross*pct/100,2);gross:=gross-saved;
 if saved<>coalesce((p->>'savings')::numeric,0) then raise exception 'Обновите данные и проверьте скидку';end if;
 if gross<=0 or spend<0 or spend<>round(spend,2) or spend>=gross or spend>round(gross*coalesce(cfg.cap,50)/100,2) then raise exception 'Проверьте сумму и лимит списания';end if;
 if spend>0 and (cid is null or cust.bonuses_balance<spend) then raise exception 'Недостаточно бонусов';end if;
 due:=gross-spend;
 if cid is not null and due>=coalesce(cfg.min_bill,0) then bonus:=round(due*rate/100,2);end if;
 if op='request' then
 if exists(select from bg3.consent where id=k and cashier=me and shop=s and cart=p) then
 select * into cons from bg3.consent where id=k; return jsonb_build_object('state',cons.state,'expires',cons.expires);end if;
 if spend<=0 or cust.user_id is null then raise exception 'Выберите карту участника';end if;
 update bg3.consent set state='cancel' where client=cid and state in ('yes','pending');
 insert into bg3.consent(id,shop,client,cashier,cart,amount,payable,earned) values(k,s,cid,me,p,spend,due,bonus) returning * into cons;
 return jsonb_build_object('state',cons.state,'expires',cons.expires);
 end if;
 if spend>0 and cust.user_id is not null then
 update bg3.consent set state='spent' where id=k and shop=s and client=cid and cashier=me and expires>clock_timestamp() and state='yes' and cart=p and earned=bonus and payable=due;
 if not found then raise exception 'Клиент должен подтвердить этот заказ';end if;
 end if;
 if cid is not null then
 update public.clients set purchases_count=purchases_count+1,total_spent=total_spent+due,bonuses_balance=bonuses_balance-spend+bonus,last_purchase_date=today where id=cid;
 if cust.user_id is not null then insert into public.notifications(company_id,user_id,title,message) values(s,cust.user_id,'Покупка',due||' ₸ · +'||bonus||' / −'||spend);end if;
 end if;
 insert into public.transactions(company_id,client_id,type,amount,category,date,description,bonus) values(s,cid,'income',due,'Продажи',today,'Чек '||left(k::text,8),bonus) returning id into tid;
 insert into bg3.receipts(id,shop,branch,client,operator,tx,items,paid,used,earned,cost,payment,campaign,savings)
 values(k,s,loc,cid,me,tid,lines,due,spend,bonus,costs,p->>'payment',promo,saved);
 outval:=jsonb_build_object('id',k,'paid',due,'earned',bonus);note:=left(k::text,8)||' · '||due;
 when 'refund' then
 select * into strict oldsale from bg3.receipts where id=k and shop=s and voided is null for update;
 update bg3.receipts set voided=now() where id=k;
 for item in select * from jsonb_array_elements(oldsale.items) loop
 update bg3.products set stock=stock+(item->>'qty')::int where id=(item->>'id')::uuid and shop=s;
 end loop;
 update public.clients set bonuses_balance=bonuses_balance+oldsale.used where id=oldsale.client and company_id=s;
 -- Existing undo_purchase reverses the earned bonus, counts and spend once.
 delete from public.transactions where id=oldsale.tx and company_id=s;
 if not found then raise exception 'Операция не найдена';end if;
 note:=left(k::text,8);
 else raise exception 'Неизвестная операция';end case;
 insert into bg3.audit(shop,actor,kind,detail) values(s,me,op,note);
 return outval;
end$$;

create function public.bg31(op text,p jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select bg3.run31(op,p)$$;
revoke all on function bg3.run31(text,jsonb),public.bg31(text,jsonb) from public,anon;
grant execute on function bg3.run31(text,jsonb),public.bg31(text,jsonb) to authenticated;
