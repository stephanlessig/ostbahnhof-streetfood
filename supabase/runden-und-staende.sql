-- Büro-Runde und Stand-Zugang. Liegt wie der Karten-Zähler in der Datenbank des Berlin Apartment Finder,
-- nutzt dort aber nur eigene Tabellen (streetfood_…). Direkter Zugriff ist gesperrt, alles läuft über die Funktionen unten.
-- Die Namen und Gerichte einer Runde verschlüsselt der Browser. Der Schlüssel steht nur im Link, nie hier.

-- Zugangscodes, nur als Hash. stand = '_seite' gehört zum Code, den die Website mit ihren verschlüsselten Inhalten ausliefert.
create table public.streetfood_zugaenge (
  hash text primary key,
  stand text not null check (length(stand) between 1 and 60),
  angelegt timestamptz not null default now()
);
create table public.streetfood_staende (
  stand text primary key,
  daten jsonb not null check (octet_length(daten::text) <= 20000),
  geaendert timestamptz not null default now()
);
create table public.streetfood_runden (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{16}$'),
  leiter text not null,
  daten text not null check (length(daten) <= 1000),
  zu boolean not null default false,
  bis timestamptz not null default now() + interval '3 days'
);
create table public.streetfood_teile (
  runde text not null references public.streetfood_runden on delete cascade,
  teil text not null check (teil ~ '^[A-Za-z0-9_-]{16}$'),
  token text not null,
  daten text not null check (length(daten) <= 12000),
  angelegt timestamptz not null default now(),
  primary key (runde, teil)
);
create index streetfood_runden_bis on public.streetfood_runden (bis);

alter table public.streetfood_zugaenge enable row level security;
alter table public.streetfood_staende enable row level security;
alter table public.streetfood_runden enable row level security;
alter table public.streetfood_teile enable row level security;
revoke all on public.streetfood_zugaenge, public.streetfood_staende, public.streetfood_runden, public.streetfood_teile from anon, authenticated;

-- Die Codes sind zufällig und lang, ein einfacher Hash genügt deshalb.
create function public.streetfood_hash(t text) returns text
language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(t, 'UTF8')), 'hex') $$;

-- Stand zum Code. null bei falschem Code.
create function public.streetfood_wer(p_code text) returns text
language sql stable set search_path = '' as $$
  select stand from public.streetfood_zugaenge where hash = public.streetfood_hash(p_code)
$$;

-- Änderungen am Demo-Stand gelten nur 24 Stunden.
create function public.streetfood_gilt(p_stand text, p_geaendert timestamptz) returns boolean
language sql stable set search_path = '' as $$ select p_stand <> 'demo-stand' or p_geaendert > now() - interval '24 hours' $$;

-- Was die Stände selbst eingetragen haben: { stand: { daten, geaendert } }
create function public.streetfood_live(p_seite text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(stand, jsonb_build_object('daten', daten, 'geaendert', geaendert)), '{}'::jsonb)
  from public.streetfood_staende
  where public.streetfood_wer(p_seite) = '_seite' and public.streetfood_gilt(stand, geaendert)
$$;

