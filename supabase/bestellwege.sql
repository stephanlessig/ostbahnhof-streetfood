-- Wie ein Stand seine Bestellungen bekommt: Telegram und E-Mail-Kopie, im Stand-Zugang wählbar.
-- Baut auf runden-und-staende.sql auf. Verschickt wird aus supabase/functions/streetfood-bot, hier liegen Auswahl und Warteschlange.
-- Ein Bestellsystem gibt es noch nicht. Bis dahin legt nur der Testknopf im Stand-Zugang (erfundene) Bestellungen an.

-- Genau eine Zeile. Die Function trägt beim Einrichten ein, was verfügbar ist.
create table public.streetfood_bot (
  einzig boolean primary key default true check (einzig),
  name text,
  mail boolean not null default false
);
insert into public.streetfood_bot default values;

create table public.streetfood_kanaele (
  stand text primary key,
  telegram_an boolean not null default true,
  mail text check (length(mail) <= 200),
  mail_an boolean not null default false,
  mail_ok boolean not null default false,
  mail_code text,
  mail_versuche int not null default 0,
  mail_gesendet timestamptz,
  mail_zahl int not null default 0,
  test timestamptz,
  geaendert timestamptz not null default now()
);
-- stand = '_leitung': bekommt Warnungen, wenn ein Stand nicht antwortet oder ein Problem meldet.
create table public.streetfood_chats (
  chat bigint not null,
  stand text not null,
  sprache text not null default 'de' check (sprache in ('de', 'en')),
  angelegt timestamptz not null default now(),
  primary key (chat, stand)
);
create index streetfood_chats_stand on public.streetfood_chats (stand);
create table public.streetfood_startcodes (
  hash text primary key,
  stand text not null,
  bis timestamptz not null
);
-- positionen: [{ "nummer": 27, "gerichte": [{ "name": "Pommes", "anzahl": 2 }] }], eine Zeile je Tüte, ohne Namen der Gäste.
create table public.streetfood_auftraege (
  id text primary key default replace(gen_random_uuid()::text, '-', ''),
  stand text not null,
  abholung text not null check (abholung ~ '^[0-2][0-9]:[0-5][0-9]$'),
  positionen jsonb not null check (jsonb_typeof(positionen) = 'array' and octet_length(positionen::text) <= 50000),
  test boolean not null default false,
  status text not null default 'offen' check (status in ('offen', 'angenommen', 'problem')),
  angelegt timestamptz not null default now(),
  beantwortet timestamptz,
  erinnert timestamptz,
  gewarnt timestamptz
);
create index streetfood_auftraege_stand on public.streetfood_auftraege (stand, angelegt);
-- Verschickte Telegram-Nachrichten, damit nach der Antwort alle Handys denselben Stand zeigen.
create table public.streetfood_nachrichten (
  auftrag text not null references public.streetfood_auftraege on delete cascade,
  chat bigint not null,
  nachricht bigint not null,
  primary key (auftrag, chat, nachricht)
);
-- Warteschlange. Zeilen verschwinden nach dem Versand, sonst bis zu fünf Versuche.
create table public.streetfood_ausgang (
  id bigint generated always as identity primary key,
  auftrag text references public.streetfood_auftraege on delete cascade,
  art text not null check (art in ('neu', 'erinnerung', 'warnung', 'problem', 'aktualisieren', 'mailcode')),
  kanal text not null check (kanal in ('telegram', 'mail')),
  ziel text not null,
  inhalt text,
  versuche int not null default 0,
  ab timestamptz not null default now()
);
create index streetfood_ausgang_auftrag on public.streetfood_ausgang (auftrag);

alter table public.streetfood_bot enable row level security;
alter table public.streetfood_kanaele enable row level security;
alter table public.streetfood_chats enable row level security;
alter table public.streetfood_startcodes enable row level security;
alter table public.streetfood_auftraege enable row level security;
alter table public.streetfood_nachrichten enable row level security;
alter table public.streetfood_ausgang enable row level security;
revoke all on public.streetfood_bot, public.streetfood_kanaele, public.streetfood_chats, public.streetfood_startcodes,
  public.streetfood_auftraege, public.streetfood_nachrichten, public.streetfood_ausgang from anon, authenticated;

