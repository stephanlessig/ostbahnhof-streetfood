-- Ergänzt bestellstatus.sql: Käufer bekommen eine Bestellnummer, eine Statusseite und auf Wunsch Mitteilungen per Telegram oder Browser.
-- Eine Bestellung kann mehrere Stände umfassen und hat überall dieselbe Nummer. Jede Position trägt "kaeufer": <id>.

create sequence public.streetfood_nummern minvalue 10 maxvalue 999 cycle;
create table public.streetfood_kaeufer (
  id bigint generated always as identity primary key,
  -- Steht im Link der Statusseite. Wer ihn kennt, sieht die Bestellung.
  code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  nummer int not null default nextval('public.streetfood_nummern'),
  name text check (length(name) <= 40),
  test boolean not null default false,
  angelegt timestamptz not null default now()
);
create table public.streetfood_kaeufer_wege (
  kaeufer bigint not null references public.streetfood_kaeufer on delete cascade,
  kanal text not null check (kanal in ('telegram', 'push')),
  ziel text not null check (length(ziel) <= 1000),
  schluessel jsonb,
  sprache text not null default 'de' check (sprache in ('de', 'en')),
  primary key (kaeufer, kanal, ziel)
);
alter table public.streetfood_kaeufer enable row level security;
alter table public.streetfood_kaeufer_wege enable row level security;
revoke all on public.streetfood_kaeufer, public.streetfood_kaeufer_wege from anon, authenticated;
revoke all on sequence public.streetfood_nummern from anon, authenticated;

-- Schlüsselpaar für Browser-Mitteilungen, von der Function beim Einrichten erzeugt. Den Browser erreicht nur der öffentliche Teil.
alter table public.streetfood_bot add column push_oeffentlich text, add column push_geheim jsonb;
alter table public.streetfood_auftraege add column stand_name text;
alter table public.streetfood_ausgang drop constraint streetfood_ausgang_art_check, drop constraint streetfood_ausgang_kanal_check,
  add constraint streetfood_ausgang_art_check check (art in ('neu', 'erinnerung', 'vorab', 'uebersicht', 'warnung', 'problem', 'aktualisieren', 'mailcode', 'kaeufer')),
  add constraint streetfood_ausgang_kanal_check check (kanal in ('telegram', 'mail', 'push'));

-- Widerruf leert auch hier die Warteschlange.
create function public.streetfood_weg_weg() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.streetfood_ausgang where art = 'kaeufer' and kanal = old.kanal and ziel = old.ziel and (inhalt::jsonb->>'kaeufer')::bigint = old.kaeufer;
  return null;
end $$;
create trigger streetfood_weg_weg after delete on public.streetfood_kaeufer_wege for each row execute function public.streetfood_weg_weg();

create or replace function public.streetfood_auftraege_neu(p_stand text, p_liste jsonb, p_test boolean default false) returns int
language plpgsql set search_path = '' as $$
declare x jsonb; n text; um timestamptz; ids text[] := '{}';
begin
  for x in select e from jsonb_array_elements(p_liste) e order by e->>'abholung' loop
    um := ((now() at time zone 'Europe/Berlin')::date + (x->>'abholung')::time) at time zone 'Europe/Berlin';
    if um < now() - interval '1 hour' then um := um + interval '1 day'; end if;
    insert into public.streetfood_auftraege (stand, stand_name, abholung, abholung_um, positionen, test)
      values (p_stand, x->>'stand_name', x->>'abholung', um, x->'positionen', p_test) returning id into n;
    ids := ids || n;
  end loop;
  if cardinality(ids) > 1 then
    insert into public.streetfood_ausgang (art, kanal, ziel, inhalt)
      select 'uebersicht', 'telegram', c.chat::text, p_stand from public.streetfood_chats c
      where c.stand = p_stand and coalesce((select telegram_an from public.streetfood_kanaele where stand = p_stand), true);
  end if;
  foreach n in array ids loop perform public.streetfood_einreihen(n, 'neu'); end loop;
  perform public.streetfood_anstossen();
  return cardinality(ids);
end $$;

