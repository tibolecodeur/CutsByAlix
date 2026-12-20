-- Consigne C (ADR 0016) : admin_get_booking renvoie le compte du client (customer_id) ;
-- admin_get_customer renvoie la fiche d'UN client.
-- Seul l'admin connecté par mot de passe le lit ; anon, client et admin connecté par code non.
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

select plan(22);

truncate public.bookings, public.availabilities, public.locations, public.services,
         public.gallery_items, public.admins, public.customers;

insert into public.services (id, name, duration_min, active) values
  ('10000000-0000-4000-8000-000000000001', 'Coupe', 60, true);
insert into public.locations (id, public_label, active) values
  ('20000000-0000-4000-8000-000000000001', 'Ville un', true);
insert into public.availabilities (location_id, starts_at, ends_at) values
  ('20000000-0000-4000-8000-000000000001', '2027-03-12 08:00 UTC', '2027-03-12 12:00 UTC');

insert into auth.users (id, email, email_confirmed_at, created_at) values
  ('40000000-0000-4000-8000-00000000000a', 'zoe@example.test', '2027-01-01', '2027-01-01'),
  ('40000000-0000-4000-8000-00000000000b', 'leo@example.test', '2027-01-01', '2027-01-01'),
  ('40000000-0000-4000-8000-00000000000d', 'alix@example.test', '2026-01-01', '2020-01-01');
insert into public.admins (user_id) values ('40000000-0000-4000-8000-00000000000d');
insert into public.customers (user_id, first_name, last_name, phone, created_at) values
  ('40000000-0000-4000-8000-00000000000a', 'Zoé', 'Martin', null, '2027-01-01'),
  ('40000000-0000-4000-8000-00000000000b', 'Léo', 'Durand', null, '2027-01-01');

-- Un RDV pris avec un compte, un RDV pris sans compte (avant les comptes clients).
insert into public.bookings
  (id, service_id, location_id, starts_at, first_name, last_name, email, customer_id)
values
  ('60000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000001', '2027-03-12 08:00 UTC', 'Zoé', 'Martin',
   'zoe@example.test', '40000000-0000-4000-8000-00000000000a'),
  ('60000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000001', '2027-03-12 09:10 UTC', 'Ancien', 'Client',
   'ancien@example.test', null);
-- Un RDV de Zoé annulé (pour le compteur des annulés).
insert into public.bookings
  (id, service_id, location_id, starts_at, first_name, last_name, email, customer_id)
values
  ('60000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000001', '2027-03-12 10:20 UTC', 'Zoé', 'Martin',
   'zoe@example.test', '40000000-0000-4000-8000-00000000000a');
update public.bookings set status = 'cancelled', cancelled_by = 'client'
 where id = '60000000-0000-4000-8000-000000000003';

create function pg_temp.as_user(p_id text, p_method text) returns void
language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', p_id, 'role', 'authenticated',
    'amr', json_build_array(json_build_object('method', p_method, 'timestamp', 1)))::text, true);
$$;
grant execute on function pg_temp.as_user(text, text) to anon, authenticated;

-- Droits : écrits explicitement, inchangés.
select ok(not has_function_privilege('anon', 'public.admin_get_booking(uuid)', 'execute'),
  'anon : admin_get_booking non exécutable');
select ok(has_function_privilege('authenticated', 'public.admin_get_booking(uuid)', 'execute'),
  'authenticated : exécutable (le contrôle admin est dans la fonction)');
select ok((select prosecdef from pg_proc where oid = 'public.admin_get_booking(uuid)'::regprocedure)
          and (select proconfig from pg_proc
                where oid = 'public.admin_get_booking(uuid)'::regprocedure)
              @> array['search_path=""'],
  'security definer avec search_path vide');