-- Widerruf: Mit der Verbindung oder Adresse verschwindet auch, was dafür noch in der Warteschlange liegt.
create function public.streetfood_chat_weg() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.streetfood_ausgang g where g.kanal = 'telegram' and g.ziel = old.chat::text
    and case when old.stand = '_leitung' then g.art in ('warnung', 'problem')
      else g.art not in ('warnung', 'problem') and exists (select 1 from public.streetfood_auftraege a where a.id = g.auftrag and a.stand = old.stand) end;
  delete from public.streetfood_nachrichten n using public.streetfood_auftraege a where a.id = n.auftrag and a.stand = old.stand and n.chat = old.chat;
  return null;
end $$;
create trigger streetfood_chat_weg after delete on public.streetfood_chats for each row execute function public.streetfood_chat_weg();

create function public.streetfood_mail_weg() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.mail is not distinct from old.mail and (new.mail_an or not old.mail_an) then return null; end if;
  delete from public.streetfood_ausgang g where g.kanal = 'mail' and g.ziel = old.mail
    and (g.auftrag is null or exists (select 1 from public.streetfood_auftraege a where a.id = g.auftrag and a.stand = old.stand));
  return null;
end $$;
create trigger streetfood_mail_weg after update or delete on public.streetfood_kanaele for each row execute function public.streetfood_mail_weg();

-- Weckt die Function. Sie arbeitet nur die Warteschlange ab, deshalb braucht der Aufruf kein Geheimnis.
create function public.streetfood_anstossen() returns void
language sql set search_path = '' as $$
  select net.http_post(url := 'https://jrnkmbkiewbkfcpneirx.supabase.co/functions/v1/streetfood-bot', body := '{}'::jsonb)
$$;

create function public.streetfood_einreihen(p_auftrag text, p_art text) returns void
language plpgsql set search_path = '' as $$
declare s text; tg boolean;
begin
  select stand into s from public.streetfood_auftraege where id = p_auftrag;
  if p_art in ('warnung', 'problem') then
    insert into public.streetfood_ausgang (auftrag, art, kanal, ziel)
      select p_auftrag, p_art, 'telegram', chat::text from public.streetfood_chats where stand = '_leitung';
    return;
  end if;
  insert into public.streetfood_ausgang (auftrag, art, kanal, ziel)
    select p_auftrag, p_art, 'telegram', c.chat::text from public.streetfood_chats c
    where c.stand = s and coalesce((select telegram_an from public.streetfood_kanaele where stand = s), true);
  tg := found;
  -- Die Kopie kommt einmal. Erinnert wird per E-Mail nur, wenn es keinen anderen Weg gibt.
  if p_art = 'neu' or not tg then
    insert into public.streetfood_ausgang (auftrag, art, kanal, ziel)
      select p_auftrag, p_art, 'mail', mail from public.streetfood_kanaele where stand = s and mail_an and mail_ok;
  end if;
end $$;

-- Einstieg für ein späteres Bestellsystem. Nicht vom Browser aus aufrufbar.
create function public.streetfood_auftrag_neu(p_stand text, p_abholung text, p_positionen jsonb, p_test boolean default false) returns text
language plpgsql set search_path = '' as $$
declare n text;
begin
  insert into public.streetfood_auftraege (stand, abholung, positionen, test) values (p_stand, p_abholung, p_positionen, p_test) returning id into n;
  perform public.streetfood_einreihen(n, 'neu');
  perform public.streetfood_anstossen();
  return n;
end $$;

create function public.streetfood_antwort(p_auftrag text, p_stand text, p_status text) returns boolean
language plpgsql set search_path = '' as $$
begin
  if p_status is null or p_status not in ('angenommen', 'problem') then return false; end if;
  update public.streetfood_auftraege set status = p_status, beantwortet = now()
    where id = p_auftrag and stand = p_stand and status <> p_status;
  if not found then return exists (select 1 from public.streetfood_auftraege where id = p_auftrag and stand = p_stand); end if;
  insert into public.streetfood_ausgang (auftrag, art, kanal, ziel, inhalt)
    select auftrag, 'aktualisieren', 'telegram', chat::text, nachricht::text from public.streetfood_nachrichten where auftrag = p_auftrag;
  if p_status = 'problem' then perform public.streetfood_einreihen(p_auftrag, 'problem'); end if;
  return true;
end $$;

-- ---------- Stand-Zugang (Browser) ----------

