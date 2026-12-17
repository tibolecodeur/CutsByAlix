-- =============================================================================
-- Comptes clients (décision de Thibault du 2026-12-17, ADR 0016).
--
-- Le client se connecte SANS mot de passe : il reçoit un code à 6 chiffres par e-mail
-- (Supabase Auth, OTP). Le compte est OBLIGATOIRE pour réserver. Alix voit une fiche et
-- l'historique de chaque client. Un compte est supprimé 2 ans après son dernier RDV, ou à tout
-- moment par le client.
--
--   1. private.settings() : + account_retention (2 ans), + incomplete_account_retention (7 j).
--   2. private.is_admin() : il faut AUSSI une session ouverte par MOT DE PASSE (claim `amr`).
--      Une session ouverte par code e-mail n'est jamais admin, et le compte admin ne sert pas
--      de compte client. LIMITE (revue sécurité) : qui contrôle la boîte mail d'Alix peut
--      toujours changer le mot de passe (comme « mot de passe oublié » avant cette migration),
--      puis se connecter par mot de passe. Seule une double authentification (TOTP, `aal2`)
--      l'empêcherait : reportée à une consigne à part (décision du 2026-12-17, ADR 0016).
--   3. public.customers : profil du client (prénom, nom, téléphone facultatif). L'e-mail reste
--      dans auth.users. RLS activée, AUCUN droit direct : tout passe par des fonctions.
--   4. public.bookings.customer_id : le compte qui a réservé (supprimé avec le compte).
--   5. Fonctions du client (authenticated uniquement, identité = auth.uid()) : profil,
--      réserver, mes RDV, annuler, supprimer mon compte.
--   6. public.create_booking (réservation anonyme) : plus exécutable par personne.
--   7. Fonctions admin : liste des clients, fiche + historique.
--   8. Purge : RDV sans compte à 8 mois (inchangé) ; comptes après 2 ans sans RDV ; comptes
--      jamais complétés (code demandé, profil jamais rempli) après 7 jours.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Règles métier : valeurs reprises de 20261125100000_plafond_global_reservations.sql,
--    + deux durées de conservation des comptes. Drop + create (nouvelle signature) : les
--    fonctions la relisent par son nom, aucune dépendance au sens de pg_depend.
-- -----------------------------------------------------------------------------
drop function private.settings();
create function private.settings()
returns table (
  slot_step interval,                   -- pas de la grille de créneaux
  min_notice interval,                  -- délai minimum entre maintenant et le début du RDV
  max_advance interval,                 -- horizon maximum de réservation
  cancel_notice interval,               -- annulation client possible jusqu'à X avant le RDV
  max_future_bookings integer,          -- RDV futurs max par téléphone, e-mail ou compte
  data_retention interval,              -- RDV SANS compte : conservés X après leur fin
  gallery_max_items integer,            -- photos max dans la galerie (publiées ou non)
  request_replay_window interval,       -- rejeu d'une réservation (même clé) accepté pendant X
  push_max_devices integer,             -- appareils abonnés aux notifications, par admin
  push_max_per_hour integer,            -- notifications envoyées au plus par heure
  max_bookings_per_hour integer,        -- réservations créées au plus par heure, tout le site
  max_bookings_per_day integer,         -- réservations créées au plus par 24 h, tout le site
  account_retention interval,           -- compte supprimé X après la fin de son dernier RDV
  incomplete_account_retention interval -- compte sans profil (jamais complété) supprimé après X
)
language sql
stable
set search_path = ''
as $$
  select
    interval '70 minutes',
    interval '2 hours',
    interval '28 days',
    interval '24 hours',
    2,
    interval '8 months',
    60,
    interval '30 minutes',
    5,
    10,
    6,
    20,
    interval '2 years',
    interval '7 days';
$$;
revoke all on function private.settings() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Admin = listé dans public.admins ET connecté par mot de passe. Le claim `amr` du jeton
--    (Supabase Auth) liste les méthodes d'authentification de la session : il est conservé
--    au rafraîchissement du jeton. Une session ouverte par code e-mail (« otp ») n'est donc
--    jamais admin, même pour l'adresse d'Alix (voir la LIMITE en tête de fichier). Même
--    signature : les politiques RLS et les fonctions qui l'appellent n'ont pas à changer.
-- -----------------------------------------------------------------------------
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1 from public.admins a where a.user_id = (select auth.uid())
         )
     and coalesce((select auth.jwt()) -> 'amr', '[]'::jsonb)
         @> '[{"method": "password"}]'::jsonb;