-- Signature exacte : aucune colonne sensible ajoutée par mégarde (jeton d'annulation…).
select is(pg_get_function_result('public.admin_get_booking(uuid)'::regprocedure),
  'TABLE(id uuid, starts_at timestamp with time zone, ends_at timestamp with time zone, '
  'service_name text, location_label text, first_name text, last_name text, phone text, '
  'email text, status text, cancelled_by text, customer_id uuid)',
  'admin_get_booking : signature exacte');
select is(pg_get_function_result('public.admin_get_customer(uuid)'::regprocedure),
  pg_get_function_result('public.admin_list_customers()'::regprocedure),
  'admin_get_customer : mêmes colonnes que admin_list_customers');
select ok(not has_function_privilege('anon', 'public.admin_get_customer(uuid)', 'execute')
          and has_function_privilege('authenticated', 'public.admin_get_customer(uuid)', 'execute')
          and not has_function_privilege('authenticated',
            'private.admin_get_customer_at(timestamptz, uuid)', 'execute')
          and not has_function_privilege('anon',
            'private.admin_get_customer_at(timestamptz, uuid)', 'execute'),
  'admin_get_customer : droits explicites, fonction privée fermée');
select ok((select prosecdef from pg_proc where oid = 'public.admin_get_customer(uuid)'::regprocedure)
          and (select proconfig from pg_proc
                where oid = 'public.admin_get_customer(uuid)'::regprocedure)
              @> array['search_path=""'],
  'admin_get_customer : security definer avec search_path vide');

-- Compteurs à date fixe (fonction privée, en postgres) : le test ne vieillit pas.
select results_eq(
  $$select upcoming_count, past_count, cancelled_count, last_booking_at
      from private.admin_get_customer_at('2027-01-15 UTC', '40000000-0000-4000-8000-00000000000a')$$,
  $$values (1, 0, 1, null::timestamptz)$$,
  'compteurs avant le RDV : 1 à venir, 1 annulé, aucun honoré');
select results_eq(
  $$select upcoming_count, past_count, cancelled_count, last_booking_at
      from private.admin_get_customer_at('2027-04-01 UTC', '40000000-0000-4000-8000-00000000000a')$$,
  $$values (0, 1, 1, '2027-03-12 08:00 UTC'::timestamptz)$$,
  'compteurs après le RDV : 1 honoré, 1 annulé, date du dernier');
select results_eq(
  $$select upcoming_count, past_count, cancelled_count, last_booking_at
      from private.admin_get_customer_at('2027-01-15 UTC', '40000000-0000-4000-8000-00000000000b')$$,
  $$values (0, 0, 0, null::timestamptz)$$,
  'client sans aucun RDV : une ligne à 0, pas « inconnu »');

-- Admin connecté par mot de passe : reçoit le compte, ou null pour un RDV sans compte.
set local role authenticated;
select pg_temp.as_user('40000000-0000-4000-8000-00000000000d', 'password');
select is((select customer_id from public.admin_get_booking('60000000-0000-4000-8000-000000000001')),
  '40000000-0000-4000-8000-00000000000a'::uuid,
  'admin : customer_id du RDV pris avec un compte');
select is((select customer_id from public.admin_get_booking('60000000-0000-4000-8000-000000000002')),
  null::uuid,
  'admin : customer_id null pour un RDV pris sans compte');
select results_eq(
  $$select first_name, last_name, email, status
      from public.admin_get_booking('60000000-0000-4000-8000-000000000001')$$,
  $$values ('Zoé'::text, 'Martin'::text, 'zoe@example.test'::text, 'confirmed'::text)$$,
  'admin : les autres colonnes sont inchangées');

-- Fiche d'un client : la seule ligne demandée (compteurs testés à date fixe plus haut).
select results_eq(
  $$select id, first_name, last_name, email
      from public.admin_get_customer('40000000-0000-4000-8000-00000000000a')$$,
  $$values ('40000000-0000-4000-8000-00000000000a'::uuid, 'Zoé'::text, 'Martin'::text,
            'zoe@example.test'::text)$$,
  'admin : la fiche du seul client demandé');
select throws_ok($$select * from public.admin_get_customer('49999999-0000-4000-8000-000000000000')$$,
  'P0001', 'not_found', 'admin : client inconnu → not_found');
select throws_ok($$select * from public.admin_get_customer(null)$$,
  'P0001', 'invalid_input', 'admin : id null → invalid_input');

-- Admin connecté par CODE : pas admin (ADR 0016).
select pg_temp.as_user('40000000-0000-4000-8000-00000000000d', 'otp');
select throws_ok($$select * from public.admin_get_booking('60000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'admin connecté par code : refusé');
select throws_ok($$select * from public.admin_get_customer('40000000-0000-4000-8000-00000000000a')$$,
  '42501', null, 'admin connecté par code : pas de fiche client');

-- Client connecté : refusé, même pour son propre RDV.
select pg_temp.as_user('40000000-0000-4000-8000-00000000000a', 'otp');
select throws_ok($$select * from public.admin_get_booking('60000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'client : refusé, même pour son propre RDV');
select throws_ok($$select * from public.admin_get_customer('40000000-0000-4000-8000-00000000000a')$$,
  '42501', null, 'client : ne lit pas sa fiche admin');
reset role;

-- Anonyme : aucun droit d'exécution.
set local role anon;
select throws_ok($$select * from public.admin_get_booking('60000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'anon : refusé');
select throws_ok($$select * from public.admin_get_customer('40000000-0000-4000-8000-00000000000a')$$,
  '42501', null, 'anon : pas de fiche client');
reset role;

select * from finish();
rollback;
