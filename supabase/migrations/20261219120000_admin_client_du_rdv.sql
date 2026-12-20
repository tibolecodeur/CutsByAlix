-- =============================================================================
-- Consigne C (ADR 0016) : depuis la fiche d'un RDV, l'admin ouvre la fiche du client.
-- Et `admin_get_customer` : la fiche d'un seul client (fin du fichier).
--
-- `admin_get_booking` renvoie une colonne de plus, en fin : `customer_id`, le compte qui a
-- pris le RDV (`null` pour un RDV pris sans compte, avant les comptes clients). Rien d'autre
-- ne change : même contrôle `require_admin()` (admin listé ET connecté par mot de passe),
-- mêmes erreurs, mêmes droits.
--
-- Le type de retour change : Postgres refuse `create or replace`, on supprime puis recrée la
-- fonction (aucune autre fonction ni vue n'en dépend). Droits réécrits : aucun droit implicite.
-- =============================================================================

drop function public.admin_get_booking(uuid);

create function public.admin_get_booking(p_id uuid)
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  service_name text,
  location_label text,
  first_name text,
  last_name text,
  phone text,
  email text,
  status text,
  cancelled_by text,
  customer_id uuid
)
language plpgsql
volatile  -- pas « stable » : la réponse contient le contact du client, jamais en GET
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if p_id is null then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  return query
    select b.id, b.starts_at, b.ends_at, s.name, l.public_label, b.first_name, b.last_name,
           b.phone, b.email, b.status, b.cancelled_by, b.customer_id
      from public.bookings b
      join public.services s on s.id = b.service_id
      join public.locations l on l.id = b.location_id
     where b.id = p_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function public.admin_get_booking(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_booking(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Fiche d'UN client (revue sécurité de la consigne C) : avant, la fiche relisait toute la liste
-- (`admin_list_customers`, jusqu'à 1 000 clients avec leurs coordonnées) pour n'en garder
-- qu'un. Minimisation : on ne renvoie que la ligne demandée, sans la limite de la liste.
-- Mêmes colonnes et mêmes compteurs que `admin_list_customers`. Inconnu : `not_found`.
-- -----------------------------------------------------------------------------
create function private.admin_get_customer_at(p_now timestamptz, p_customer_id uuid)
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
         count(b.id) filter (where b.status = 'confirmed' and b.ends_at <= p_now)::integer,
         count(b.id) filter (where b.status = 'confirmed' and b.ends_at > p_now)::integer,
         count(b.id) filter (where b.status = 'cancelled')::integer,
         max(b.starts_at) filter (where b.status = 'confirmed' and b.ends_at <= p_now)
    from public.customers c
    left join public.bookings b on b.customer_id = c.user_id
   where c.user_id = p_customer_id and p_now is not null
   group by c.user_id;
$$;
revoke all on function private.admin_get_customer_at(timestamptz, uuid)
  from public, anon, authenticated;

create function public.admin_get_customer(p_customer_id uuid)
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
volatile  -- coordonnées du client : jamais en GET
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if p_customer_id is null then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  return query select * from private.admin_get_customer_at(now(), p_customer_id);
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function public.admin_get_customer(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_customer(uuid) to authenticated;
