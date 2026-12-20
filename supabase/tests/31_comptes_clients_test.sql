-- Comptes clients (ADR 0016) : droits, profil, réservation avec compte, mes RDV, annulation,
-- suppression du compte, fonctions admin, admin connecté par code ≠ admin, purge des comptes.
-- « Maintenant » est FIXE (mercredi 10 mars 2027, 10 h UTC) pour les fonctions privées.
begin;
create extension if not exists pgtap with schema extensions;
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
      join pg_depend d on d.objid = p.oid and d.classid = 'pg_proc'::regclass
      join pg_extension e on e.oid = d.refobjid and e.extname = 'pgtap'
  loop
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;

set local timezone = 'UTC';

select plan(55);

truncate public.bookings, public.availabilities, public.locations, public.services,
         public.gallery_items, public.admins, public.customers;

insert into public.services (id, name, duration_min, active) values
  ('10000000-0000-4000-8000-000000000001', 'Coupe', 60, true);
insert into public.locations (id, public_label, active) values
  ('20000000-0000-4000-8000-000000000001', 'Ville un', true);

-- Vendredi 12 mars 2027, 9 h – 13 h à Paris (8 h – 12 h UTC) : créneaux à 8 h, 9 h 10, 10 h 20.
-- Une dispo très ancienne pour les RDV de la purge.
insert into public.availabilities (location_id, starts_at, ends_at) values
  ('20000000-0000-4000-8000-000000000001', '2027-03-12 08:00 UTC', '2027-03-12 12:00 UTC'),
  ('20000000-0000-4000-8000-000000000001', '2024-01-10 08:00 UTC', '2024-01-10 18:00 UTC'),
  ('20000000-0000-4000-8000-000000000001', '2025-06-10 08:00 UTC', '2025-06-10 18:00 UTC');

create function pg_temp.now_fixed() returns timestamptz
language sql as $$ select timestamptz '2027-03-10 10:00 UTC' $$;

-- Comptes : A et B clients avec profil ; C confirmé sans profil ; U adresse non confirmée ;
-- D admin ; E et F anciens comptes (purge) ; G compte jamais complété depuis 10 jours.
insert into auth.users (id, email, email_confirmed_at, created_at) values
  ('40000000-0000-4000-8000-00000000000a', 'zoe@example.test', '2027-01-01', '2027-01-01'),
  ('40000000-0000-4000-8000-00000000000b', 'leo@example.test', '2027-01-01', '2027-01-01'),
  ('40000000-0000-4000-8000-00000000000c', 'Neo@Example.test', '2027-01-01', '2027-01-01'),
  ('40000000-0000-4000-8000-0000000000aa', 'pas-confirme@example.test', null, '2027-01-01'),
  ('40000000-0000-4000-8000-00000000000d', 'alix@example.test', '2026-01-01', '2020-01-01'),
  ('40000000-0000-4000-8000-00000000000e', 'ancien@example.test', '2023-01-01', '2023-01-01'),
  ('40000000-0000-4000-8000-00000000000f', 'fidele@example.test', '2023-01-01', '2023-01-01'),
  ('40000000-0000-4000-8000-000000000011', 'abandon@example.test', '2027-02-28', '2027-02-28');
insert into public.admins (user_id) values ('40000000-0000-4000-8000-00000000000d');
insert into public.customers (user_id, first_name, last_name, phone, created_at) values
  ('40000000-0000-4000-8000-00000000000a', 'Zoé', 'Martin', null, '2027-01-01'),
  ('40000000-0000-4000-8000-00000000000b', 'Léo', 'Durand', '0611111111', '2027-01-01'),
  ('40000000-0000-4000-8000-00000000000e', 'Ancien', 'Client', null, '2023-01-01'),
  ('40000000-0000-4000-8000-00000000000f', 'Fidele', 'Client', null, '2023-01-01');

