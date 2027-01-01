-- Ergänzt kaeufer.sql: Bestellbestätigung mit Datum für den Kalender und auf Wunsch einmal per E-Mail.
-- Die Adresse steht nur in der Warteschlange und verschwindet mit dem Versand, spätestens nach etwa einer Stunde.
alter table public.streetfood_kaeufer add column mail_am timestamptz;
alter table public.streetfood_ausgang drop constraint streetfood_ausgang_art_check,
  add constraint streetfood_ausgang_art_check check (art in ('neu', 'erinnerung', 'vorab', 'uebersicht', 'warnung', 'problem', 'aktualisieren', 'mailcode', 'kaeufer', 'kaeufermail'));

create or replace function public.streetfood_bestellung(p_code text, p_ziel text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nummer', k.nummer, 'name', k.name, 'test', k.test, 'bot', b.name, 'push', b.push_oeffentlich,
    'mailMoeglich', b.mail, 'mailWeg', k.mail_am is not null,
    'telegram', exists (select 1 from public.streetfood_kaeufer_wege w where w.kaeufer = k.id and w.kanal = 'telegram'),
    'pushAn', exists (select 1 from public.streetfood_kaeufer_wege w where w.kaeufer = k.id and w.kanal = 'push' and w.ziel = p_ziel),
    'teile', coalesce((select jsonb_agg(jsonb_build_object('stand', a.stand, 'stand_name', a.stand_name, 'abholung', a.abholung, 'um', a.abholung_um, 'status', a.status,
        'stufe', p->>'status', 'gerichte', p->'gerichte') order by a.abholung_um, a.stand)
      from public.streetfood_auftraege a cross join jsonb_array_elements(a.positionen) p where (p->>'kaeufer')::bigint = k.id), '[]'::jsonb))
  from public.streetfood_kaeufer k cross join public.streetfood_bot b where k.code = p_code
$$;

-- Eine E-Mail je Bestellung. Grenzen für alle zusammen, damit niemand darüber fremde Postfächer füllt: 5 Tests und 80 insgesamt am Tag.
-- Der Name steht nicht in der E-Mail, er ist frei wählbarer Text an eine ungeprüfte Adresse.
create function public.streetfood_kaeufer_mail(p_code text, p_mail text, p_sprache text) returns text
language plpgsql security definer set search_path = '' as $$
declare k public.streetfood_kaeufer;
begin
  if not (select mail from public.streetfood_bot) then return 'aus'; end if;
  if p_mail is null or length(p_mail) > 200 or p_mail !~ '^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;".]{2,}$' then return 'falsch'; end if;
  perform pg_advisory_xact_lock(hashtext('streetfood_kaeufer_mail'));
  select * into k from public.streetfood_kaeufer where code = p_code;
  if not found then return 'falsch'; end if;
  if k.mail_am is not null then return 'schon'; end if;
  if (select count(*) from public.streetfood_kaeufer where mail_am > now() - interval '1 day') >= 80
    or (k.test and (select count(*) from public.streetfood_kaeufer where test and mail_am > now() - interval '1 day') >= 5) then return 'warten'; end if;
  update public.streetfood_kaeufer set mail_am = now() where id = k.id;
  insert into public.streetfood_ausgang (art, kanal, ziel, inhalt) values ('kaeufermail', 'mail', p_mail,
    (public.streetfood_bestellung(p_code) || jsonb_build_object('code', p_code, 'sprache', case when p_sprache = 'en' then 'en' else 'de' end))::text);
  perform public.streetfood_anstossen();
  return 'ok';
end $$;
revoke execute on function public.streetfood_kaeufer_mail(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.streetfood_kaeufer_mail(text, text, text) to anon;
