-- Zähler für Google-Karten dieser Website. Liegt in der Datenbank des Berlin Apartment Finder,
-- weil beide Websites dasselbe Google-Rechnungskonto und damit dasselbe Gratis-Kontingent nutzen
-- (10.000 Karten im Monat). Apartment Finder: höchstens 9.300. Hier: 20 am Tag, höchstens 620.
create table public.streetfood_map_loads (
  day date primary key,
  loads int not null default 0
);
comment on table public.streetfood_map_loads is 'Google-Karten der Website ostbahnhofstreetfood.de, gezählt nach pazifischer Zeit';
alter table public.streetfood_map_loads enable row level security;
revoke all on public.streetfood_map_loads from anon, authenticated;

create function public.claim_streetfood_map_load() returns boolean
language plpgsql security definer set search_path = '' as $$
declare ok boolean;
begin
  insert into public.streetfood_map_loads as x (day, loads)
    values ((now() at time zone 'America/Los_Angeles')::date, 1)
    on conflict (day) do update set loads = x.loads + 1 where x.loads < 20
    returning true into ok;
  return coalesce(ok, false);
end $$;
revoke execute on function public.claim_streetfood_map_load() from public;
grant execute on function public.claim_streetfood_map_load() to anon, authenticated;