-- Sessions simulées. `amr` : méthode de connexion de la session (Supabase Auth).
create function pg_temp.as_user(p_id text, p_method text) returns void
language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', p_id, 'role', 'authenticated',
    'amr', json_build_array(json_build_object('method', p_method, 'timestamp', 1)))::text, true);
$$;
grant execute on function pg_temp.as_user(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Droits : la table customers n'est lisible par personne ; réservation anonyme fermée.
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.customers'::regclass),
  'customers : RLS activée');
select ok(not has_table_privilege('anon', 'public.customers', 'select')
          and not has_table_privilege('authenticated', 'public.customers', 'select')
          and not has_table_privilege('authenticated', 'public.customers', 'insert')
          and not has_table_privilege('authenticated', 'public.customers', 'update'),
  'customers : aucun droit direct pour anon ni authenticated');
select ok(not has_function_privilege('anon',
            'public.create_booking(uuid, timestamptz, uuid, text, text, text, text, text, uuid)',
            'execute')
          and not has_function_privilege('authenticated',
            'public.create_booking(uuid, timestamptz, uuid, text, text, text, text, text, uuid)',
            'execute'),
  'compte obligatoire : plus personne ne réserve sans compte (create_booking)');
select ok(not has_function_privilege('anon', 'public.create_my_booking(uuid, timestamptz, uuid, text, uuid)', 'execute')
          and not has_function_privilege('anon', 'public.get_my_profile()', 'execute')
          and not has_function_privilege('anon', 'public.save_my_profile(text, text, text)', 'execute')
          and not has_function_privilege('anon', 'public.list_my_bookings()', 'execute')
          and not has_function_privilege('anon', 'public.cancel_my_booking(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.delete_my_account()', 'execute')
          and not has_function_privilege('anon', 'public.admin_list_customers()', 'execute')
          and not has_function_privilege('anon', 'public.admin_get_customer_bookings(uuid)', 'execute'),
  'anon n''exécute aucune fonction de compte');
select ok(has_function_privilege('authenticated', 'public.create_my_booking(uuid, timestamptz, uuid, text, uuid)', 'execute')
          and has_function_privilege('authenticated', 'public.delete_my_account()', 'execute'),
  'authenticated exécute les fonctions de compte');
select ok(not has_function_privilege('authenticated', 'private.create_my_booking_at(timestamptz, uuid, uuid, timestamptz, uuid, text, uuid)', 'execute')
          and not has_function_privilege('authenticated', 'private.delete_my_account_at(timestamptz, uuid)', 'execute')
          and not has_function_privilege('authenticated', 'private.purge_expired_bookings_at(timestamptz)', 'execute'),
  'les fonctions privées à date fixe ne sont exécutables par personne');
select ok(has_function_privilege('anon',
            'public.get_available_slots(uuid, date)', 'execute'),
  'les créneaux restent visibles sans compte');

-- ---------------------------------------------------------------------------
-- 2. Admin : listé ET connecté par mot de passe. Un code e-mail ne suffit pas.
-- ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('40000000-0000-4000-8000-00000000000d', 'password');
select ok(private.is_admin(), 'admin connecté par mot de passe : admin');
select pg_temp.as_user('40000000-0000-4000-8000-00000000000d', 'otp');
select ok(not private.is_admin(), 'admin connecté par code e-mail : PAS admin');
select throws_ok($$ select * from public.admin_list_customers() $$, '42501', 'forbidden',
  'admin connecté par code : liste des clients refusée');
select throws_ok($$ select * from public.save_my_profile('Alix', 'Admin') $$, 'P0001', 'not_signed_in',
  'admin connecté par code : pas de profil client');
select throws_ok($$ select public.delete_my_account() $$, 'P0001', 'invalid_input',
  'admin connecté par code : ne supprime pas le compte admin');
select set_config('request.jwt.claims', json_build_object(
  'sub', '40000000-0000-4000-8000-00000000000d', 'role', 'authenticated',
  'amr', json_build_array(json_build_object('method', 'otp', 'timestamp', 1),
                          json_build_object('method', 'password', 'timestamp', 2)))::text, true);
