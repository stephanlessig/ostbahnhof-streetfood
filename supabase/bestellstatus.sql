-- Ergänzt bestellwege.sql: Namen und Preise je Bestellung, mehrere Abholzeiten, Bearbeitungsstand und Erinnerung vor der Abholung.
-- Ein Auftrag fasst alle Bestellungen eines Standes zu einer Abholzeit zusammen. positionen jetzt:
-- [{ "nummer": 27, "name": "Lena", "status": "fertig", "gerichte": [{ "name": "Pommes", "anzahl": 2, "cent": 350 }] }]
-- name ist Vorname oder Kürzel, status fehlt anfangs, danach fertig, abgeholt oder nicht_da.

alter table public.streetfood_auftraege add column abholung_um timestamptz, add column vorab timestamptz, add column zuletzt jsonb;
alter table public.streetfood_ausgang drop constraint streetfood_ausgang_art_check,
  add constraint streetfood_ausgang_art_check check (art in ('neu', 'erinnerung', 'vorab', 'uebersicht', 'warnung', 'problem', 'aktualisieren', 'mailcode'));

-- Einstieg für ein späteres Bestellsystem: p_liste = [{ "abholung": "12:15", "positionen": [...] }], eine Zeile je Abholzeit.
drop function public.streetfood_auftrag_neu(text, text, jsonb, boolean);
create function public.streetfood_auftraege_neu(p_stand text, p_liste jsonb, p_test boolean default false) returns int
language plpgsql set search_path = '' as $$
declare x jsonb; n text; um timestamptz; ids text[] := '{}';
begin
  for x in select e from jsonb_array_elements(p_liste) e order by e->>'abholung' loop
    um := ((now() at time zone 'Europe/Berlin')::date + (x->>'abholung')::time) at time zone 'Europe/Berlin';
    if um < now() - interval '1 hour' then um := um + interval '1 day'; end if;
    insert into public.streetfood_auftraege (stand, abholung, abholung_um, positionen, test) values (p_stand, x->>'abholung', um, x->'positionen', p_test) returning id into n;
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

-- Aufträge eines Standes ab heute, für Übersicht und /heute.
create function public.streetfood_heute(p_stand text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(a) order by a.abholung_um), '[]'::jsonb) from public.streetfood_auftraege a
  where a.stand = p_stand and a.abholung_um >= (now() at time zone 'Europe/Berlin')::date at time zone 'Europe/Berlin'
$$;

-- p_tat: fertig, abgeholt, nicht_da (je Nummer, fertig ohne Nummer = alle) oder zurueck (letzte Änderung).
-- Ein veralteter Knopf auf einem zweiten Handy darf nichts zurückdrehen, deshalb zählen nur Schritte vorwärts.
create function public.streetfood_status(p_auftrag text, p_stand text, p_nummer int, p_tat text) returns boolean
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
  end if;
  insert into public.streetfood_ausgang (auftrag, art, kanal, ziel, inhalt)
    select auftrag, 'aktualisieren', 'telegram', chat::text, nachricht::text from public.streetfood_nachrichten where auftrag = a.id;
  return true;
end $$;

create function public.streetfood_stand_status(p_code text, p_auftrag text, p_nummer int, p_tat text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare r boolean := public.streetfood_status(p_auftrag, public.streetfood_stand_von(p_code), p_nummer, p_tat);
begin
  if r then perform public.streetfood_anstossen(); end if;
  return coalesce(r, false);
end $$;

create function public.streetfood_bot_status(p_chat bigint, p_auftrag text, p_nummer int, p_tat text) returns boolean
language sql security definer set search_path = '' as $$
  select coalesce((select public.streetfood_status(x.id, x.stand, p_nummer, p_tat) from public.streetfood_auftraege x
    join public.streetfood_chats c on c.stand = x.stand and c.chat = p_chat where x.id = p_auftrag), false)
$$;

-- Für /heute: [{ "stand": "…", "auftraege": [...] }]
create function public.streetfood_bot_heute(p_chat bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('stand', stand, 'auftraege', public.streetfood_heute(stand)) order by stand), '[]'::jsonb)
  from public.streetfood_chats where chat = p_chat and stand <> '_leitung'
$$;

create or replace function public.streetfood_chat_weg() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.streetfood_ausgang g where g.kanal = 'telegram' and g.ziel = old.chat::text
    and case when old.stand = '_leitung' then g.art in ('warnung', 'problem')
      when g.art = 'uebersicht' then g.inhalt = old.stand
      else g.art not in ('warnung', 'problem') and exists (select 1 from public.streetfood_auftraege a where a.id = g.auftrag and a.stand = old.stand) end;
  delete from public.streetfood_nachrichten n using public.streetfood_auftraege a where a.id = n.auftrag and a.stand = old.stand and n.chat = old.chat;
  return null;
end $$;

create or replace function public.streetfood_kanaele_laden(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('bot', b.name, 'mailMoeglich', b.mail and s.stand <> 'demo-stand',
    'telegramAn', coalesce(k.telegram_an, true), 'chats', (select count(*) from public.streetfood_chats c where c.stand = s.stand),
    'mail', k.mail, 'mailAn', coalesce(k.mail_an, false), 'mailOk', coalesce(k.mail_ok, false),
    'auftraege', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'abholung', a.abholung, 'positionen', a.positionen, 'test', a.test,
        'status', a.status, 'zurueck', a.zuletzt is not null) order by a.angelegt desc, a.abholung_um)
      from (select * from public.streetfood_auftraege where stand = s.stand order by angelegt desc, abholung_um limit 20) a), '[]'::jsonb))
  from (select public.streetfood_stand_von(p_code) as stand) s cross join public.streetfood_bot b
  left join public.streetfood_kanaele k on k.stand = s.stand
  where s.stand is not null
