begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); staff uuid:=gen_random_uuid(); 
ad uuid; t text; card uuid; pid uuid; req jsonb; res jsonb; cart jsonb; sid uuid:=gen_random_uuid();
begin
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
(a,a||'@example.invalid',now(),'{"account_type":"business","company_name":"QA"}'),
(b,b||'@example.invalid',now(),'{"account_type":"business","company_name":"QB"}'),
(c,c||'@example.invalid',now(),'{"full_name":"Айша"}'),
(staff,staff||'@example.invalid',now(),'{"full_name":"Кассир"}');
perform set_config('request.jwt.claim.sub',a::text,true);
t:=public.regenerate_qr_token();
perform public.bg3('product','{"name":"Латте","price":2500,"cost":900,"threshold":2,"stock":5}');
pid:=(public.bg3('workspace')#>>'{products,0,id}')::uuid;
perform public.bg3('settings','{"goal":100000,"min_bill":0,"vip":6,"cap":50,"dormant":30}');
perform public.bg3('team',jsonb_build_object('email',staff||'@example.invalid','permission','cashier'));
perform set_config('request.jwt.claim.sub',c::text,true);
perform public.join_company(t);perform public.join_company(t);
select id into strict card from public.clients where company_id=a and user_id=c and name='Айша';
req:=jsonb_build_object('shop',a,'client',card);
perform public.bg3('book',req||jsonb_build_object('start',now()+interval '1 day','minutes',30,'name','QA'));
begin perform public.bg3('book',req||jsonb_build_object('start',now()+interval '1 day','minutes',30,'name','QA'));raise exception 'collision';exception when others then if sqlerrm<>'Время занято' then raise;end if;end;
perform set_config('request.jwt.claim.sub',a::text,true);
perform public.record_purchase(card,10000);
perform public.bg3('offer','{"name":"QA","ends":"2099-10-10","budget":20,"code":"QA","segment":"all"}');
cart:=req||jsonb_build_object('items',jsonb_build_array(jsonb_build_object('id',pid,'qty',2)),'use',500,'expected',5000,'id',sid,'payment','card','code','QA');
begin perform public.bg3('sale',cart);raise exception 'approval';exception when others then if sqlerrm not like 'Клиент должен%' then raise;end if;end;
begin perform public.redeem_bonuses(card,500);raise exception 'legacy';exception when others then if sqlerrm not like 'Списание доступно%' then raise;end if;end;
perform set_config('request.jwt.claim.sub',c::text,true);
perform public.bg3('approve',req||'{"use":500}'::jsonb);
perform set_config('request.jwt.claim.sub',b::text,true);
begin perform public.bg3('sale',cart-'shop');raise exception 'cross';exception when no_data_found then null;end;
perform set_config('request.jwt.claim.sub',staff::text,true);
begin perform public.bg3('product',req);raise exception 'permission';exception when others then if sqlerrm<>'Нет доступа' then raise;end if;end;
res:=public.bg3('sale',cart);
perform public.bg3('sale',cart);
if res->>'paid' is null or (res->>'paid')::numeric<>4500 or (res->>'earned')::numeric<>225 then raise exception 'sum';end if;
if (select stock from bg3.products where id=pid)<>3 or (select bonuses_balance from public.clients where id=card)<>225 then raise exception 'purchase';end if;
perform set_config('request.jwt.claim.sub',c::text,true);
if jsonb_array_length(public.bg3('inbox')->'receipts')<>1 then raise exception 'inbox';end if;
perform public.bg3('ticket','{"text":"QA"}');
perform set_config('request.jwt.claim.sub',a::text,true);
perform public.bg3('refund',jsonb_build_object('id',sid));
if (select stock from bg3.products where id=pid)<>5 or (select bonuses_balance from public.clients where id=card)<>500 or (select total_spent from public.clients where id=card)<>10000 then raise exception 'refund';end if;
select id into strict ad from public.profiles where role='admin';
perform set_config('request.jwt.claim.sub',ad::text,true);
if not exists(select from jsonb_array_elements(public.bg3('admin')->'tickets') v where v->>'author'=c::text) then raise exception 'ticket';end if;
end$$;
select 'OK' as result;
rollback;

