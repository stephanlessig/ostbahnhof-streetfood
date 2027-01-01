-- Ergänzt botmenue.sql: Testversion des Bestellformulars mit zwei erfundenen Ständen. Echte Stände nimmt die Funktion nicht an.

-- Karte der Demo-Stände wie in site/demo.js. Namen und Preise kommen von hier, damit niemand freien Text oder eigene Preise an die Chats schickt.
create table public.streetfood_testkarte (
  key text primary key, -- "<gericht-id>|<variante>" wie auf dem Merkzettel
  stand text not null,
  stand_name text not null,
  name text not null,
  cent int not null
);
alter table public.streetfood_testkarte enable row level security;
revoke all on public.streetfood_testkarte from anon, authenticated;
insert into public.streetfood_testkarte values
  ('demo-stand/burger/bahnsteig-burger|', 'demo-stand', 'Demo-Stand', 'Bahnsteig-Burger', 850),
  ('demo-stand/burger/gleis-7-burger|', 'demo-stand', 'Demo-Stand', 'Gleis-7-Burger', 950),
  ('demo-stand/burger/gruener-umsteiger|', 'demo-stand', 'Demo-Stand', 'Grüner Umsteiger', 900),
  ('demo-stand/beilagen/pommes|klein', 'demo-stand', 'Demo-Stand', 'Pommes, klein', 350),
  ('demo-stand/beilagen/pommes|groß', 'demo-stand', 'Demo-Stand', 'Pommes, groß', 450),
  ('demo-stand/beilagen/krautsalat|', 'demo-stand', 'Demo-Stand', 'Krautsalat', 300),
  ('demo-stand/getraenke/hausgemachte-limo|', 'demo-stand', 'Demo-Stand', 'Hausgemachte Limo', 350),
  ('demo-nudelbar/nudeln/gleisnudeln|', 'demo-nudelbar', 'Demo-Nudelbar', 'Gleisnudeln', 800),
  ('demo-nudelbar/nudeln/weichen-ramen|', 'demo-nudelbar', 'Demo-Nudelbar', 'Weichen-Ramen', 1050),
  ('demo-nudelbar/getraenke/eistee|', 'demo-nudelbar', 'Demo-Nudelbar', 'Eistee', 300);

-- Auch am zweiten Demo-Stand verfällt alles nach 24 Stunden.
create or replace function public.streetfood_gilt(p_stand text, p_geaendert timestamptz) returns boolean
language sql stable set search_path = '' as $$ select p_stand not in ('demo-stand', 'demo-nudelbar') or p_geaendert > now() - interval '24 hours' $$;

-- Den zweiten Demo-Stand gibt es nicht im Stand-Zugang. Wer den ersten mit Telegram verbindet, bekommt beide.
create function public.streetfood_demo_chats() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.streetfood_chats where chat = old.chat and stand = 'demo-nudelbar';
  else
    insert into public.streetfood_chats (chat, stand, sprache) values (new.chat, 'demo-nudelbar', new.sprache) on conflict do nothing;
  end if;
  return null;
end $$;
revoke execute on function public.streetfood_demo_chats() from public, anon, authenticated, service_role;
create trigger streetfood_demo_an after insert on public.streetfood_chats for each row when (new.stand = 'demo-stand') execute function public.streetfood_demo_chats();
create trigger streetfood_demo_aus after delete on public.streetfood_chats for each row when (old.stand = 'demo-stand') execute function public.streetfood_demo_chats();
insert into public.streetfood_chats (chat, stand, sprache) select chat, 'demo-nudelbar', sprache from public.streetfood_chats where stand = 'demo-stand' on conflict do nothing;

insert into public.streetfood_betrieb (stand, menue) values ('demo-nudelbar',
  '[{"id":"demo-nudelbar/nudeln/gleisnudeln","name":"Gleisnudeln"},{"id":"demo-nudelbar/nudeln/weichen-ramen","name":"Weichen-Ramen"},{"id":"demo-nudelbar/getraenke/eistee","name":"Eistee"}]');