-- Einstieg für ein späteres Bestellsystem, auch über mehrere Stände:
-- p_bestellungen = [{ "name": "Lena", "teile": [{ "stand": "…", "stand_name": "…", "abholung": "12:15", "gerichte": [{ "name": "Pommes", "anzahl": 2, "cent": 350 }] }] }]
-- Antwort in derselben Reihenfolge: [{ "nummer": 41, "code": "…" }], der Link ist /#/bestellung/<code>.
create function public.streetfood_bestellen(p_bestellungen jsonb, p_test boolean default false) returns jsonb
language plpgsql set search_path = '' as $$
declare b jsonb; t jsonb; k public.streetfood_kaeufer; antwort jsonb := '[]'; alle jsonb := '[]'; r record;
begin
  for b in select e from jsonb_array_elements(p_bestellungen) with ordinality x(e, i) order by i loop
    insert into public.streetfood_kaeufer (name, test) values (nullif(b->>'name', ''), p_test) returning * into k;
    antwort := antwort || jsonb_build_object('nummer', k.nummer, 'code', k.code);
    for t in select e from jsonb_array_elements(b->'teile') e loop
      alle := alle || jsonb_build_object('stand', t->'stand', 'stand_name', t->'stand_name', 'abholung', t->'abholung',
        'position', jsonb_strip_nulls(jsonb_build_object('nummer', k.nummer, 'name', k.name, 'kaeufer', k.id, 'gerichte', t->'gerichte')));
    end loop;
  end loop;
  for r in select stand, jsonb_agg(jsonb_build_object('abholung', abholung, 'stand_name', stand_name, 'positionen', positionen)) as liste from (
      select e->>'stand' as stand, e->>'abholung' as abholung, min(e->>'stand_name') as stand_name, jsonb_agg(e->'position' order by i) as positionen
      from jsonb_array_elements(alle) with ordinality x(e, i) group by 1, 2) g group by stand
  loop perform public.streetfood_auftraege_neu(r.stand, r.liste, p_test); end loop;
  return antwort;
end $$;

-- p_was: angenommen, fertig oder problem. Ohne p_kaeufer alle, deren Essen noch nicht abgeholt ist.
create function public.streetfood_kaeufer_melden(p_auftrag text, p_was text, p_kaeufer bigint[] default null) returns void
language sql set search_path = '' as $$
  insert into public.streetfood_ausgang (art, kanal, ziel, inhalt)
  select 'kaeufer', w.kanal, w.ziel, jsonb_build_object('kaeufer', k.id, 'was', p_was, 'nummer', k.nummer, 'code', k.code, 'test', k.test,
    'stand', coalesce(a.stand_name, a.stand), 'abholung', a.abholung, 'sprache', w.sprache, 'schluessel', w.schluessel)::text
  from public.streetfood_auftraege a cross join jsonb_array_elements(a.positionen) p
  join public.streetfood_kaeufer k on k.id = (p->>'kaeufer')::bigint
  join public.streetfood_kaeufer_wege w on w.kaeufer = k.id
  where a.id = p_auftrag and case when p_kaeufer is null then coalesce(p->>'status', 'fertig') = 'fertig' else k.id = any (p_kaeufer) end
$$;

create or replace function public.streetfood_antwort(p_auftrag text, p_stand text, p_status text) returns boolean
language plpgsql set search_path = '' as $$
begin
  if p_status is null or p_status not in ('angenommen', 'problem') then return false; end if;
  update public.streetfood_auftraege set status = p_status, beantwortet = now()
    where id = p_auftrag and stand = p_stand and status <> p_status;
  if not found then return exists (select 1 from public.streetfood_auftraege where id = p_auftrag and stand = p_stand); end if;
  insert into public.streetfood_ausgang (auftrag, art, kanal, ziel, inhalt)
    select auftrag, 'aktualisieren', 'telegram', chat::text, nachricht::text from public.streetfood_nachrichten where auftrag = p_auftrag;
  if p_status = 'problem' then perform public.streetfood_einreihen(p_auftrag, 'problem'); end if;
  perform public.streetfood_kaeufer_melden(p_auftrag, p_status);
  return true;
end $$;

