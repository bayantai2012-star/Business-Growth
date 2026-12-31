-- Quick sales must also initialize the reward policy for businesses with no catalog.
-- Keep the existing policy if the business already configured it.
create function bg3.checkout31(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare result jsonb;
begin
 if op is null or op not in ('sale','request') then raise exception 'Неизвестная операция'; end if;
 result:=bg3.run31(op,p);
 insert into bg3.preferences(shop) values(coalesce((p->>'shop')::uuid,auth.uid())) on conflict(shop) do nothing;
 return result;
end $$;
revoke all on function bg3.checkout31(text,jsonb) from public,anon;
grant execute on function bg3.checkout31(text,jsonb) to authenticated;
create or replace function public.bg31(op text,p jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$
 select case when op in ('sale','request') then bg3.checkout31(op,p) else bg3.run31(op,p) end
$$;