$$;
revoke all on function private.is_admin() from public, anon, authenticated;
grant execute on function private.is_admin() to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Profil client. Mêmes règles que les colonnes de bookings (prénom, nom, téléphone).
-- -----------------------------------------------------------------------------
create table public.customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null
    check (char_length(first_name) between 1 and 50
           and private.is_safe_text(first_name) and first_name !~ '='),
  last_name text not null
    check (char_length(last_name) between 1 and 50
           and private.is_safe_text(last_name) and last_name !~ '='),
  phone text
    check (phone is null
           or (phone ~ '^(0[1-9][0-9]{8}|\+[1-9][0-9]{7,14})$' and phone !~ '^\+33')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.customers enable row level security;
revoke all on table public.customers from public, anon, authenticated;
-- Aucun droit direct : personne ne lit ni n'écrit la table par l'API. Les fonctions
-- security definer ci-dessous sont les seules portes d'entrée. La politique restrictive
-- « tout refuser » l'écrit noir sur blanc (et protège si un GRANT était ajouté par erreur).
create policy customers_no_direct_access on public.customers
  as restrictive
  for all to anon, authenticated
  using (false)
  with check (false);

-- -----------------------------------------------------------------------------
-- 4. Lien réservation → compte. Supprimer le compte supprime son historique (droit à
--    l'effacement) ; aucun RDV à venir ne peut exister à ce moment (delete_my_account).
-- -----------------------------------------------------------------------------
alter table public.bookings
  add column customer_id uuid references public.customers (user_id) on delete cascade;
create index bookings_customer_id_idx on public.bookings (customer_id);

-- -----------------------------------------------------------------------------
-- 5. Fonctions du client.
-- -----------------------------------------------------------------------------

-- Téléphone normalisé comme dans private.create_booking_at : une seule écriture par numéro.
-- Renvoie null si vide. La validité est vérifiée par l'appelant (contrainte de la table).
create function private.normalize_phone(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
           regexp_replace(
             nullif(regexp_replace(coalesce(p_phone, ''), '[[:space:].()/-]', '', 'g'), ''),
             '^00', '+'),
           '^\+33([1-9][0-9]{8})$', '0\1');
$$;
revoke all on function private.normalize_phone(text) from public, anon, authenticated;

-- E-mail CONFIRMÉ du compte (après un code vérifié, Supabase marque l'adresse confirmée).
create function private.account_email(p_user_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select lower(u.email)
    from auth.users u
   where u.id = p_user_id
     and u.email is not null
     and u.email_confirmed_at is not null;
$$;
revoke all on function private.account_email(uuid) from public, anon, authenticated;

-- Utilisateur connecté, ou erreur. Une session admin (mot de passe) n'est PAS un client :
-- Alix ne réserve pas avec son compte admin (gestion depuis l'admin, consigne 19).
create function private.require_customer_session()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or private.account_email(v_uid) is null
     or exists (select 1 from public.admins a where a.user_id = v_uid)
  then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  return v_uid;
end;
$$;
revoke all on function private.require_customer_session() from public, anon, authenticated;

-- 5a. Profil : lecture. 0 ligne = profil pas encore rempli (première connexion).
create function public.get_my_profile()
returns table (first_name text, last_name text, phone text, email text)
language plpgsql
volatile  -- pas « stable » : PostgREST accepterait un GET (réponse mise en cache)
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer_session();
begin
  return query
    select c.first_name, c.last_name, c.phone, private.account_email(v_uid)
      from public.customers c
     where c.user_id = v_uid;
end;
$$;
revoke all on function public.get_my_profile() from public, anon, authenticated;
grant execute on function public.get_my_profile() to authenticated;

-- 5b. Profil : création ou modification. Les RDV déjà pris gardent la copie faite à la
--     réservation (comme avant) ; les suivants prennent le nouveau profil.
create function public.save_my_profile(
  p_first_name text,
  p_last_name text,
  p_phone text default null
)
returns table (first_name text, last_name text, phone text, email text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := private.require_customer_session();
  v_first text;
  v_last text;
  v_phone text;
begin
  if char_length(p_first_name) > 200 or char_length(p_last_name) > 200
     or char_length(p_phone) > 40
  then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  v_first := btrim(p_first_name);
  v_last := btrim(p_last_name);
  v_phone := private.normalize_phone(p_phone);

  begin
    insert into public.customers (user_id, first_name, last_name, phone)
    values (v_uid, v_first, v_last, v_phone)
    on conflict (user_id) do update
      set first_name = excluded.first_name,
          last_name = excluded.last_name,
          phone = excluded.phone,
          updated_at = now();
  exception
    when check_violation or not_null_violation then
      raise exception 'invalid_input' using errcode = 'P0001';
  end;

  return query select * from public.get_my_profile();
end;
$$;
revoke all on function public.save_my_profile(text, text, text) from public, anon, authenticated;
grant execute on function public.save_my_profile(text, text, text) to authenticated;

-- 5c. Réserver avec son compte. Toute la logique de réservation reste dans
--     private.create_booking_at (règles, verrou, créneau, limites, plafond global, rejeu) :
--     on lui passe l'identité du profil, puis on rattache le RDV au compte.
create function private.create_my_booking_at(
  p_now timestamptz,
  p_user_id uuid,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_location_id uuid,
  p_website text,
  p_request_id uuid
)
returns table (
  starts_at timestamptz,
  ends_at timestamptz,
  service_name text,
  location_label text,
  cancel_token uuid
)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_customer public.customers%rowtype;
  v_email text;
  v_cfg record;
  v_count integer;
  v_result record;
  v_linked integer;
begin
  if p_now is null or p_user_id is null then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  select * into v_customer from public.customers c where c.user_id = p_user_id;
  v_email := private.account_email(p_user_id);
  if v_customer.user_id is null or v_email is null then
    raise exception 'profile_required' using errcode = 'P0001';
  end if;

  -- Même verrou global que create_booking_at (réentrant) : deux réservations du même compte
  -- passent l'une après l'autre, la limite par compte ne peut pas être dépassée.
  perform pg_advisory_xact_lock(hashtextextended('booking:slots', 0));

  -- Limite de RDV futurs PAR COMPTE (en plus de celle par téléphone / e-mail). Un rejeu
  -- (même clé déjà enregistrée) n'est pas un nouveau RDV : il ne compte pas.
  if p_request_id is null or not exists (
       select 1 from public.bookings b
        where b.request_key_hash = sha256(convert_to(p_request_id::text, 'UTF8'))
     )
  then
    select * into v_cfg from private.settings();
    select count(*) into v_count
      from public.bookings b
     where b.customer_id = p_user_id
       and b.status = 'confirmed'
       and b.starts_at > p_now;
    if v_count >= v_cfg.max_future_bookings then
      raise exception 'limit_reached' using errcode = 'P0001';
    end if;
  end if;

  select * into v_result
    from private.create_booking_at(
           p_now, p_service_id, p_starts_at, p_location_id,
           v_customer.first_name, v_customer.last_name, v_customer.phone, v_email,
           p_website, p_request_id
         );

  -- Rattachement au compte. Un RDV déjà rattaché à un AUTRE compte (rejeu impossible en
  -- pratique : la clé et l'e-mail devraient correspondre) est refusé sans rien révéler.
  update public.bookings b
     set customer_id = p_user_id
   where b.cancel_token = v_result.cancel_token
     and (b.customer_id is null or b.customer_id = p_user_id);
  get diagnostics v_linked = row_count;
  if v_linked <> 1 then
    raise exception 'request_conflict' using errcode = 'P0001';
  end if;

  return query
    select v_result.starts_at, v_result.ends_at, v_result.service_name,
           v_result.location_label, v_result.cancel_token;
end;
$$;
revoke all on function private.create_my_booking_at(
  timestamptz, uuid, uuid, timestamptz, uuid, text, uuid)
  from public, anon, authenticated;

create function public.create_my_booking(
  p_service_id uuid,
  p_starts_at timestamptz,
  p_location_id uuid,
  p_website text default null,
  p_request_id uuid default null
)
returns table (
  starts_at timestamptz,
  ends_at timestamptz,
  service_name text,
  location_label text,
  cancel_token uuid
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer_session();
begin
  return query
    select * from private.create_my_booking_at(
      now(), v_uid, p_service_id, p_starts_at, p_location_id, p_website, p_request_id);
end;
$$;
revoke all on function public.create_my_booking(uuid, timestamptz, uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.create_my_booking(uuid, timestamptz, uuid, text, uuid)
  to authenticated;

-- 5d. Mes RDV (à venir et passés), sans jeton d'annulation : l'annulation depuis le compte
--     passe par l'id, vérifié contre auth.uid().
create function private.list_my_bookings_at(p_now timestamptz, p_user_id uuid)
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  service_name text,
  location_label text,
  status text,
  cancelled_by text,
  can_cancel boolean
)
language sql
stable
set search_path = ''
as $$
  select b.id, b.starts_at, b.ends_at, s.name, l.public_label, b.status, b.cancelled_by,
         (b.status = 'confirmed' and p_now <= b.starts_at - cfg.cancel_notice)
    from public.bookings b
    join public.services s on s.id = b.service_id
    join public.locations l on l.id = b.location_id
   cross join private.settings() cfg
   where p_now is not null
     and p_user_id is not null
     and b.customer_id = p_user_id
   order by b.starts_at desc
   limit 200;
$$;
revoke all on function private.list_my_bookings_at(timestamptz, uuid)
  from public, anon, authenticated;

create function public.list_my_bookings()
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  service_name text,
  location_label text,
  status text,
  cancelled_by text,
  can_cancel boolean
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer_session();
begin
  return query select * from private.list_my_bookings_at(now(), v_uid);
end;
$$;
revoke all on function public.list_my_bookings() from public, anon, authenticated;
grant execute on function public.list_my_bookings() to authenticated;

-- 5e. Annuler un de SES RDV. Mêmes règles que le lien (private.cancel_booking_at : 24 h,
--     cancelled_by = 'client', notification d'Alix). Un id qui n'est pas à lui = false, comme
--     un id inconnu : on ne révèle rien.
create function private.cancel_my_booking_at(p_now timestamptz, p_user_id uuid, p_id uuid)
returns boolean
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_token uuid;
begin
  if p_now is null or p_user_id is null or p_id is null then
    return false;
  end if;
  select b.cancel_token into v_token
    from public.bookings b
   where b.id = p_id and b.customer_id = p_user_id;
  if not found then
    return false;
  end if;
  return private.cancel_booking_at(p_now, v_token);
end;
$$;
revoke all on function private.cancel_my_booking_at(timestamptz, uuid, uuid)
  from public, anon, authenticated;

create function public.cancel_my_booking(p_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer_session();
begin
  return private.cancel_my_booking_at(now(), v_uid, p_id);
end;
$$;
revoke all on function public.cancel_my_booking(uuid) from public, anon, authenticated;
grant execute on function public.cancel_my_booking(uuid) to authenticated;

-- 5f. Supprimer son compte (droit à l'effacement). Refusé tant qu'un RDV confirmé n'est pas
--     terminé : Alix l'attend, le client doit d'abord l'annuler (ou le laisser passer).
--     Supprime la ligne auth.users : profil et historique suivent (on delete cascade).
--     Accepte aussi un compte sans profil (jamais complété).
create function private.delete_my_account_at(p_now timestamptz, p_user_id uuid)
returns boolean
language plpgsql
volatile
set search_path = ''
as $$
begin
  if p_now is null or p_user_id is null
     or exists (select 1 from public.admins a where a.user_id = p_user_id)
  then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.bookings b
     where b.customer_id = p_user_id and b.status = 'confirmed' and b.ends_at > p_now
  ) then
    raise exception 'upcoming_booking' using errcode = 'P0001';
  end if;
  delete from auth.users u where u.id = p_user_id;
  return found;
end;
$$;
revoke all on function private.delete_my_account_at(timestamptz, uuid)
  from public, anon, authenticated;

create function public.delete_my_account()
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  -- Pas require_customer_session : un compte au profil jamais rempli peut aussi se supprimer.
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  return private.delete_my_account_at(now(), v_uid);
end;
$$;
revoke all on function public.delete_my_account() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Compte obligatoire : la réservation anonyme n'est plus exécutable. Les créneaux et les
--    jours disponibles restent publics (anon) ; le lien d'annulation (get_booking,
--    cancel_booking) aussi, pour les liens déjà donnés et ceux de l'écran de confirmation.
-- -----------------------------------------------------------------------------
revoke all on function public.create_booking(
  uuid, timestamptz, uuid, text, text, text, text, text, uuid)
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. Fonctions admin. Fiche = données du profil et de auth.users (e-mail) + comptes du
--    nombre de RDV. Aucun cancel_token.
-- -----------------------------------------------------------------------------
create function private.admin_list_customers_at(p_now timestamptz)
returns table (
  id uuid,
  first_name text,
  last_name text,
  email text,
  phone text,
  created_at timestamptz,
  past_count integer,
  upcoming_count integer,
  cancelled_count integer,
  last_booking_at timestamptz
)
language sql
stable
set search_path = ''
as $$
  select c.user_id, c.first_name, c.last_name, private.account_email(c.user_id), c.phone,
         c.created_at,
         count(*) filter (where b.status = 'confirmed' and b.ends_at <= p_now)::integer,
         count(*) filter (where b.status = 'confirmed' and b.ends_at > p_now)::integer,
         count(*) filter (where b.status = 'cancelled')::integer,
         max(b.starts_at) filter (where b.status = 'confirmed' and b.ends_at <= p_now)
    from public.customers c
    left join public.bookings b on b.customer_id = c.user_id
   where p_now is not null
   group by c.user_id
   order by c.last_name, c.first_name
   limit 1000;
$$;
revoke all on function private.admin_list_customers_at(timestamptz)
  from public, anon, authenticated;

create function public.admin_list_customers()
returns table (
  id uuid,
  first_name text,
  last_name text,
  email text,
  phone text,
  created_at timestamptz,
  past_count integer,
  upcoming_count integer,
  cancelled_count integer,
  last_booking_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query select * from private.admin_list_customers_at(now());
end;
$$;
revoke all on function public.admin_list_customers() from public, anon, authenticated;
grant execute on function public.admin_list_customers() to authenticated;

-- Historique d'un client : tous ses RDV, du plus récent au plus ancien.
create function public.admin_get_customer_bookings(p_customer_id uuid)
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  service_name text,
  location_label text,
  status text,
  cancelled_by text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
    select b.id, b.starts_at, b.ends_at, s.name, l.public_label, b.status, b.cancelled_by
      from public.bookings b
      join public.services s on s.id = b.service_id
      join public.locations l on l.id = b.location_id
     where b.customer_id = p_customer_id
     order by b.starts_at desc
     limit 500;
end;
$$;
revoke all on function public.admin_get_customer_bookings(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_customer_bookings(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. Purge (même job pg_cron, même nom de fonction : 'select private.purge_expired_bookings()').
--    a. RDV SANS compte : 8 mois après leur fin (inchangé).
--    b. Comptes (jamais admin) dont aucun RDV ne s'est terminé depuis 2 ans, sans RDV à venir,
--       créés il y a plus de 2 ans : supprimés avec profil et historique (cascade).
--    c. Comptes sans profil (code demandé, profil jamais rempli) depuis plus de 7 jours.
--       ATTENTION : un compte admin créé à la main doit être ajouté à public.admins tout de
--       suite, sinon il est supprimé ici au bout de 7 jours (docs/DEPLOIEMENT.md).
--    Renvoie le nombre de RDV et de comptes supprimés (journal pg_cron).
-- -----------------------------------------------------------------------------
create or replace function private.purge_expired_bookings_at(p_now timestamptz)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_cfg record;
  v_bookings integer;
  v_accounts integer;
  v_incomplete integer;
begin
  if p_now is null then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  select * into v_cfg from private.settings();

  delete from public.bookings b
   where b.customer_id is null
     and b.ends_at < p_now - v_cfg.data_retention;
  get diagnostics v_bookings = row_count;

  delete from auth.users u
   using public.customers c
   where c.user_id = u.id
     and c.created_at < p_now - v_cfg.account_retention
     and not exists (select 1 from public.admins a where a.user_id = u.id)
     and not exists (
       select 1 from public.bookings b
        where b.customer_id = c.user_id
          and b.ends_at >= p_now - v_cfg.account_retention
     );
  get diagnostics v_accounts = row_count;

  delete from auth.users u
   where u.created_at < p_now - v_cfg.incomplete_account_retention
     and not exists (select 1 from public.customers c where c.user_id = u.id)
     and not exists (select 1 from public.admins a where a.user_id = u.id);
  get diagnostics v_incomplete = row_count;

  return v_bookings + v_accounts + v_incomplete;
end;
$$;
revoke all on function private.purge_expired_bookings_at(timestamptz)
  from public, anon, authenticated;
