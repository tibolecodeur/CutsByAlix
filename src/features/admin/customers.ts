import {
  AdminError,
  adminClient,
  REQUEST_TIMEOUT_MS,
  toAdminError,
  type CancelledBy,
} from "@/features/admin/data";
import { isUuid } from "@/features/booking/data";
import type { AdminCustomerRow } from "@/lib/database.types";

/**
 * Clients de l'admin (ADR 0016, consigne C) : la liste et la fiche d'un client avec son
 * historique. Uniquement des RPC `security definer` qui vérifient `private.is_admin()` (admin
 * listé ET connecté par mot de passe) : un client connecté ne lit rien d'ici.
 */

export type AdminCustomer = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  /** Inscription (timestamptz ISO). */
  createdAt: string;
  /** RDV confirmés et terminés. */
  pastCount: number;
  /** RDV confirmés pas encore terminés. */
  upcomingCount: number;
  cancelledCount: number;
  /** Début du dernier RDV honoré, null s'il n'en a aucun. */
  lastBookingAt: string | null;
};

export type AdminCustomerBooking = {
  id: string;
  startsAt: string;
  endsAt: string;
  serviceName: string;
  locationLabel: string;
  status: "confirmed" | "cancelled";
  cancelledBy: CancelledBy | null;
};

export type AdminCustomerFile = {
  customer: AdminCustomer;
  /** Du plus récent au plus ancien (ordre de la base). */
  bookings: AdminCustomerBooking[];
};

function toCustomer(row: AdminCustomerRow): AdminCustomer {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    createdAt: row.created_at,
    pastCount: row.past_count,
    upcomingCount: row.upcoming_count,
    cancelledCount: row.cancelled_count,
    lastBookingAt: row.last_booking_at,
  };
}

/** Tous les clients (1 000 au plus), triés par nom puis prénom par la base. */
export async function getAdminCustomers(): Promise<AdminCustomer[]> {
  const { data, error } = await adminClient()
    .rpc("admin_list_customers")
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAdminError(error);
  return data.map(toCustomer);
}

/**
 * Fiche d'un client et son historique. Les deux lectures partent en même temps
 * (`Promise.all`, comme deux requêtes lancées en parallèle en Java) ; la fiche ne lit que la
 * ligne de ce client (`admin_get_customer`), pas toute la liste. Client inconnu, supprimé
 * entre-temps ou id mal formé : `AdminError("not_found")`.
 */
export async function getAdminCustomer(id: string): Promise<AdminCustomerFile> {
  if (!isUuid(id)) throw new AdminError("not_found");
  const client = adminClient();
  const [customers, bookings] = await Promise.all([
    client
      .rpc("admin_get_customer", { p_customer_id: id })
      .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS)),
    client
      .rpc("admin_get_customer_bookings", { p_customer_id: id })
      .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS)),
  ]);
  if (customers.error) throw toAdminError(customers.error);
  if (bookings.error) throw toAdminError(bookings.error);
  const row = customers.data[0];
  if (!row) throw new AdminError("not_found");
  return {
    customer: toCustomer(row),
    bookings: bookings.data.map((b) => ({
      id: b.id,
      startsAt: b.starts_at,
      endsAt: b.ends_at,
      serviceName: b.service_name,
      locationLabel: b.location_label,
      status: b.status,
      cancelledBy: b.cancelled_by,
    })),
  };
}

/** Minuscules, sans accents ni espaces superflus : « Zoé » et « zoe » se valent. */
function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

/**
 * Recherche d'Alix : chaque mot tapé doit se retrouver dans le prénom, le nom, l'e-mail ou le
 * téléphone (sans tenir compte des accents, des majuscules, des espaces du numéro ni du
 * préfixe « +33 »).
 */
export function filterCustomers(list: AdminCustomer[], query: string): AdminCustomer[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return list;
  // La base range les numéros français en « 06… » : « +33 6 … » (ou « +33 06 … ») tapé par
  // Alix devient « 06… ». Sous 3 chiffres après « +33 », on ne filtre pas encore.
  const raw = query.replace(/\D/g, "");
  const international = query.trim().startsWith("+33");
  const national = raw.slice(2).replace(/^0/, "");
  const digits = international ? (national.length >= 3 ? `0${national}` : "") : raw;
  if (international && digits === "") return list;
  return list.filter((customer) => {
    const text = normalize([customer.firstName, customer.lastName, customer.email ?? ""].join(" "));
    const phone = customer.phone ?? "";
    // Que des chiffres (« 06 11 11 ») : on compare au numéro sans espaces.
    if (digits.length > 0 && /^[\d\s.+-]+$/.test(query.trim())) return phone.includes(digits);
    return words.every((word) => text.includes(word) || phone.includes(word));
  });
}