create or replace function public.streetfood_status(p_auftrag text, p_stand text, p_nummer int, p_tat text) returns boolean
language plpgsql set search_path = '' as $$
declare a public.streetfood_auftraege; neu jsonb;
begin
  select * into a from public.streetfood_auftraege where id = p_auftrag and stand = p_stand for update;
  if not found or p_tat is null or p_tat not in ('fertig', 'abgeholt', 'nicht_da', 'zurueck') then return false; end if;
  if p_tat = 'zurueck' then
    if a.zuletzt is null then return true; end if;
    update public.streetfood_auftraege set positionen = a.zuletzt, zuletzt = null where id = a.id;
  else
    if a.status <> 'angenommen' or (p_nummer is null and p_tat <> 'fertig') then return true; end if;
    select jsonb_agg(case when (p_nummer is null or (p->>'nummer')::int = p_nummer)
        and (p->>'status' is null or (p->>'status' = 'fertig' and p_tat <> 'fertig'))
      then p || jsonb_build_object('status', p_tat) else p end order by i)
      into neu from jsonb_array_elements(a.positionen) with ordinality t(p, i);
    if neu = a.positionen then return true; end if;
    update public.streetfood_auftraege set positionen = neu, zuletzt = a.positionen where id = a.id;
    if p_tat = 'fertig' then
      perform public.streetfood_kaeufer_melden(a.id, 'fertig', (select array_agg((p->>'kaeufer')::bigint) from jsonb_array_elements(a.positionen) p
        where p->>'status' is null and (p_nummer is null or (p->>'nummer')::int = p_nummer)));
    end if;
  end if;
  insert into public.streetfood_ausgang (auftrag, art, kanal, ziel, inhalt)
    select auftrag, 'aktualisieren', 'telegram', chat::text, nachricht::text from public.streetfood_nachrichten where auftrag = a.id;
  return true;
end $$;

-- ---------- Statusseite (Browser) ----------

-- p_ziel: Zustelladresse dieses Browsers, damit die Seite weiß, ob Mitteilungen hier an sind.
create function public.streetfood_bestellung(p_code text, p_ziel text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nummer', k.nummer, 'name', k.name, 'test', k.test, 'bot', b.name, 'push', b.push_oeffentlich,
    'telegram', exists (select 1 from public.streetfood_kaeufer_wege w where w.kaeufer = k.id and w.kanal = 'telegram'),
    'pushAn', exists (select 1 from public.streetfood_kaeufer_wege w where w.kaeufer = k.id and w.kanal = 'push' and w.ziel = p_ziel),
    'teile', coalesce((select jsonb_agg(jsonb_build_object('stand', a.stand, 'stand_name', a.stand_name, 'abholung', a.abholung, 'status', a.status,
        'stufe', p->>'status', 'gerichte', p->'gerichte') order by a.abholung_um, a.stand)
      from public.streetfood_auftraege a cross join jsonb_array_elements(a.positionen) p where (p->>'kaeufer')::bigint = k.id), '[]'::jsonb))
  from public.streetfood_kaeufer k cross join public.streetfood_bot b where k.code = p_code
$$;

