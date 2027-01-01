-- Ergänzt bestaetigung.sql: Befehle im Bot-Menü. Pause, freie Tage und Speisekarte je Stand, „ausverkauft“ und „ich komme später“.
create table public.streetfood_betrieb (
  stand text primary key,
  pause_bis timestamptz,
  zu_tage date[] not null default '{}',
  -- [{ "id": "…", "name": "Pommes" }], kommt beim Öffnen des Stand-Zugangs von der Website.
  menue jsonb not null default '[]' check (octet_length(menue::text) <= 30000),
  geaendert timestamptz not null default now()
);
alter table public.streetfood_betrieb enable row level security;
revoke all on public.streetfood_betrieb from anon, authenticated;
alter table public.streetfood_ausgang drop constraint streetfood_ausgang_art_check,
  add constraint streetfood_ausgang_art_check check (art in ('neu', 'erinnerung', 'vorab', 'uebersicht', 'warnung', 'problem', 'aktualisieren', 'mailcode', 'kaeufer', 'kaeufermail', 'spaeter'));

create function public.streetfood_berlin_tag() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Europe/Berlin')::date $$;

-- Eigene Angaben eines Standes samt Pause und freien Tagen ab heute. Keine Zeile, wenn nichts eingetragen ist.
create function public.streetfood_daten(p_stand text) returns table (daten jsonb, geaendert timestamptz)
language sql stable set search_path = '' as $$
  select coalesce(s.daten, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
      'pauseBis', case when b.pause_bis > now() then b.pause_bis end,
      'zuTage', (select jsonb_agg(t order by t) from unnest(b.zu_tage) t where t >= public.streetfood_berlin_tag()))),
    greatest(s.geaendert, b.geaendert)
  from (select 1) eins
  left join public.streetfood_staende s on s.stand = p_stand and public.streetfood_gilt(s.stand, s.geaendert)
  left join public.streetfood_betrieb b on b.stand = p_stand and public.streetfood_gilt(b.stand, b.geaendert) and (b.pause_bis > now() or cardinality(b.zu_tage) > 0)
  where s.stand is not null or b.stand is not null
$$;

create or replace function public.streetfood_live(p_seite text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(a.stand, jsonb_build_object('daten', d.daten, 'geaendert', d.geaendert)), '{}'::jsonb)
  from (select stand from public.streetfood_staende union select stand from public.streetfood_betrieb) a cross join lateral public.streetfood_daten(a.stand) d
  where public.streetfood_wer(p_seite) = '_seite'
$$;