create function public.streetfood_stand_laden(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('stand', w.stand, 'daten', s.daten, 'geaendert', s.geaendert)
  from (select public.streetfood_wer(p_code) as stand) w
  left join public.streetfood_staende s on s.stand = w.stand and public.streetfood_gilt(s.stand, s.geaendert)
  where w.stand is not null and w.stand <> '_seite'
$$;

create function public.streetfood_stand_speichern(p_code text, p_daten jsonb) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_wer(p_code); z timestamptz;
begin
  if s is null or s = '_seite' or jsonb_typeof(p_daten) is distinct from 'object' then return null; end if;
  insert into public.streetfood_staende as x (stand, daten) values (s, p_daten)
    on conflict (stand) do update set daten = excluded.daten, geaendert = now()
    returning x.geaendert into z;
  return z;
end $$;

create function public.streetfood_runde_neu(p_seite text, p_id text, p_leiter text, p_daten text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if public.streetfood_wer(p_seite) is distinct from '_seite' or length(p_leiter) < 16 then return false; end if;
  delete from public.streetfood_runden where bis < now();
  if (select count(*) from public.streetfood_runden) >= 500 then return false; end if;
  insert into public.streetfood_runden (id, leiter, daten) values (p_id, public.streetfood_hash(p_leiter), p_daten);
  return true;
end $$;

-- null, wenn es die Runde nicht (mehr) gibt.
create function public.streetfood_runde(p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('daten', r.daten, 'zu', r.zu, 'bis', r.bis, 'teile', coalesce(
    (select jsonb_agg(jsonb_build_object('teil', t.teil, 'daten', t.daten) order by t.angelegt, t.teil)
     from public.streetfood_teile t where t.runde = r.id), '[]'::jsonb))
  from public.streetfood_runden r where r.id = p_id and r.bis > now()
$$;

-- Eigenen Beitrag eintragen, ändern oder mit p_daten = null zurückziehen. Antwort: ok, zu, voll oder weg.
create function public.streetfood_runde_teil(p_id text, p_teil text, p_token text, p_daten text) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.streetfood_runden; n int;
begin
  -- Die Sperre hält gleichzeitige Einträge auseinander, sonst wäre die Obergrenze umgehbar.
  select * into r from public.streetfood_runden where id = p_id and bis > now() for update;
  if not found then return 'weg'; end if;
  if r.zu then return 'zu'; end if;
  if length(p_token) < 16 then return 'weg'; end if;
  if p_daten is null then
    delete from public.streetfood_teile where runde = p_id and teil = p_teil and token = public.streetfood_hash(p_token);
    return 'ok';
  end if;
  update public.streetfood_teile set daten = p_daten where runde = p_id and teil = p_teil and token = public.streetfood_hash(p_token);
  if found then return 'ok'; end if;
  if exists (select 1 from public.streetfood_teile where runde = p_id and teil = p_teil) then return 'weg'; end if;
  select count(*) into n from public.streetfood_teile where runde = p_id;
  if n >= 60 then return 'voll'; end if;
  insert into public.streetfood_teile (runde, teil, token, daten) values (p_id, p_teil, public.streetfood_hash(p_token), p_daten);
  return 'ok';
end $$;

-- Nur wer die Runde gestartet hat: schließen, wieder öffnen, löschen oder einen Beitrag entfernen.
create function public.streetfood_runde_leiten(p_id text, p_leiter text, p_tat text, p_teil text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.streetfood_runden where id = p_id and bis > now() and leiter = public.streetfood_hash(p_leiter) for update;
  if not found then return false; end if;
  if p_tat = 'loeschen' then delete from public.streetfood_runden where id = p_id;
  elsif p_tat = 'entfernen' then delete from public.streetfood_teile where runde = p_id and teil = p_teil;
  elsif p_tat in ('zu', 'auf') then update public.streetfood_runden set zu = (p_tat = 'zu') where id = p_id;
  else return false; end if;
  return true;
end $$;

revoke execute on function public.streetfood_hash(text), public.streetfood_wer(text), public.streetfood_gilt(text, timestamptz),
  public.streetfood_live(text), public.streetfood_stand_laden(text), public.streetfood_stand_speichern(text, jsonb),
  public.streetfood_runde_neu(text, text, text, text), public.streetfood_runde(text),
  public.streetfood_runde_teil(text, text, text, text), public.streetfood_runde_leiten(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.streetfood_live(text), public.streetfood_stand_laden(text), public.streetfood_stand_speichern(text, jsonb),
  public.streetfood_runde_neu(text, text, text, text), public.streetfood_runde(text),
  public.streetfood_runde_teil(text, text, text, text), public.streetfood_runde_leiten(text, text, text, text)
  to anon;

-- Abgelaufene Runden stündlich löschen, auch wenn niemand eine neue startet.
select cron.schedule('streetfood-aufraeumen', '23 * * * *', 'delete from public.streetfood_runden where bis < now()');