create function public.streetfood_kaeufer_telegram(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare s text := (select '_kaeufer:' || id from public.streetfood_kaeufer where code = p_code); c text := replace(gen_random_uuid()::text, '-', '');
begin
  if s is null or (select count(*) from public.streetfood_startcodes where stand = s and bis > now()) >= 5 then return null; end if;
  insert into public.streetfood_startcodes values (public.streetfood_hash(c), s, now() + interval '15 minutes');
  return c;
end $$;

-- Nur Adressen der bekannten Zustelldienste, sonst ließe sich die Function auf beliebige Server ansetzen.
create function public.streetfood_kaeufer_push(p_code text, p_ziel text, p_schluessel jsonb, p_sprache text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare k bigint := (select id from public.streetfood_kaeufer where code = p_code);
begin
  if k is null or p_ziel is null or p_ziel !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[^\s]+$'
    or coalesce(p_schluessel->>'p256dh', '') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_schluessel->>'auth', '') !~ '^[A-Za-z0-9_-]{22}$' then return false; end if;
  if (select count(*) from public.streetfood_kaeufer_wege where kaeufer = k) >= 5 then return false; end if;
  insert into public.streetfood_kaeufer_wege values (k, 'push', p_ziel, jsonb_build_object('p256dh', p_schluessel->'p256dh', 'auth', p_schluessel->'auth'), case when p_sprache = 'en' then 'en' else 'de' end)
    on conflict (kaeufer, kanal, ziel) do update set schluessel = excluded.schluessel, sprache = excluded.sprache;
  return true;
end $$;

-- Telegram für diese Bestellung abschalten, Browser-Mitteilungen für alle Bestellungen auf diesem Gerät. Die Zustelladresse kennt nur das Gerät selbst.
create function public.streetfood_kaeufer_aus(p_code text, p_kanal text, p_ziel text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_kanal = 'push' then delete from public.streetfood_kaeufer_wege where kanal = 'push' and ziel = p_ziel;
  else delete from public.streetfood_kaeufer_wege w using public.streetfood_kaeufer k where k.code = p_code and w.kaeufer = k.id and w.kanal = p_kanal; end if;
  return true;
end $$;

-- Läuft auf diesem Gerät noch eine Anmeldung? Sonst räumt die Seite sie weg.
create function public.streetfood_kaeufer_push_an(p_ziel text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.streetfood_kaeufer_wege where kanal = 'push' and ziel = p_ziel)
$$;

-- Bei Testbestellungen zeigt der Stand-Zugang auch die Links der (erfundenen) Käufer, bei echten nie.
create or replace function public.streetfood_kanaele_laden(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('bot', b.name, 'mailMoeglich', b.mail and s.stand <> 'demo-stand',
    'telegramAn', coalesce(k.telegram_an, true), 'chats', (select count(*) from public.streetfood_chats c where c.stand = s.stand),
    'mail', k.mail, 'mailAn', coalesce(k.mail_an, false), 'mailOk', coalesce(k.mail_ok, false),
    'auftraege', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'abholung', a.abholung, 'positionen', a.positionen, 'test', a.test,
        'status', a.status, 'zurueck', a.zuletzt is not null, 'links', case when a.test then (select jsonb_object_agg(x.id, x.code)
          from jsonb_array_elements(a.positionen) p join public.streetfood_kaeufer x on x.id = (p->>'kaeufer')::bigint and x.test) end) order by a.angelegt desc, a.abholung_um)
      from (select * from public.streetfood_auftraege where stand = s.stand order by angelegt desc, abholung_um limit 20) a), '[]'::jsonb))
  from (select public.streetfood_stand_von(p_code) as stand) s cross join public.streetfood_bot b
  left join public.streetfood_kanaele k on k.stand = s.stand
  where s.stand is not null
$$;

