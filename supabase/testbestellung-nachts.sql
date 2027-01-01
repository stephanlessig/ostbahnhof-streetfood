-- Ergänzt bestellformular.sql: Abholung auch kurz nach Mitternacht und englische Gerichtnamen für Statusseite und E-Mail.

alter table public.streetfood_testkarte add column name_en text;
update public.streetfood_testkarte k set name_en = e.en from (values
  ('Bahnsteig-Burger', 'Platform burger'),
  ('Gleis-7-Burger', 'Track 7 burger'),
  ('Grüner Umsteiger', 'Green connection'),
  ('Pommes, klein', 'Fries, small'),
  ('Pommes, groß', 'Fries, large'),
  ('Krautsalat', 'Coleslaw'),
  ('Hausgemachte Limo', 'Homemade lemonade'),
  ('Gleisnudeln', 'Track noodles'),
  ('Weichen-Ramen', 'Switch ramen'),
  ('Eistee', 'Iced tea')) e(de, en) where e.de = k.name;

create or replace function public.streetfood_testbestellung(p_seite text, p_name text, p_teile jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t jsonb; g jsonb; teile jsonb := '[]'; jetzt timestamp := now() at time zone 'Europe/Berlin'; um timestamp; wirt text; n int; r jsonb;
begin
  if public.streetfood_wer(p_seite) is distinct from '_seite' or jsonb_typeof(p_teile) is distinct from 'array'
    or octet_length(p_teile::text) > 4000 or jsonb_array_length(p_teile) not between 1 and 2 then return '{"fehler": "falsch"}'; end if;
  if (select count(distinct e->>'stand') from jsonb_array_elements(p_teile) e) <> jsonb_array_length(p_teile) then return '{"fehler": "falsch"}'; end if;
  for t in select e from jsonb_array_elements(p_teile) e loop
    if jsonb_typeof(t->'posten') is distinct from 'object' or t->>'abholung' is null or t->>'abholung' !~ '^([01]\d|2[0-3]):[0-5]\d$' then return '{"fehler": "falsch"}'; end if;
    um := jetzt::date + (t->>'abholung')::time;
    if um < jetzt - interval '12 hours' then um := um + interval '1 day'; end if;
    if um < jetzt + interval '5 minutes' or um > jetzt + interval '4 hours' then return '{"fehler": "zeit"}'; end if;
    -- Preise, die jemand im Stand-Zugang des Demo-Standes geändert hat, gelten auch hier.
    select count(*), min(k.stand_name), jsonb_agg(jsonb_build_object('id', split_part(k.key, '|', 1), 'name', k.name, 'name_en', k.name_en, 'anzahl', p.value::int,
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
