-- Additive migration. No changes to the existing profile or login flow.
create schema bg3;
revoke all on schema bg3 from public,anon,authenticated;
grant usage on schema bg3 to authenticated;
create table bg3.preferences(
 shop uuid primary key references public.companies on delete cascade,
 min_bill numeric(14,2) not null default 0 check(min_bill>=0),
 cap numeric not null default 50 check(cap between 0 and 100),
 vip int not null default 6 check(vip between 2 and 99999),
 dormant int not null default 30 check(dormant between 1 and 365),
 goal numeric(14,2) not null default 0 check(goal>=0));
create table bg3.locations(id uuid primary key default gen_random_uuid(), shop uuid not null references public.companies on delete cascade, name text not null check(length(trim(name)) between 1 and 90),unique(shop,name));
create table bg3.team(shop uuid references public.companies on delete cascade, member uuid references public.profiles on delete cascade, permission text check(permission in ('cashier','manager','analyst')),primary key(shop,member));
create table bg3.products(id uuid primary key default gen_random_uuid(),shop uuid not null references public.companies on delete cascade, branch uuid references bg3.locations on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100),sku text,category text,
 price numeric(14,2) not null check(price>0),cost numeric(14,2) not null check(cost>=0),
 stock int check(stock>=0), threshold int check(threshold>=0), archived boolean not null default false);
create unique index sku_unique on bg3.products(shop,coalesce(branch,shop),lower(sku)) where sku is not null and not archived;
create table bg3.notes(client uuid primary key references public.clients on delete cascade,tag text,note text);
create table bg3.audit(id bigint generated always as identity primary key,shop uuid references public.companies on delete cascade,actor uuid,kind text,detail text,at timestamptz default now());
create table bg3.approvals(client uuid primary key references public.clients on delete cascade,amount numeric(14,2) check(amount>0),expires timestamptz);
create table bg3.receipts(id uuid primary key,shop uuid not null references public.companies on delete cascade,branch uuid references bg3.locations on delete cascade,client uuid references public.clients on delete set null, operator uuid, tx uuid unique, items jsonb,paid numeric(14,2),used numeric(14,2),earned numeric(14,2),cost numeric(14,2),payment text,campaign uuid,at timestamptz default now(),voided timestamptz);
create index on bg3.receipts(shop,at);
create index on bg3.receipts(client);
create table bg3.bookings(id uuid primary key default gen_random_uuid(),shop uuid references public.companies on delete cascade, client uuid references public.clients on delete cascade, service text, starts timestamptz not null,minutes int not null check(minutes between 5 and 480),specialist text not null,status text default 'booked');
create table bg3.tickets(id uuid primary key default gen_random_uuid(),author uuid references public.profiles on delete cascade, body text check(length(trim(body)) between 1 and 1500), reply text,at timestamptz default now());
create table bg3.offers(id uuid primary key default gen_random_uuid(),shop uuid references public.companies on delete cascade,title text not null,code text not null,ends date not null,budget numeric(14,2) check(budget>=0),unique(shop,code));
create table bg3.targets(offer uuid references bg3.offers on delete cascade,client uuid references public.clients on delete cascade,primary key(offer,client));
do $$
declare t text;
begin
for t in select tablename from pg_tables where schemaname='bg3' loop
execute format('alter table bg3.%I enable row level security',t);
execute format('revoke all on bg3.%I from public,anon,authenticated',t);
end loop;
end$$;

-- Protect stock-backed entries from generic transaction deletion.
create function bg3.protect() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from bg3.receipts where tx=old.id and voided is null)
 and exists(select from public.companies where id=old.company_id) then
 raise exception 'Оформите возврат в разделе «Чеки»';end if;
 return old;
end$$;
revoke all on function bg3.protect() from public,anon,authenticated;
create trigger bg3_protect before delete on public.transactions for each row execute function bg3.protect();