create or replace function public.streetfood_stand_test(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_stand_von(p_code); t timestamp := now() at time zone 'Europe/Berlin'; a text; b text;
begin
  if s is null then return 'nein'; end if;
  insert into public.streetfood_kanaele (stand) values (s) on conflict do nothing;
  if not exists (select 1 from public.streetfood_kanaele k where k.stand = s
    and ((k.mail_an and k.mail_ok) or (k.telegram_an and exists (select 1 from public.streetfood_chats c where c.stand = s)))) then return 'kein-weg'; end if;
  update public.streetfood_kanaele set test = now() where stand = s and (test is null or test < now() - interval '30 seconds');
  if not found then return 'warten'; end if;
  a := to_char(t + interval '15 minutes', 'HH24:MI'); b := to_char(t + interval '30 minutes', 'HH24:MI');
  perform public.streetfood_bestellen(jsonb_build_array(
    jsonb_build_object('name', 'Lena', 'teile', jsonb_build_array(jsonb_build_object('stand', s, 'abholung', a,
      'gerichte', '[{"name":"Testgericht A","anzahl":2,"cent":850},{"name":"Testgericht B","anzahl":1,"cent":350}]'::jsonb))),
    jsonb_build_object('name', 'Murat', 'teile', jsonb_build_array(jsonb_build_object('stand', s, 'abholung', a,
      'gerichte', '[{"name":"Testgericht A","anzahl":1,"cent":850}]'::jsonb))),
    jsonb_build_object('name', 'Jo', 'teile', jsonb_build_array(jsonb_build_object('stand', s, 'abholung', b,
      'gerichte', '[{"name":"Testgericht B","anzahl":3,"cent":350}]'::jsonb)))), true);
  return 'ok';
end $$;

-- ---------- Function streetfood-bot ----------

-- Legt das Schlüsselpaar nur beim ersten Mal ab, sonst würden bestehende Anmeldungen ungültig.
create function public.streetfood_bot_push(p_oeffentlich text default null, p_geheim jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_oeffentlich is not null then
    update public.streetfood_bot set push_oeffentlich = p_oeffentlich, push_geheim = p_geheim where push_oeffentlich is null;
  end if;
  return (select case when push_oeffentlich is not null then jsonb_build_object('oeffentlich', push_oeffentlich, 'geheim', push_geheim) end from public.streetfood_bot);
end $$;

create or replace function public.streetfood_bot_verbinden(p_start text, p_chat bigint, p_sprache text) returns text
language plpgsql security definer set search_path = '' as $$
declare s text;
begin
  delete from public.streetfood_startcodes where hash = public.streetfood_hash(p_start) and bis > now() returning stand into s;
  if s is null then return null; end if;
  if s like '\_kaeufer:%' then
    insert into public.streetfood_kaeufer_wege (kaeufer, kanal, ziel, sprache) select id, 'telegram', p_chat::text, p_sprache
      from public.streetfood_kaeufer where id = split_part(s, ':', 2)::bigint on conflict (kaeufer, kanal, ziel) do update set sprache = excluded.sprache;
    return case when found then '_kaeufer' end;
  end if;
  if (select count(*) from public.streetfood_chats where stand = s) >= 10 then return 'voll'; end if;
  insert into public.streetfood_chats (chat, stand, sprache) values (p_chat, s, p_sprache)
    on conflict (chat, stand) do update set sprache = excluded.sprache, angelegt = now();
  return s;
end $$;

create or replace function public.streetfood_bot_trennen(p_chat bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.streetfood_kaeufer_wege where kanal = 'telegram' and ziel = p_chat::text;
  delete from public.streetfood_chats where chat = p_chat;
  return true;
end $$;

create or replace function public.streetfood_bot_fertig(p_id bigint, p_ergebnis text, p_nachricht bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.streetfood_ausgang;
begin
  delete from public.streetfood_ausgang where id = p_id returning * into g;
  if not found or g.kanal = 'mail' then return; end if;
  if p_ergebnis = 'weg' then
    delete from public.streetfood_kaeufer_wege where kanal = g.kanal and ziel = g.ziel;
    if g.kanal = 'telegram' then delete from public.streetfood_chats where chat = g.ziel::bigint; end if;
  end if;
  if p_ergebnis = 'ok' and p_nachricht is not null and g.art in ('neu', 'erinnerung', 'vorab') then
    -- Nur solange der Chat verbunden ist, er könnte während des Versands getrennt worden sein.
    insert into public.streetfood_nachrichten select g.auftrag, c.chat, p_nachricht
      from public.streetfood_chats c join public.streetfood_auftraege a on a.id = g.auftrag and a.stand = c.stand
      where c.chat = g.ziel::bigint on conflict do nothing;
  end if;
end $$;

create or replace function public.streetfood_vorab() returns void
language plpgsql set search_path = '' as $$
declare i text; n int := 0;
begin
  for i in update public.streetfood_auftraege set vorab = now()
    where vorab is null and status <> 'problem' and abholung_um between now() and now() + interval '10 minutes'
      and angelegt < abholung_um - interval '12 minutes'
      and exists (select 1 from jsonb_array_elements(positionen) p where p->>'status' is null) returning id
  loop perform public.streetfood_einreihen(i, 'vorab'); n := n + 1; end loop;
  if n > 0 then perform public.streetfood_anstossen(); end if;
  delete from public.streetfood_kaeufer where angelegt < now() - interval '2 days';
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'streetfood_weg_weg', 'streetfood_bestellen', 'streetfood_kaeufer_melden', 'streetfood_bestellung', 'streetfood_kaeufer_telegram',
    'streetfood_kaeufer_push', 'streetfood_kaeufer_aus', 'streetfood_kaeufer_push_an', 'streetfood_bot_push')
  loop execute format('revoke execute on function %s from public, anon, authenticated, service_role', f); end loop;
end $$;
grant execute on function public.streetfood_bestellung(text, text), public.streetfood_kaeufer_telegram(text),
  public.streetfood_kaeufer_push(text, text, jsonb, text), public.streetfood_kaeufer_aus(text, text, text), public.streetfood_kaeufer_push_an(text) to anon;
grant execute on function public.streetfood_bot_push(text, jsonb) to service_role;