select ok(private.is_admin(), 'session admin avec code PUIS mot de passe : admin (le mot de passe a été saisi)');
select pg_temp.as_user('40000000-0000-4000-8000-00000000000a', 'otp');
select ok(not private.is_admin(), 'client : pas admin');
select throws_ok($$ select count(*) from public.bookings $$, '42501', null,
  'client : aucun droit direct sur les réservations');
select throws_ok($$ select count(*) from public.customers $$, '42501', null,
  'client : aucun droit direct sur les profils');
select throws_ok($$ select * from public.admin_get_customer_bookings('40000000-0000-4000-8000-00000000000a') $$,
  '42501', 'forbidden', 'client : historique admin refusé');
select throws_ok($$ select * from public.admin_list_bookings('upcoming') $$,
  '42501', 'forbidden', 'client : liste admin des RDV refusée');

-- ---------------------------------------------------------------------------
-- 3. Profil.
-- ---------------------------------------------------------------------------
select pg_temp.as_user('40000000-0000-4000-8000-00000000000c', 'otp');
select is((select count(*) from public.get_my_profile()), 0::bigint,
  'première connexion : pas encore de profil');
select results_eq(
  $$ select first_name, last_name, phone, email
       from public.save_my_profile('  Néo ', 'Petit', '+33 6 12 34 56 78') $$,
  $$ values ('Néo'::text, 'Petit'::text, '0612345678'::text, 'neo@example.test'::text) $$,
  'profil créé : espaces retirés, téléphone normalisé, e-mail du compte en minuscules');
select results_eq(
  $$ select first_name, phone from public.save_my_profile('Néo', 'Petit', '') $$,
  $$ values ('Néo'::text, null::text) $$,
  'profil modifié : téléphone retiré');
select throws_ok($$ select * from public.save_my_profile('', 'Petit') $$, 'P0001', 'invalid_input',
  'prénom vide refusé');
select throws_ok($$ select * from public.save_my_profile('<b>', 'Petit') $$, 'P0001', 'invalid_input',
  'prénom dangereux refusé');
select throws_ok($$ select * from public.save_my_profile('Néo', 'Petit', '12') $$, 'P0001', 'invalid_input',
  'téléphone invalide refusé');

select pg_temp.as_user('40000000-0000-4000-8000-0000000000aa', 'otp');
select throws_ok($$ select * from public.get_my_profile() $$, 'P0001', 'not_signed_in',
  'adresse non confirmée : pas de session client');