create function public.streetfood_stand_von(p_code text) returns text
language sql stable set search_path = '' as $$
  select w from public.streetfood_wer(p_code) w where w not like '\_%'
$$;

create function public.streetfood_kanaele_laden(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('bot', b.name, 'mailMoeglich', b.mail and s.stand <> 'demo-stand',
    'telegramAn', coalesce(k.telegram_an, true), 'chats', (select count(*) from public.streetfood_chats c where c.stand = s.stand),
    'mail', k.mail, 'mailAn', coalesce(k.mail_an, false), 'mailOk', coalesce(k.mail_ok, false),
    'auftraege', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'abholung', a.abholung, 'positionen', a.positionen, 'test', a.test,
        'status', a.status, 'angelegt', a.angelegt) order by a.angelegt desc)
      from (select * from public.streetfood_auftraege where stand = s.stand order by angelegt desc limit 20) a), '[]'::jsonb))
  from (select public.streetfood_stand_von(p_code) as stand) s cross join public.streetfood_bot b
  left join public.streetfood_kanaele k on k.stand = s.stand
  where s.stand is not null
$$;

create function public.streetfood_kanaele_waehlen(p_code text, p_telegram boolean, p_mail boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_stand_von(p_code);
begin
  if s is null or p_telegram is null or p_mail is null then return false; end if;
  insert into public.streetfood_kanaele as k (stand, telegram_an, mail_an) values (s, p_telegram, false)
    on conflict (stand) do update set telegram_an = p_telegram, mail_an = p_mail and k.mail_ok, geaendert = now();
  return true;
end $$;

-- Einmal-Code für den Link t.me/<bot>?start=<code>, 15 Minuten gültig.
create function public.streetfood_telegram_link(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_stand_von(p_code); c text := replace(gen_random_uuid()::text, '-', '');
begin
  if s is null then return null; end if;
  delete from public.streetfood_startcodes where bis < now();
  if (select count(*) from public.streetfood_startcodes where stand = s) >= 20 then return null; end if;
  insert into public.streetfood_startcodes values (public.streetfood_hash(c), s, now() + interval '15 minutes');
  return c;
end $$;

create function public.streetfood_telegram_trennen(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_stand_von(p_code);
begin
  if s is null then return false; end if;
  delete from public.streetfood_chats where stand = s;
  delete from public.streetfood_startcodes where stand = s;
  return true;
end $$;

-- Adresse hinterlegen: schickt einen sechsstelligen Code dorthin. Leer = Adresse löschen. Antwort: ok, warten, ungueltig oder nein.
-- Der Demo-Stand darf das nicht, sonst könnte jeder Gast der Seite Mails an fremde Adressen auslösen.
create function public.streetfood_mail_setzen(p_code text, p_mail text) returns text
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_stand_von(p_code); k public.streetfood_kanaele;
  c text := lpad((('x' || substr(public.streetfood_hash(gen_random_uuid()::text), 1, 7))::bit(28)::int % 1000000)::text, 6, '0');
begin
  if s is null or s = 'demo-stand' then return 'nein'; end if;
  insert into public.streetfood_kanaele (stand) values (s) on conflict do nothing;
  select * into k from public.streetfood_kanaele where stand = s for update;
  if coalesce(p_mail, '') = '' then
    update public.streetfood_kanaele set mail = null, mail_an = false, mail_ok = false, mail_code = null, geaendert = now() where stand = s;
    return 'ok';
  end if;
  if not (select mail from public.streetfood_bot) then return 'nein'; end if;
  if length(p_mail) > 200 or p_mail !~ '^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$' then return 'ungueltig'; end if;
  if k.mail_gesendet > now() - interval '1 minute' or (k.mail_gesendet > now() - interval '1 day' and k.mail_zahl >= 5) then return 'warten'; end if;
  update public.streetfood_kanaele set mail = p_mail, mail_an = false, mail_ok = false, mail_code = public.streetfood_hash(c), mail_versuche = 0,
    mail_zahl = case when mail_gesendet > now() - interval '1 day' then mail_zahl + 1 else 1 end, mail_gesendet = now(), geaendert = now() where stand = s;
  insert into public.streetfood_ausgang (art, kanal, ziel, inhalt) values ('mailcode', 'mail', p_mail, c);
  perform public.streetfood_anstossen();
  return 'ok';
end $$;

create function public.streetfood_mail_bestaetigen(p_code text, p_zahl text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_stand_von(p_code);
begin
  update public.streetfood_kanaele set mail_versuche = mail_versuche + 1 where stand = s and mail_code is not null;
  update public.streetfood_kanaele set mail_ok = true, mail_an = true, mail_code = null, geaendert = now()
    where stand = s and mail_code = public.streetfood_hash(p_zahl) and mail_versuche <= 5 and mail_gesendet > now() - interval '1 hour';
  return found;
end $$;

-- Testbestellung mit erfundenen Gerichten. Antwort: ok, warten, kein-weg oder nein.
create function public.streetfood_stand_test(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare s text := public.streetfood_stand_von(p_code);
begin
  if s is null then return 'nein'; end if;
  insert into public.streetfood_kanaele (stand) values (s) on conflict do nothing;
  if not exists (select 1 from public.streetfood_kanaele k where k.stand = s
    and ((k.mail_an and k.mail_ok) or (k.telegram_an and exists (select 1 from public.streetfood_chats c where c.stand = s)))) then return 'kein-weg'; end if;
  update public.streetfood_kanaele set test = now() where stand = s and (test is null or test < now() - interval '30 seconds');
  if not found then return 'warten'; end if;
  perform public.streetfood_auftrag_neu(s, to_char(now() at time zone 'Europe/Berlin' + interval '30 minutes', 'HH24:MI'),
    '[{"nummer":27,"gerichte":[{"name":"Testgericht A","anzahl":2},{"name":"Testgericht B","anzahl":1}]},
      {"nummer":28,"gerichte":[{"name":"Testgericht A","anzahl":1}]},
      {"nummer":31,"gerichte":[{"name":"Testgericht B","anzahl":3}]}]'::jsonb, true);
  return 'ok';
end $$;

create function public.streetfood_stand_antwort(p_code text, p_auftrag text, p_status text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare r boolean := public.streetfood_antwort(p_auftrag, public.streetfood_stand_von(p_code), p_status);
begin
  if r then perform public.streetfood_anstossen(); end if;
  return coalesce(r, false);
end $$;

-- ---------- Nur für die Function streetfood-bot (service_role) ----------

create function public.streetfood_bot_eingerichtet(p_name text, p_mail boolean) returns void
language sql security definer set search_path = '' as $$ update public.streetfood_bot set name = p_name, mail = p_mail where einzig $$;

-- Holt fällige Nachrichten ab. Wer abholt, hat sie für sich, bis der nächste Versuch fällig wird.
create function public.streetfood_bot_holen() returns jsonb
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
      'auftrag', case when a.id is not null then to_jsonb(a) end) order by h.id)
    into r from h left join public.streetfood_auftraege a on a.id = h.auftrag;
  return coalesce(r, '[]'::jsonb);
end $$;

-- p_ergebnis: ok, weg (Chat hat den Bot blockiert) oder nie (Versand aussichtslos). Ohne Meldung folgt ein neuer Versuch.
create function public.streetfood_bot_fertig(p_id bigint, p_ergebnis text, p_nachricht bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.streetfood_ausgang;
begin
  delete from public.streetfood_ausgang where id = p_id returning * into g;
  if not found or g.kanal <> 'telegram' then return; end if;
  if p_ergebnis = 'weg' then delete from public.streetfood_chats where chat = g.ziel::bigint; end if;
  if p_ergebnis = 'ok' and p_nachricht is not null and g.art in ('neu', 'erinnerung') then
    -- Nur solange der Chat verbunden ist, er könnte während des Versands getrennt worden sein.
    insert into public.streetfood_nachrichten select g.auftrag, c.chat, p_nachricht
      from public.streetfood_chats c join public.streetfood_auftraege a on a.id = g.auftrag and a.stand = c.stand
      where c.chat = g.ziel::bigint on conflict do nothing;
  end if;
end $$;

create function public.streetfood_bot_verbinden(p_start text, p_chat bigint, p_sprache text) returns text
language plpgsql security definer set search_path = '' as $$
declare s text;
begin
  delete from public.streetfood_startcodes where hash = public.streetfood_hash(p_start) and bis > now() returning stand into s;
  if s is null then return null; end if;
  if (select count(*) from public.streetfood_chats where stand = s) >= 10 then return 'voll'; end if;
  insert into public.streetfood_chats (chat, stand, sprache) values (p_chat, s, p_sprache)
    on conflict (chat, stand) do update set sprache = excluded.sprache, angelegt = now();
  return s;
end $$;

create function public.streetfood_bot_trennen(p_chat bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin delete from public.streetfood_chats where chat = p_chat; return found; end $$;

-- Antwort per Knopf. null, wenn es die Bestellung nicht mehr gibt oder der Chat nicht zum Stand gehört.
create function public.streetfood_bot_antwort(p_chat bigint, p_auftrag text, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.streetfood_auftraege;
begin
  select x.* into a from public.streetfood_auftraege x join public.streetfood_chats c on c.stand = x.stand and c.chat = p_chat where x.id = p_auftrag;
  if not found or not public.streetfood_antwort(a.id, a.stand, p_status) then return null; end if;
  return (select to_jsonb(x) from public.streetfood_auftraege x where x.id = a.id);
end $$;

-- ---------- Jede Minute: erinnern, warnen, Liegengebliebenes verschicken, aufräumen ----------

create function public.streetfood_takt() returns void
language plpgsql set search_path = '' as $$
declare i text;
begin
  for i in update public.streetfood_auftraege set erinnert = now()
    where status = 'offen' and erinnert is null and angelegt < now() - interval '5 minutes' returning id
  loop perform public.streetfood_einreihen(i, 'erinnerung'); end loop;
  for i in update public.streetfood_auftraege set gewarnt = now()
    where status = 'offen' and gewarnt is null and erinnert < now() - interval '5 minutes' returning id
  loop perform public.streetfood_einreihen(i, 'warnung'); end loop;
  delete from public.streetfood_auftraege where angelegt < now() - interval '2 days';
  delete from public.streetfood_startcodes where bis < now();
  -- Wie alles am Demo-Stand gilt auch die Verbindung nur 24 Stunden.
  delete from public.streetfood_chats where stand = 'demo-stand' and angelegt < now() - interval '24 hours';
  update public.streetfood_kanaele set mail = null, mail_code = null where mail is not null and not mail_ok and mail_gesendet < now() - interval '1 day';
  delete from public.streetfood_ausgang where versuche >= 5 and ab < now();
  if exists (select 1 from public.streetfood_ausgang where ab <= now()) then perform public.streetfood_anstossen(); end if;
end $$;

-- Neue Funktionen sind in Supabase zunächst für alle aufrufbar: erst alles sperren, dann gezielt freigeben.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'streetfood_chat_weg', 'streetfood_mail_weg', 'streetfood_anstossen', 'streetfood_einreihen', 'streetfood_auftrag_neu', 'streetfood_antwort', 'streetfood_stand_von', 'streetfood_kanaele_laden',
    'streetfood_kanaele_waehlen', 'streetfood_telegram_link', 'streetfood_telegram_trennen', 'streetfood_mail_setzen', 'streetfood_mail_bestaetigen',
    'streetfood_stand_test', 'streetfood_stand_antwort', 'streetfood_bot_eingerichtet', 'streetfood_bot_holen', 'streetfood_bot_fertig',
    'streetfood_bot_verbinden', 'streetfood_bot_trennen', 'streetfood_bot_antwort', 'streetfood_takt')
  loop execute format('revoke execute on function %s from public, anon, authenticated, service_role', f); end loop;
end $$;
grant execute on function public.streetfood_kanaele_laden(text), public.streetfood_kanaele_waehlen(text, boolean, boolean),
  public.streetfood_telegram_link(text), public.streetfood_telegram_trennen(text), public.streetfood_mail_setzen(text, text),
  public.streetfood_mail_bestaetigen(text, text), public.streetfood_stand_test(text), public.streetfood_stand_antwort(text, text, text) to anon;
grant execute on function public.streetfood_bot_eingerichtet(text, boolean), public.streetfood_bot_holen(), public.streetfood_bot_fertig(bigint, text, bigint),
  public.streetfood_bot_verbinden(text, bigint, text), public.streetfood_bot_trennen(bigint), public.streetfood_bot_antwort(bigint, text, text) to service_role;

select cron.schedule('streetfood-takt', '* * * * *', 'select public.streetfood_takt()');