$$;

-- Testbestellungen zu zwei Abholzeiten, Namen und Gerichte sind erfunden.
create or replace function public.streetfood_stand_test(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_stand_von(p_code); t timestamp := now() at time zone 'Europe/Berlin';
begin
  if s is null then return 'nein'; end if;
  insert into public.streetfood_kanaele (stand) values (s) on conflict do nothing;
  if not exists (select 1 from public.streetfood_kanaele k where k.stand = s
    and ((k.mail_an and k.mail_ok) or (k.telegram_an and exists (select 1 from public.streetfood_chats c where c.stand = s)))) then return 'kein-weg'; end if;
  update public.streetfood_kanaele set test = now() where stand = s and (test is null or test < now() - interval '30 seconds');
  if not found then return 'warten'; end if;
  perform public.streetfood_auftraege_neu(s, jsonb_build_array(
    jsonb_build_object('abholung', to_char(t + interval '15 minutes', 'HH24:MI'), 'positionen',
      '[{"nummer":27,"name":"Lena","gerichte":[{"name":"Testgericht A","anzahl":2,"cent":850},{"name":"Testgericht B","anzahl":1,"cent":350}]},
        {"nummer":28,"name":"Murat","gerichte":[{"name":"Testgericht A","anzahl":1,"cent":850}]}]'::jsonb),
    jsonb_build_object('abholung', to_char(t + interval '30 minutes', 'HH24:MI'), 'positionen',
      '[{"nummer":31,"name":"Jo","gerichte":[{"name":"Testgericht B","anzahl":3,"cent":350}]}]'::jsonb)), true);
  return 'ok';
end $$;

create or replace function public.streetfood_bot_holen() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  delete from public.streetfood_ausgang g using public.streetfood_auftraege a
    where a.id = g.auftrag and g.art in ('erinnerung', 'warnung') and a.status <> 'offen';
  with f as (select id from public.streetfood_ausgang where ab <= now() and versuche < 5 order by id limit 50 for update skip locked),
  h as (update public.streetfood_ausgang g set versuche = g.versuche + 1, ab = now() + interval '1 minute' * power(2, g.versuche)
    from f where g.id = f.id returning g.*)
  select jsonb_agg(jsonb_build_object('id', h.id, 'art', h.art, 'kanal', h.kanal, 'ziel', h.ziel, 'inhalt', h.inhalt,
      'sprache', (select min(c.sprache) from public.streetfood_chats c where h.kanal = 'telegram' and c.chat::text = h.ziel),
      'auftraege', case when h.art = 'uebersicht' then public.streetfood_heute(h.inhalt) end,
      'auftrag', case when a.id is not null then to_jsonb(a) end) order by h.id)
    into r from h left join public.streetfood_auftraege a on a.id = h.auftrag;
  return coalesce(r, '[]'::jsonb);
end $$;

create or replace function public.streetfood_bot_fertig(p_id bigint, p_ergebnis text, p_nachricht bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.streetfood_ausgang;
begin
  delete from public.streetfood_ausgang where id = p_id returning * into g;
  if not found or g.kanal <> 'telegram' then return; end if;
  if p_ergebnis = 'weg' then delete from public.streetfood_chats where chat = g.ziel::bigint; end if;
  if p_ergebnis = 'ok' and p_nachricht is not null and g.art in ('neu', 'erinnerung', 'vorab') then
    -- Nur solange der Chat verbunden ist, er könnte während des Versands getrennt worden sein.
    insert into public.streetfood_nachrichten select g.auftrag, c.chat, p_nachricht
      from public.streetfood_chats c join public.streetfood_auftraege a on a.id = g.auftrag and a.stand = c.stand
      where c.chat = g.ziel::bigint on conflict do nothing;
  end if;
end $$;

-- Eigener Auftrag jede Minute: 10 Minuten vor der Abholung erinnern, wenn noch nicht alles fertig ist.
create function public.streetfood_vorab() returns void
language plpgsql set search_path = '' as $$
declare i text; n int := 0;
begin
  for i in update public.streetfood_auftraege set vorab = now()
    where vorab is null and status <> 'problem' and abholung_um between now() and now() + interval '10 minutes'
      and angelegt < abholung_um - interval '12 minutes'
      and exists (select 1 from jsonb_array_elements(positionen) p where p->>'status' is null) returning id
  loop perform public.streetfood_einreihen(i, 'vorab'); n := n + 1; end loop;
  if n > 0 then perform public.streetfood_anstossen(); end if;
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'streetfood_auftraege_neu', 'streetfood_heute', 'streetfood_status', 'streetfood_stand_status', 'streetfood_bot_status', 'streetfood_bot_heute', 'streetfood_vorab')
  loop execute format('revoke execute on function %s from public, anon, authenticated, service_role', f); end loop;
end $$;
grant execute on function public.streetfood_stand_status(text, text, int, text) to anon;
grant execute on function public.streetfood_bot_status(bigint, text, int, text), public.streetfood_bot_heute(bigint) to service_role;

select cron.schedule('streetfood-vorab', '* * * * *', 'select public.streetfood_vorab()');