create or replace function public.streetfood_stand_laden(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('stand', w.stand, 'daten', d.daten, 'geaendert', d.geaendert)
  from (select public.streetfood_wer(p_code) as stand) w
  left join lateral public.streetfood_daten(w.stand) d on true
  where w.stand is not null and w.stand <> '_seite'
$$;

-- „Heute geschlossen“ auf der Website gilt auch für einen im Bot eingetragenen freien Tag. Leere Angaben setzen den Demo-Stand ganz zurück.
create or replace function public.streetfood_stand_speichern(p_code text, p_daten jsonb) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_wer(p_code); z timestamptz;
begin
  if s is null or s = '_seite' or jsonb_typeof(p_daten) is distinct from 'object' then return null; end if;
  insert into public.streetfood_staende as x (stand, daten) values (s, p_daten - 'pauseBis' - 'zuTage')
    on conflict (stand) do update set daten = excluded.daten, geaendert = now()
    returning x.geaendert into z;
  if p_daten = '{}'::jsonb then update public.streetfood_betrieb set pause_bis = null, zu_tage = '{}' where stand = s;
  elsif p_daten->'heute'->>'zu' = 'false' then
    update public.streetfood_betrieb set zu_tage = array_remove(zu_tage, public.streetfood_berlin_tag()) where stand = s;
  end if;
  return z;
end $$;

create function public.streetfood_stand_menue(p_code text, p_menue jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_stand_von(p_code); m jsonb;
begin
  if s is null or jsonb_typeof(p_menue) is distinct from 'array' or octet_length(p_menue::text) > 30000 then return false; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', left(e->>'id', 200), 'name', left(e->>'name', 80)) order by i), '[]'::jsonb) into m
    from jsonb_array_elements(p_menue) with ordinality x(e, i) where e->>'id' like s || '/%' and e->>'name' <> '' and i <= 90;
  insert into public.streetfood_betrieb (stand, menue) values (s, m)
    on conflict (stand) do update set menue = excluded.menue where public.streetfood_betrieb.menue <> excluded.menue;
  return true;
end $$;

-- ok, pause oder zu
create function public.streetfood_annahme(p_stand text) returns text
language sql stable set search_path = '' as $$
  select coalesce((select case when d.daten->'zuTage' ? public.streetfood_berlin_tag()::text
      or (d.daten->'heute'->>'tag' = public.streetfood_berlin_tag()::text and d.daten->'heute'->>'zu' = 'true') then 'zu'
    when d.daten ? 'pauseBis' then 'pause' else 'ok' end from public.streetfood_daten(p_stand) d), 'ok')
$$;

-- Wie bisher, lehnt aber ab, was der Stand gerade nicht annimmt. Ein Gericht mit "id" wird gegen „ausverkauft“ geprüft.
-- Die Fehlermeldung ist pause:<stand>, zu:<stand> oder ausverkauft:<id>, es wird dann nichts bestellt.
create or replace function public.streetfood_bestellen(p_bestellungen jsonb, p_test boolean default false) returns jsonb
language plpgsql set search_path = '' as $$
declare b jsonb; t jsonb; k public.streetfood_kaeufer; antwort jsonb := '[]'; alle jsonb := '[]'; r record; nein text;
begin
  for t in select e from jsonb_array_elements(p_bestellungen) x, jsonb_array_elements(x->'teile') e loop
    nein := public.streetfood_annahme(t->>'stand');
    if nein <> 'ok' then raise exception '%:%', nein, t->>'stand'; end if;
    select g->>'id' into nein from jsonb_array_elements(t->'gerichte') g, public.streetfood_daten(t->>'stand') d
      where d.daten->'heute'->>'tag' = public.streetfood_berlin_tag()::text and d.daten->'heute'->'aus' ? (g->>'id') limit 1;
    if found then raise exception 'ausverkauft:%', nein; end if;
  end loop;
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

create or replace function public.streetfood_stand_test(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_stand_von(p_code); t timestamp := now() at time zone 'Europe/Berlin'; a text; b text;
begin
  if s is null then return 'nein'; end if;
  insert into public.streetfood_kanaele (stand) values (s) on conflict do nothing;
  if not exists (select 1 from public.streetfood_kanaele k where k.stand = s
    and ((k.mail_an and k.mail_ok) or (k.telegram_an and exists (select 1 from public.streetfood_chats c where c.stand = s)))) then return 'kein-weg'; end if;
  if public.streetfood_annahme(s) <> 'ok' then return public.streetfood_annahme(s); end if;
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

-- Wozu gehört der Chat? Bestimmt Menü und Sprache.
create function public.streetfood_bot_rolle(p_chat bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'staende', coalesce((select jsonb_agg(stand order by stand) from public.streetfood_chats where chat = p_chat and stand <> '_leitung'), '[]'::jsonb),
    'leitung', exists (select 1 from public.streetfood_chats where chat = p_chat and stand = '_leitung'),
    'kaeufer', exists (select 1 from public.streetfood_kaeufer_wege where kanal = 'telegram' and ziel = p_chat::text),
    'sprache', coalesce((select min(sprache) from public.streetfood_chats where chat = p_chat),
      (select min(sprache) from public.streetfood_kaeufer_wege where kanal = 'telegram' and ziel = p_chat::text)))
$$;

create function public.streetfood_bot_sprache(p_chat bigint, p_sprache text) returns void
language sql security definer set search_path = '' as $$
  update public.streetfood_kaeufer_wege set sprache = p_sprache where kanal = 'telegram' and ziel = p_chat::text and p_sprache in ('de', 'en');
  update public.streetfood_chats set sprache = p_sprache where chat = p_chat and p_sprache in ('de', 'en');
$$;

-- Angaben zum Stand lesen und mit p_tat ändern: pause (Minuten, 0 beendet), aus/da (Kurzzeichen des Gerichts), zu/auf (Datum).
-- null, wenn der Chat nicht zum Stand gehört. Gesetzt wird immer ein Zielzustand, ein doppelter Tipp schadet also nicht.
create function public.streetfood_bot_stand(p_chat bigint, p_stand text, p_tat text default null, p_wert text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare heute date := public.streetfood_berlin_tag(); d jsonb; h jsonb; g text; tag date;
begin
  if p_stand = '_leitung' or not exists (select 1 from public.streetfood_chats where chat = p_chat and stand = p_stand) then return null; end if;
  if p_tat is not null then
    insert into public.streetfood_betrieb (stand) values (p_stand) on conflict do nothing;
    -- Abgelaufene Angaben am Demo-Stand nicht wiederbeleben.
    update public.streetfood_betrieb set pause_bis = null, zu_tage = '{}' where stand = p_stand and not public.streetfood_gilt(stand, geaendert);
  end if;
  if p_tat = 'pause' and p_wert in ('0', '15', '30', '60') then
    update public.streetfood_betrieb set pause_bis = case when p_wert <> '0' then now() + make_interval(mins => p_wert::int) end, geaendert = now() where stand = p_stand;
  elsif p_tat in ('zu', 'auf') and p_wert ~ '^\d{4}-\d\d-\d\d$' then
    tag := p_wert::date;
    if tag between heute and heute + 30 then
      update public.streetfood_betrieb set geaendert = now(),
        zu_tage = (select coalesce(array_agg(t order by t), '{}') from unnest(array_remove(zu_tage, tag) || case when p_tat = 'zu' then array[tag] else '{}' end) t where t >= heute)
        where stand = p_stand;
    end if;
  end if;
  if p_tat in ('aus', 'da') or (p_tat = 'auf' and tag = heute) then
    select e->>'id' into g from public.streetfood_betrieb b, jsonb_array_elements(b.menue) e where b.stand = p_stand and left(md5(e->>'id'), 10) = p_wert;
    if g is not null or p_tat = 'auf' then
      insert into public.streetfood_staende (stand, daten) values (p_stand, '{}') on conflict do nothing;
      select case when public.streetfood_gilt(stand, geaendert) then daten else '{}'::jsonb end into d from public.streetfood_staende where stand = p_stand for update;
      h := case when d->'heute'->>'tag' = heute::text then d->'heute' else jsonb_build_object('tag', heute, 'zu', false, 'hinweis', '', 'tagesgericht', null, 'aus', '[]'::jsonb) end;
      if p_tat = 'auf' then h := h || '{"zu": false}';
      else h := jsonb_set(h, '{aus}', (coalesce(h->'aus', '[]'::jsonb) - g) || case when p_tat = 'aus' then jsonb_build_array(g) else '[]'::jsonb end); end if;
      update public.streetfood_staende set daten = jsonb_build_object('preise', '{}'::jsonb) || d || jsonb_build_object('heute', h), geaendert = now() where stand = p_stand;
    end if;
  end if;
  select x.daten into d from public.streetfood_daten(p_stand) x;
  h := case when d->'heute'->>'tag' = heute::text then d->'heute' end;
  return jsonb_build_object('heute', heute, 'pauseBis', d->'pauseBis',
    'zuTage', coalesce(d->'zuTage', '[]'::jsonb) || case when h->>'zu' = 'true' and not coalesce(d->'zuTage' ? heute::text, false) then jsonb_build_array(heute) else '[]'::jsonb end,
    'menue', coalesce((select jsonb_agg(jsonb_build_object('h', left(md5(e->>'id'), 10), 'name', e->'name', 'aus', coalesce(h->'aus' ? (e->>'id'), false)) order by i)
      from public.streetfood_betrieb b, jsonb_array_elements(b.menue) with ordinality x(e, i) where b.stand = p_stand), '[]'::jsonb));
end $$;

-- Eine erneut geschickte Bestellung soll sich wie die erste mit verändern.
create function public.streetfood_bot_merken(p_chat bigint, p_auftrag text, p_nachricht bigint) returns void
language sql security definer set search_path = '' as $$
  insert into public.streetfood_nachrichten (auftrag, chat, nachricht) select a.id, c.chat, p_nachricht
    from public.streetfood_auftraege a join public.streetfood_chats c on c.stand = a.stand and c.chat = p_chat where a.id = p_auftrag on conflict do nothing
$$;

-- Bestellungen des Käufers in diesem Chat, wie auf der Statusseite.
create function public.streetfood_bot_kaeufer(p_chat bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.streetfood_bestellung(k.code) || jsonb_build_object('id', k.id, 'code', k.code) order by k.id), '[]'::jsonb)
  from public.streetfood_kaeufer k join public.streetfood_kaeufer_wege w on w.kaeufer = k.id where w.kanal = 'telegram' and w.ziel = p_chat::text
$$;

-- „Ich komme später“ an alle Stände, bei denen noch etwas abzuholen ist. Nur von 5 auf 10 Minuten steigerbar, mehr Nachrichten gibt es nicht.
-- Antwort: Zahl der Stände, die es per Telegram erfahren, oder null, wenn nichts mehr zu ändern war.
create function public.streetfood_bot_spaeter(p_chat bigint, p_kaeufer bigint, p_minuten int) returns int
language plpgsql security definer set search_path = '' as $$
declare a public.streetfood_auftraege; p jsonb; n int := 0; war boolean := false;
begin
  if p_minuten not in (5, 10) or not exists (select 1 from public.streetfood_kaeufer_wege where kaeufer = p_kaeufer and kanal = 'telegram' and ziel = p_chat::text) then return null; end if;
  for a in select * from public.streetfood_auftraege x where x.status <> 'problem' and x.abholung_um > now() - interval '30 minutes'
      and x.positionen @> jsonb_build_array(jsonb_build_object('kaeufer', p_kaeufer)) order by x.id for update loop
    select e into p from jsonb_array_elements(a.positionen) e where (e->>'kaeufer')::bigint = p_kaeufer;
    continue when coalesce(p->>'status', 'fertig') <> 'fertig' or coalesce((p->>'spaeter')::int, 0) >= p_minuten;
    war := true;
    update public.streetfood_auftraege set
      positionen = (select jsonb_agg(case when (e->>'kaeufer')::bigint = p_kaeufer then e || jsonb_build_object('spaeter', p_minuten) else e end order by i) from jsonb_array_elements(a.positionen) with ordinality x(e, i)),
      zuletzt = (select jsonb_agg(case when (e->>'kaeufer')::bigint = p_kaeufer then e || jsonb_build_object('spaeter', p_minuten) else e end order by i) from jsonb_array_elements(a.zuletzt) with ordinality x(e, i))
      where id = a.id;
    insert into public.streetfood_ausgang (auftrag, art, kanal, ziel, inhalt)
      select auftrag, 'aktualisieren', 'telegram', chat::text, nachricht::text from public.streetfood_nachrichten where auftrag = a.id;
    insert into public.streetfood_ausgang (auftrag, art, kanal, ziel, inhalt)
      select a.id, 'spaeter', 'telegram', c.chat::text, p->>'nummer' from public.streetfood_chats c
      where c.stand = a.stand and coalesce((select telegram_an from public.streetfood_kanaele where stand = a.stand), true);
    if found then n := n + 1; end if;
  end loop;
  return case when war then n end;
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'streetfood_berlin_tag', 'streetfood_daten', 'streetfood_stand_menue', 'streetfood_annahme', 'streetfood_bot_rolle', 'streetfood_bot_sprache',
    'streetfood_bot_stand', 'streetfood_bot_merken', 'streetfood_bot_kaeufer', 'streetfood_bot_spaeter')
  loop execute format('revoke execute on function %s from public, anon, authenticated, service_role', f); end loop;
end $$;
grant execute on function public.streetfood_stand_menue(text, jsonb) to anon;
grant execute on function public.streetfood_bot_rolle(bigint), public.streetfood_bot_sprache(bigint, text), public.streetfood_bot_stand(bigint, text, text, text),
  public.streetfood_bot_merken(bigint, text, bigint), public.streetfood_bot_kaeufer(bigint), public.streetfood_bot_spaeter(bigint, bigint, int) to service_role;