-- Bestellungen aus dem Formular stammen von echten Menschen. Der Demo-Stand ist für alle offen und darf deshalb ihren Link zur Statusseite nicht
-- ausgeben („So sieht es der Käufer“ gibt es nur für den Testknopf).
alter table public.streetfood_kaeufer add column formular boolean not null default false;
create or replace function public.streetfood_kanaele_laden(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('bot', b.name, 'mailMoeglich', b.mail and s.stand <> 'demo-stand',
    'telegramAn', coalesce(k.telegram_an, true), 'chats', (select count(*) from public.streetfood_chats c where c.stand = s.stand),
    'mail', k.mail, 'mailAn', coalesce(k.mail_an, false), 'mailOk', coalesce(k.mail_ok, false),
    'auftraege', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'abholung', a.abholung, 'positionen', a.positionen, 'test', a.test,
        'status', a.status, 'zurueck', a.zuletzt is not null, 'links', case when a.test then (select jsonb_object_agg(x.id, x.code)
          from jsonb_array_elements(a.positionen) p join public.streetfood_kaeufer x on x.id = (p->>'kaeufer')::bigint and x.test and not x.formular) end) order by a.angelegt desc, a.abholung_um)
      from (select * from public.streetfood_auftraege where stand = s.stand order by angelegt desc, abholung_um limit 20) a), '[]'::jsonb))
  from (select public.streetfood_stand_von(p_code) as stand) s cross join public.streetfood_bot b
  left join public.streetfood_kanaele k on k.stand = s.stand
  where s.stand is not null
$$;

-- p_teile: [{ "stand", "abholung": "12:15", "posten": { "<key>": anzahl } }]
-- Antwort: { nummer, code } oder { fehler }: pause:<stand>, zu:<stand>, ausverkauft:<id>, zeit, voll, falsch
create function public.streetfood_testbestellung(p_seite text, p_name text, p_teile jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t jsonb; g jsonb; teile jsonb := '[]'; jetzt timestamp := now() at time zone 'Europe/Berlin'; um timestamp; wirt text; n int; r jsonb;
begin
  if public.streetfood_wer(p_seite) is distinct from '_seite' or jsonb_typeof(p_teile) is distinct from 'array'
    or octet_length(p_teile::text) > 4000 or jsonb_array_length(p_teile) not between 1 and 2 then return '{"fehler": "falsch"}'; end if;
  if (select count(distinct e->>'stand') from jsonb_array_elements(p_teile) e) <> jsonb_array_length(p_teile) then return '{"fehler": "falsch"}'; end if;
  for t in select e from jsonb_array_elements(p_teile) e loop
    if jsonb_typeof(t->'posten') is distinct from 'object' or t->>'abholung' is null or t->>'abholung' !~ '^([01]\d|2[0-3]):[0-5]\d$' then return '{"fehler": "falsch"}'; end if;
    um := jetzt::date + (t->>'abholung')::time;
    if um < jetzt + interval '5 minutes' or um > jetzt + interval '4 hours' then return '{"fehler": "zeit"}'; end if;
    -- Preise, die jemand im Stand-Zugang des Demo-Standes geändert hat, gelten auch hier.
    select count(*), min(k.stand_name), jsonb_agg(jsonb_build_object('id', split_part(k.key, '|', 1), 'name', k.name, 'anzahl', p.value::int,
        'cent', coalesce(case when d.daten->'preise'->>k.key ~ '^\d{1,5}$' then (d.daten->'preise'->>k.key)::int end, k.cent)) order by k.key)
      into n, wirt, g
      from jsonb_each_text(t->'posten') p join public.streetfood_testkarte k on k.key = p.key and k.stand = t->>'stand'
      left join lateral public.streetfood_daten(k.stand) d on true where p.value ~ '^[1-9]$';
    if n = 0 or n <> (select count(*) from jsonb_object_keys(t->'posten')) then return '{"fehler": "falsch"}'; end if;
    teile := teile || jsonb_build_object('stand', t->'stand', 'stand_name', wirt, 'abholung', t->'abholung', 'gerichte', g);
  end loop;
  perform pg_advisory_xact_lock(hashtext('streetfood_testbestellung'));
  if (select count(*) from public.streetfood_kaeufer where test and angelegt > now() - interval '1 hour') >= 40 then return '{"fehler": "voll"}'; end if;
  begin
    -- Die Demo-Stände stehen allen offen: Sie sehen nie, was jemand als Namen eingibt.
    r := public.streetfood_bestellen(jsonb_build_array(jsonb_build_object('name', 'Testgast', 'teile', teile)), true)->0;
  exception when raise_exception then
    return jsonb_build_object('fehler', sqlerrm);
  end;
  update public.streetfood_kaeufer set formular = true, name = nullif(left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 30), '') where code = r->>'code';
  return r;
end $$;
revoke execute on function public.streetfood_testbestellung(text, text, jsonb) from public, authenticated, service_role;
grant execute on function public.streetfood_testbestellung(text, text, jsonb) to anon;

-- Vergangene freie Tage nicht aufheben.
select cron.schedule('streetfood-freie-tage', '10 3 * * *', $$update public.streetfood_betrieb
  set zu_tage = (select coalesce(array_agg(t order by t), '{}') from unnest(zu_tage) t where t >= public.streetfood_berlin_tag())
  where exists (select 1 from unnest(zu_tage) t where t < public.streetfood_berlin_tag())$$);
