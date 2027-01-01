-- Ergänzt bestellformular.sql: Ein Stand beschreibt ein Problem im Chat in eigenen Worten und wählt, wer es erfährt.

alter table public.streetfood_auftraege
  add column problem_text text check (length(problem_text) <= 300),
  add column problem_an text check (problem_an in ('kaeufer', 'leitung', 'beide'));

-- Angefangene Meldung je Chat. Nach dem Absenden oder nach 15 Minuten wird sie gelöscht.
create table public.streetfood_meldungen (
  chat bigint primary key,
  auftrag text not null references public.streetfood_auftraege on delete cascade,
  text text check (length(text) <= 300),
  am timestamptz not null default now()
);
alter table public.streetfood_meldungen enable row level security;
revoke all on public.streetfood_meldungen from anon, authenticated;

create or replace function public.streetfood_kaeufer_melden(p_auftrag text, p_was text, p_kaeufer bigint[] default null) returns void
language sql set search_path = '' as $$
  insert into public.streetfood_ausgang (art, kanal, ziel, inhalt)
  select 'kaeufer', w.kanal, w.ziel, jsonb_build_object('kaeufer', k.id, 'was', p_was, 'nummer', k.nummer, 'code', k.code, 'test', k.test,
    'stand', coalesce(a.stand_name, a.stand), 'abholung', a.abholung, 'sprache', w.sprache, 'schluessel', w.schluessel,
    'text', case when p_was = 'problem' then a.problem_text end)::text
  from public.streetfood_auftraege a cross join jsonb_array_elements(a.positionen) p
  join public.streetfood_kaeufer k on k.id = (p->>'kaeufer')::bigint
  join public.streetfood_kaeufer_wege w on w.kaeufer = k.id
  where a.id = p_auftrag and case when p_kaeufer is null then coalesce(p->>'status', 'fertig') = 'fertig' else k.id = any (p_kaeufer) end
$$;

create or replace function public.streetfood_antwort(p_auftrag text, p_stand text, p_status text) returns boolean
language plpgsql set search_path = '' as $$
begin
  if p_status is null or p_status not in ('angenommen', 'problem') then return false; end if;
  update public.streetfood_auftraege set status = p_status, beantwortet = now(), problem_text = null, problem_an = null
    where id = p_auftrag and stand = p_stand and status <> p_status;
  if not found then return exists (select 1 from public.streetfood_auftraege where id = p_auftrag and stand = p_stand); end if;
  insert into public.streetfood_ausgang (auftrag, art, kanal, ziel, inhalt)
    select auftrag, 'aktualisieren', 'telegram', chat::text, nachricht::text from public.streetfood_nachrichten where auftrag = p_auftrag;
  if p_status = 'problem' then perform public.streetfood_einreihen(p_auftrag, 'problem'); end if;
  perform public.streetfood_kaeufer_melden(p_auftrag, p_status);
  return true;
end $$;

-- Beim Trennen verschwindet mit der Chat-Kennung auch eine angefangene Meldung.
create or replace function public.streetfood_chat_weg() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.streetfood_ausgang g where g.kanal = 'telegram' and g.ziel = old.chat::text
    and case when old.stand = '_leitung' then g.art in ('warnung', 'problem')
      when g.art = 'uebersicht' then g.inhalt = old.stand
      else g.art not in ('warnung', 'problem') and exists (select 1 from public.streetfood_auftraege a where a.id = g.auftrag and a.stand = old.stand) end;
  delete from public.streetfood_nachrichten n using public.streetfood_auftraege a where a.id = n.auftrag and a.stand = old.stand and n.chat = old.chat;
  delete from public.streetfood_meldungen m using public.streetfood_auftraege a where a.id = m.auftrag and a.stand = old.stand and m.chat = old.chat;
  return null;
end $$;

-- Wählt der Stand nur die Website, steht auf der Statusseite trotzdem der allgemeine Hinweis, aber ohne Text.
create or replace function public.streetfood_bestellung(p_code text, p_ziel text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nummer', k.nummer, 'name', k.name, 'test', k.test, 'bot', b.name, 'push', b.push_oeffentlich,
    'mailMoeglich', b.mail, 'mailWeg', k.mail_am is not null,
    'telegram', exists (select 1 from public.streetfood_kaeufer_wege w where w.kaeufer = k.id and w.kanal = 'telegram'),
    'pushAn', exists (select 1 from public.streetfood_kaeufer_wege w where w.kaeufer = k.id and w.kanal = 'push' and w.ziel = p_ziel),
    'teile', coalesce((select jsonb_agg(jsonb_build_object('stand', a.stand, 'stand_name', a.stand_name, 'abholung', a.abholung, 'um', a.abholung_um, 'status', a.status,
        'stufe', p->>'status',
        'problem', case when a.status = 'problem' and a.problem_an in ('kaeufer', 'beide') and coalesce(p->>'status', 'fertig') = 'fertig' then a.problem_text end, 'gerichte', p->'gerichte') order by a.abholung_um, a.stand)
      from public.streetfood_auftraege a cross join jsonb_array_elements(a.positionen) p where (p->>'kaeufer')::bigint = k.id), '[]'::jsonb))
  from public.streetfood_kaeufer k cross join public.streetfood_bot b where k.code = p_code