select pg_temp.as_user('40000000-0000-4000-8000-00000000000d', 'password');
select throws_ok($$ select * from public.create_my_booking(
    '10000000-0000-4000-8000-000000000001', '2027-03-12 08:00 UTC',
    '20000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_signed_in',
  'le compte admin ne réserve pas comme client');
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
select throws_ok($$ select * from public.list_my_bookings() $$, 'P0001', 'not_signed_in',
  'jeton sans utilisateur : refusé');
reset role;

-- ---------------------------------------------------------------------------
-- 4. Réserver avec son compte (horloge fixe).
-- ---------------------------------------------------------------------------
select throws_ok($$ select * from private.create_my_booking_at(pg_temp.now_fixed(),
    '40000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000001',
    '2027-03-12 08:00 UTC', '20000000-0000-4000-8000-000000000001', null, null) $$,
  'P0001', 'profile_required', 'sans profil : réservation refusée');

select lives_ok($$ select * from private.create_my_booking_at(pg_temp.now_fixed(),
    '40000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000001',
    '2027-03-12 08:00 UTC', '20000000-0000-4000-8000-000000000001', null,
    '50000000-0000-4000-8000-000000000001') $$,
  'client avec profil : réservation acceptée');
select results_eq(
  $$ select customer_id, first_name, last_name, phone, email from public.bookings
      where starts_at = '2027-03-12 08:00 UTC' $$,
  $$ values ('40000000-0000-4000-8000-00000000000a'::uuid, 'Zoé'::text, 'Martin'::text,
             null::text, 'zoe@example.test'::text) $$,
  'le RDV est rattaché au compte, identité copiée depuis le profil');
select throws_ok($$ select * from private.create_my_booking_at(pg_temp.now_fixed(),
    '40000000-0000-4000-8000-00000000000b', '10000000-0000-4000-8000-000000000001',
    '2027-03-12 08:00 UTC', '20000000-0000-4000-8000-000000000001', null, null) $$,
  'P0001', 'slot_unavailable', 'double réservation toujours impossible');
select throws_ok($$ select * from private.create_my_booking_at(pg_temp.now_fixed(),
    '40000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000001',
    '2027-03-12 09:10 UTC', '20000000-0000-4000-8000-000000000001', 'robot', null) $$,
  'P0001', 'invalid_input', 'honeypot rempli : refusé');

select is(
  (select cancel_token from private.create_my_booking_at(pg_temp.now_fixed() + interval '5 minutes',
     '40000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000001',
     '2027-03-12 08:00 UTC', '20000000-0000-4000-8000-000000000001', null,
     '50000000-0000-4000-8000-000000000001')),
  (select cancel_token from public.bookings where starts_at = '2027-03-12 08:00 UTC'),
  'rejeu (même clé) : même RDV, aucun doublon');
select is((select count(*) from public.bookings where customer_id = '40000000-0000-4000-8000-00000000000a'),
  1::bigint, 'le rejeu ne crée rien');

select lives_ok($$ select * from private.create_my_booking_at(pg_temp.now_fixed(),
    '40000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000001',
    '2027-03-12 09:10 UTC', '20000000-0000-4000-8000-000000000001', null, null) $$,
  'deuxième RDV à venir : accepté');
select throws_ok($$ select * from private.create_my_booking_at(pg_temp.now_fixed(),
    '40000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000001',
    '2027-03-12 10:20 UTC', '20000000-0000-4000-8000-000000000001', null, null) $$,
  'P0001', 'limit_reached', 'troisième RDV à venir : limite atteinte');

-- ---------------------------------------------------------------------------
-- 5. Mes RDV et annulation.
-- ---------------------------------------------------------------------------
select is((select count(*) from private.list_my_bookings_at(pg_temp.now_fixed(),
            '40000000-0000-4000-8000-00000000000a')), 2::bigint,
  'mes RDV : les 2 RDV de Zoé');
select is((select count(*) from private.list_my_bookings_at(pg_temp.now_fixed(),
            '40000000-0000-4000-8000-00000000000b')), 0::bigint,
  'mes RDV : Léo ne voit pas ceux de Zoé');
select is(private.cancel_my_booking_at(pg_temp.now_fixed(), '40000000-0000-4000-8000-00000000000b',
            (select id from public.bookings where starts_at = '2027-03-12 08:00 UTC')), false,
  'annuler le RDV d''un autre : refusé sans rien révéler');
select is((select status from public.bookings where starts_at = '2027-03-12 08:00 UTC'), 'confirmed',
  '… et le RDV reste confirmé');
select throws_ok(format($$ select private.cancel_my_booking_at(
    timestamptz '2027-03-11 09:00 UTC', '40000000-0000-4000-8000-00000000000a', %L) $$,
    (select id from public.bookings where starts_at = '2027-03-12 08:00 UTC')),
  'P0001', 'too_late', 'annulation à 23 h du RDV : trop tard');
select is(private.cancel_my_booking_at(pg_temp.now_fixed(), '40000000-0000-4000-8000-00000000000a',
            (select id from public.bookings where starts_at = '2027-03-12 08:00 UTC')), true,
  'annulation de son RDV à plus de 24 h : acceptée');
select results_eq(
  $$ select status, cancelled_by from public.bookings where starts_at = '2027-03-12 08:00 UTC' $$,
  $$ values ('cancelled'::text, 'client'::text) $$,
  'RDV annulé par le client');

-- ---------------------------------------------------------------------------
-- 6. Fonctions admin (session mot de passe).
-- ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('40000000-0000-4000-8000-00000000000d', 'password');
select results_eq(
  $$ select first_name, email, upcoming_count, cancelled_count
       from public.admin_list_customers() where first_name = 'Zoé' $$,
  $$ values ('Zoé'::text, 'zoe@example.test'::text, 1, 1) $$,
  'admin : fiche de Zoé avec ses comptes de RDV');
select is((select count(*) from public.admin_get_customer_bookings('40000000-0000-4000-8000-00000000000a')),
  2::bigint, 'admin : historique complet de Zoé');
reset role;

-- ---------------------------------------------------------------------------
-- 7. Supprimer son compte.
-- ---------------------------------------------------------------------------
select throws_ok($$ select private.delete_my_account_at(pg_temp.now_fixed(),
    '40000000-0000-4000-8000-00000000000a') $$, 'P0001', 'upcoming_booking',
  'RDV à venir : suppression du compte refusée');
select throws_ok($$ select private.delete_my_account_at(pg_temp.now_fixed(),
    '40000000-0000-4000-8000-00000000000d') $$, 'P0001', 'invalid_input',
  'le compte admin ne se supprime pas par cette porte');
select is(private.delete_my_account_at(timestamptz '2027-03-13 10:00 UTC',
            '40000000-0000-4000-8000-00000000000a'), true,
  'RDV passés : compte supprimé');
select is((select count(*) from public.bookings where email = 'zoe@example.test')
          + (select count(*) from public.customers where user_id = '40000000-0000-4000-8000-00000000000a')
          + (select count(*) from auth.users where id = '40000000-0000-4000-8000-00000000000a'),
  0::bigint, 'compte, profil et historique supprimés ensemble');

-- ---------------------------------------------------------------------------
-- 8. Purge des comptes (2 ans après le dernier RDV ; 7 jours sans profil).
-- ---------------------------------------------------------------------------
insert into public.bookings
  (service_id, location_id, starts_at, first_name, last_name, email, customer_id, status, cancelled_by)
values
  -- E : dernier RDV fini il y a plus de 2 ans.
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001',
   '2024-01-10 08:00 UTC', 'Ancien', 'Client', 'ancien@example.test',
   '40000000-0000-4000-8000-00000000000e', 'confirmed', null),
  -- F : un vieux RDV et un RDV il y a moins de 2 ans.
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001',
   '2024-01-10 10:00 UTC', 'Fidele', 'Client', 'fidele@example.test',
   '40000000-0000-4000-8000-00000000000f', 'confirmed', null),
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001',
   '2025-06-10 08:00 UTC', 'Fidele', 'Client', 'fidele@example.test',
   '40000000-0000-4000-8000-00000000000f', 'confirmed', null);

select is((select account_retention from private.settings()), interval '2 years',
  'private.settings() : comptes conservés 2 ans après le dernier RDV');
select lives_ok($$ select private.purge_expired_bookings_at(pg_temp.now_fixed()) $$,
  'la purge passe');
select is((select count(*) from auth.users where id = '40000000-0000-4000-8000-00000000000e'), 0::bigint,
  'compte sans RDV depuis plus de 2 ans : supprimé');
select is((select count(*) from public.bookings where email = 'fidele@example.test'), 2::bigint,
  'compte avec un RDV de moins de 2 ans : gardé, avec TOUT son historique (pas de purge à 8 mois)');
select is((select count(*) from auth.users where id in (
            '40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-0000000000aa')),
  0::bigint, 'comptes jamais complétés depuis plus de 7 jours : supprimés');
select is((select count(*) from auth.users where id in (
            '40000000-0000-4000-8000-00000000000d', '40000000-0000-4000-8000-00000000000c',
            '40000000-0000-4000-8000-00000000000b')),
  3::bigint, 'admin et comptes récents : jamais touchés');

select * from finish();
rollback;