create function bg3.run(op text,p jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 me uuid:=auth.uid(); s uuid:=coalesce((p->>'shop')::uuid,me); k uuid:=(p->>'id')::uuid;
 cid uuid:=(p->>'client')::uuid; loc uuid:=(p->>'branch')::uuid;
 perm text; label text:=left(trim(p->>'name'),100); note text;
 cust public.clients; prod bg3.products; oldsale bg3.receipts; cfg bg3.preferences;
 lines jsonb:='[]'; item jsonb; qty int; gross numeric:=0; costs numeric:=0;
 spend numeric:=coalesce((p->>'use')::numeric,0); bonus numeric:=0; due numeric; tid uuid;
 rate numeric; today date:=(now() at time zone 'Asia/Almaty')::date;
 startat timestamptz; dur int; promo uuid; hits int; outval jsonb:='{}';
begin
 if me is null then raise exception 'Войдите заново';end if;
 if op='ticket' then
 insert into bg3.tickets(author,body) values(me,p->>'text'); return '{}';
 elsif op='inbox' then
 return jsonb_build_object('tickets',(select jsonb_agg(to_jsonb(t) order by at desc) from bg3.tickets t where author=me),
 'jobs',(select jsonb_agg(jsonb_build_object('shop',shop,'name',company_name,'permission',permission)) from bg3.team join public.companies on id=shop where member=me),
 'receipts',(select jsonb_agg(to_jsonb(r)-'cost'-'operator'-'tx' order by r.at desc) from bg3.receipts r join public.clients c on c.id=r.client where c.user_id=me),
 'offers',(select jsonb_agg(to_jsonb(o)-'budget') from bg3.offers o join bg3.targets t on o.id=t.offer join public.clients c on c.id=t.client where c.user_id=me and o.ends>=today),
 'bookings',(select jsonb_agg(to_jsonb(b) order by starts desc) from bg3.bookings b join public.clients c on c.id=b.client where c.user_id=me),
 'approvals',(select jsonb_agg(to_jsonb(a)) from bg3.approvals a join public.clients c on c.id=a.client where c.user_id=me and expires>now()));
 elsif op='approve' then
 select * into strict cust from public.clients where id=cid and user_id=me for update;
 delete from bg3.approvals where client=cid;
 if spend>cust.bonuses_balance or spend<0 or spend<>round(spend,2) then raise exception 'Проверьте баланс';end if;
 if spend>0 then insert into bg3.approvals values(cid,spend,now()+interval '3 minutes');end if;
 return '{}';
 elsif op in ('admin','reply') then
 if not exists(select from public.profiles where id=me and role='admin') then raise exception 'Нет доступа';end if;
 if op='reply' then update bg3.tickets set reply=left(p->>'text',1500) where id=k; return '{}';end if;
 return jsonb_build_object('tickets',(select jsonb_agg(to_jsonb(t) order by at desc) from bg3.tickets t),
 'logs',(select jsonb_agg(to_jsonb(a) order by at desc) from (select id,shop,kind,at from bg3.audit order by id desc limit 100)a),
 'count',(select count(*) from bg3.receipts where voided is null),'refunds',(select count(*) from bg3.receipts where voided is not null));
 end if;
 if op='book' and exists(select from public.clients where id=cid and user_id=me and company_id=s) then perm:='client';
 elsif op='cancel' and exists(select from bg3.bookings b join public.clients c on c.id=b.client where b.id=k and b.shop=s and c.user_id=me) then perm:='client';
 elsif me=s and exists(select from public.companies where id=s) then perm:='owner';
 else select permission into perm from bg3.team where shop=s and member=me;end if;
 if perm is null then raise exception 'Нет доступа';end if;
 if op='workspace' then
 return jsonb_build_object(
 'role',perm,'company',(select company_name from public.companies where id=s),'rate',(select cashback_rate from public.companies where id=s),
 'settings',(select to_jsonb(a) from bg3.preferences a where shop=s),
 'branches',(select jsonb_agg(to_jsonb(a) order by name) from bg3.locations a where shop=s),
 'products',(select jsonb_agg(case when perm='cashier' then to_jsonb(a)-'cost' else to_jsonb(a) end order by name) from bg3.products a where shop=s),
 'receipts',(select jsonb_agg(case when perm='cashier' then to_jsonb(a)-'cost' else to_jsonb(a) end order by at desc) from bg3.receipts a where shop=s and (perm<>'cashier' or operator=me)),
 'customers',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'balance',bonuses_balance,'linked',user_id is not null,'last',last_purchase_date,'visits',purchases_count,'spent',total_spent) order by name) from public.clients where company_id=s and perm<>'analyst'),
 'notes',(select jsonb_agg(to_jsonb(n)) from bg3.notes n join public.clients c on c.id=n.client where c.company_id=s and perm in ('owner','manager')),
 'bookings',(select jsonb_agg(to_jsonb(b) order by starts) from bg3.bookings b where shop=s and perm<>'analyst'),
 'offers',(select jsonb_agg(to_jsonb(o)) from bg3.offers o where shop=s and perm<>'cashier'),
 'team',(select jsonb_agg(to_jsonb(t)||jsonb_build_object('name',a.full_name,'email',a.email)) from bg3.team t join public.profiles a on a.id=t.member where shop=s and perm='owner'),
 'logs',(select jsonb_agg(to_jsonb(l) order by id desc) from (select * from bg3.audit where shop=s and perm='owner' order by id desc limit 150)l));
 end if;
 if perm='analyst' or (perm='cashier' and op not in ('sale','book')) or (perm='manager' and op in ('team','settings','branch','import')) then raise exception 'Нет доступа';end if;
 select cashback_rate into strict rate from public.companies where id=s for update;
 if loc is not null and not exists(select from bg3.locations where id=loc and shop=s) then raise exception 'Нет филиала';end if;
 if cid is not null then select * into strict cust from public.clients where company_id=s and id=cid for update; end if;
 select * into cfg from bg3.preferences where shop=s;
 case op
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
 insert into bg3.offers(shop,title,code,ends,budget) values(s,label,upper(trim(p->>'code')),(p->>'ends')::date,(p->>'budget')::numeric) returning id into promo;
 insert into bg3.targets select promo,c.id from public.clients c where company_id=s and user_id is not null and
 (case p->>'segment' when 'all' then true when 'vip' then purchases_count>=coalesce(cfg.vip,6) or total_spent>=100000 when 'lost' then last_purchase_date<=today-coalesce(cfg.dormant,30) when 'single' then purchases_count=1 else c.id=cid end);
 get diagnostics hits=row_count;
 if hits=0 then raise exception 'Нет участников с аккаунтом в этой группе';end if;
 insert into public.notifications(company_id,user_id,title,message) select s,c.user_id,label,upper(p->>'code')||' · '||(p->>'ends') from public.clients c join bg3.targets t on t.client=c.id where t.offer=promo;
 outval:=jsonb_build_object('sent',hits);
 when 'book' then
 startat:=(p->>'start')::timestamptz;dur:=(p->>'minutes')::int;
 if startat<now() or startat>now()+interval '1 year' or coalesce(length(label),0)=0 then raise exception 'Проверьте дату и услугу';end if;
 note:=coalesce(nullif(trim(p->>'specialist'),''),'—');
 if exists(select from bg3.bookings where shop=s and status='booked' and lower(specialist)=lower(note) and starts<startat+make_interval(mins=>dur) and starts+make_interval(mins=>minutes)>startat) then raise exception 'Время занято';end if;
 insert into bg3.bookings(shop,client,service,starts,minutes,specialist) values(s,cid,label,startat,dur,note);
 insert into public.business_notifications(company_id,title,message) values(s,label,to_char(startat at time zone 'Asia/Almaty','DD.MM.YYYY HH24:MI')||' · '||note);
 when 'cancel' then update bg3.bookings set status='cancelled' where shop=s and id=k and status='booked' returning service into strict note;
 when 'sale' then
 if exists(select from bg3.receipts where shop=s and id=k and operator=me) then return jsonb_build_object('id',k);end if;
 if jsonb_typeof(p->'items')<>'array' or jsonb_array_length(p->'items')>100 then raise exception 'Проверьте корзину';end if;
 for item in select * from jsonb_array_elements(p->'items') loop
 qty:=(item->>'qty')::int;
 if qty is null or qty<1 or qty>9999 then raise exception 'Проверьте количество';end if;
 select * into strict prod from bg3.products where id=(item->>'id')::uuid and shop=s and not archived and branch is not distinct from loc for update;
 if prod.stock<qty then raise exception 'Не хватает товара на складе';end if;
 update bg3.products set stock=stock-qty where id=prod.id;
 gross:=gross+qty*prod.price; costs:=costs+qty*prod.cost;
 lines:=lines||jsonb_build_array(jsonb_build_object('id',prod.id,'name',prod.name,'qty',qty,'price',prod.price));
 end loop;
 if (p->>'expected')::numeric is distinct from gross then raise exception 'Состав чека изменился. Обновите данные';end if;
 if gross<=0 or spend<0 or spend<>round(spend,2) or spend>=gross or spend>round(gross*coalesce(cfg.cap,50)/100,2) then raise exception 'Проверьте сумму и лимит списания';end if;
 if spend>0 then
 if cid is null or cust.bonuses_balance<spend then raise exception 'Недостаточно бонусов';end if;
 if cust.user_id is not null then
 delete from bg3.approvals where client=cid and amount=spend and expires>clock_timestamp();
 if not found then raise exception 'Клиент должен подтвердить точную сумму в своём кабинете';end if;
 end if;
 end if;
 if coalesce(trim(p->>'code'),'')<>'' then
 select o.id into strict promo from bg3.offers o join bg3.targets t on o.id=t.offer where o.shop=s and o.code=upper(trim(p->>'code')) and t.client=cid and o.ends>=today;
 if exists(select from bg3.receipts where campaign=promo and client=cid and voided is null) then raise exception 'Промокод использован';end if;
 end if;
 due:=gross-spend;
 if cid is not null then
 if due>=coalesce(cfg.min_bill,0) then bonus:=round(due*rate/100,2);end if;
 update public.clients set purchases_count=purchases_count+1,total_spent=total_spent+due,bonuses_balance=bonuses_balance-spend+bonus,last_purchase_date=today where id=cid;
 if cust.user_id is not null then insert into public.notifications(company_id,user_id,title,message) values(s,cust.user_id,'Покупка',due||' ₸ · +'||bonus||' / −'||spend);end if;
 end if;
 insert into public.transactions(company_id,client_id,type,amount,category,date,description,bonus) values(s,cid,'income',due,'Продажи',today,'Чек '||left(k::text,8),bonus) returning id into tid;
 insert into bg3.receipts(id,shop,branch,client,operator,tx,items,paid,used,earned,cost,payment,campaign)
 values(k,s,loc,cid,me,tid,lines,due,spend,bonus,costs,p->>'payment',promo);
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
create function public.bg3(op text,p jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select bg3.run(op,p)$$;
revoke all on function bg3.run(text,jsonb),public.bg3(text,jsonb) from public,anon;
grant execute on function bg3.run(text,jsonb),public.bg3(text,jsonb) to authenticated;

-- A shop enables the new checkout by saving settings or adding its first product.
-- From that point linked cards must go through an authorised receipt even on old clients.
CREATE OR REPLACE FUNCTION bg.redeem_bonuses(p_client_id uuid, p_amount numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$declare c clients;t transactions;b numeric;begin
if p_amount is null or p_amount<=0 or p_amount>=1e14 or round(p_amount,2)<>p_amount then raise exception 'Некорректная сумма';end if;
select * into strict c from clients where id=p_client_id and company_id=auth.uid() for update;
if c.bonuses_balance<p_amount then raise exception 'Недостаточно бонусов';end if;
if c.user_id is not null and exists(select 1 from bg3.preferences where shop=c.company_id) then
 raise exception 'Списание доступно только через кассу 3.0 с подтверждением покупателя';
end if;
b:=p_amount;update clients set bonuses_balance=bonuses_balance-b where id=p_client_id returning * into c;
if c.user_id is not null then insert into notifications(company_id,user_id,title,message) values(c.company_id,c.user_id,'Списание бонусов',b||' ₸ · Баланс '||c.bonuses_balance||' ₸');end if;
return to_jsonb(c);end$function$
;