$$;

-- p_tat: start, text (p_wert = Freitext), senden (p_wert = kaeufer, leitung oder beide) oder weg.
-- Antwort: { auftrag, text, demo, kaeufer, erreicht }, { verboten } oder null, wenn es nichts zu tun gibt.
create function public.streetfood_bot_problem(p_chat bigint, p_tat text, p_auftrag text default null, p_wert text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.streetfood_auftraege; m public.streetfood_meldungen; demo boolean; n int; e int;
begin
  delete from public.streetfood_meldungen where am < now() - interval '15 minutes';
  if p_tat <> 'start' then
    select * into m from public.streetfood_meldungen where chat = p_chat and (p_auftrag is null or auftrag = p_auftrag) for update;
    if not found then return null; end if;
    p_auftrag := m.auftrag;
  end if;
  select x.* into a from public.streetfood_auftraege x join public.streetfood_chats c on c.stand = x.stand and c.chat = p_chat
    where x.id = p_auftrag and x.status <> 'problem' for update of x;
  if not found or p_tat = 'weg' then
    delete from public.streetfood_meldungen where chat = p_chat and auftrag = p_auftrag;
    return case when p_tat = 'weg' then '{}'::jsonb end;
  end if;
  -- Die Demo-Stände sind für alle offen. Damit dort niemand Fremden schreibt, geht statt des eigenen Textes ein Beispiel hinaus.
  demo := a.stand in ('demo-stand', 'demo-nudelbar') and not exists (select 1 from public.streetfood_chats where chat = p_chat and stand = '_leitung');
  if p_tat = 'start' then
    insert into public.streetfood_meldungen (chat, auftrag) values (p_chat, a.id)
      on conflict (chat) do update set auftrag = excluded.auftrag, text = null, am = now();
  elsif p_tat = 'text' then
    -- Keine Links, Adressen und Telefonnummern: Über die Meldung soll niemand Gäste auf fremde Seiten oder Nummern locken.
    if p_wert ~* '(https?:|www\.|@\w|\w\.[a-zäöü]{2,}|t\.me|(\d[\s/().+-]*){7,})' then
      update public.streetfood_meldungen set am = now(), text = null where chat = p_chat;
      return '{"verboten": true}';
    end if;
    update public.streetfood_meldungen set am = now(),
      text = case when btrim(p_wert) <> '' and demo then 'Beispieltext: Ein Gericht ist leider aus.' else nullif(left(btrim(regexp_replace(p_wert, '\s+', ' ', 'g')), 300), '') end
      where chat = p_chat returning * into m;
  elsif p_tat = 'senden' and p_wert in ('kaeufer', 'leitung', 'beide') then
    delete from public.streetfood_meldungen where chat = p_chat;
    update public.streetfood_auftraege set status = 'problem', beantwortet = now(), problem_text = m.text, problem_an = p_wert where id = a.id returning * into a;
    insert into public.streetfood_ausgang (auftrag, art, kanal, ziel, inhalt)
      select auftrag, 'aktualisieren', 'telegram', chat::text, nachricht::text from public.streetfood_nachrichten where auftrag = a.id;
    if p_wert <> 'kaeufer' then perform public.streetfood_einreihen(a.id, 'problem'); end if;
    if p_wert <> 'leitung' then perform public.streetfood_kaeufer_melden(a.id, 'problem'); end if;
  else return null; end if;
  select count(*), count(*) filter (where exists (select 1 from public.streetfood_kaeufer_wege w where w.kaeufer = (p->>'kaeufer')::bigint))
    into n, e from jsonb_array_elements(a.positionen) p where coalesce(p->>'status', 'fertig') = 'fertig';
  return jsonb_build_object('auftrag', to_jsonb(a), 'text', m.text, 'demo', demo, 'kaeufer', n, 'erreicht', e);
end $$;
revoke execute on function public.streetfood_bot_problem(bigint, text, text, text) from public, anon, authenticated;
grant execute on function public.streetfood_bot_problem(bigint, text, text, text) to service_role;

select cron.schedule('streetfood-meldungen', '*/5 * * * *', $$delete from public.streetfood_meldungen where am < now() - interval '15 minutes'$$);
