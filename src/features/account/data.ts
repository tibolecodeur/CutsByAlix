import { BookingError, isUuid, toBookingError, type BookingReceipt } from "@/features/booking/data";
import type { CancelledBy } from "@/lib/database.types";
import {
  bookingReceiptRowsSchema,
  cancelResultSchema,
  customerProfileRowsSchema,
  myBookingRowsSchema,
} from "@/lib/schemas";
import { getSupabaseCustomer } from "@/lib/supabaseCustomer";

/**
 * Données du compte client (ADR 0016) : profil, réservation, mes RDV, annulation, suppression.
 * Uniquement des fonctions `*_my_*` : l'identité vient du jeton de session, jamais d'un
 * paramètre. Les erreurs sont des `BookingError` (mêmes clés stables que la réservation).
 */

export type CustomerProfile = {
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string;
};

export type MyBooking = {
  id: string;
  startsAt: string;
  endsAt: string;
  serviceName: string;
  locationLabel: string;
  status: "confirmed" | "cancelled";
  cancelledBy: CancelledBy | null;
  canCancel: boolean;
};

const REQUEST_TIMEOUT_MS = 10_000;

function client() {
  try {
    return getSupabaseCustomer();
  } catch {
    throw new BookingError("unknown");
  }
}

function toProfile(data: unknown): CustomerProfile | null {
  const parsed = customerProfileRowsSchema.safeParse(data);
  if (!parsed.success) throw new BookingError("invalid_response");
  const row = parsed.data[0];
  if (!row) return null;
  return {
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone,
    email: row.email,
  };
}

/** Profil du client connecté, ou `null` s'il n'est pas encore rempli (première connexion). */
export async function getMyProfile(): Promise<CustomerProfile | null> {
  let response;
  try {
    response = await client()
      .rpc("get_my_profile")
      .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  } catch {
    throw new BookingError("unknown");
  }
  if (response.error) throw toBookingError(response.error);
  return toProfile(response.data);
}

/** Crée ou modifie le profil. La base nettoie et valide (mêmes règles que l'écran). */
export async function saveMyProfile(input: {
  firstName: string;
  lastName: string;
  phone: string;
}): Promise<CustomerProfile> {
  let response;
  try {
    response = await client().rpc("save_my_profile", {
      p_first_name: input.firstName,
      p_last_name: input.lastName,
      p_phone: input.phone.trim() || null,
    });
  } catch {
    throw new BookingError("unknown");
  }
  if (response.error) throw toBookingError(response.error);
  const profile = toProfile(response.data);
  if (!profile) throw new BookingError("invalid_response");
  return profile;
}

/**
 * Réserve avec le compte connecté. Mêmes règles et même idempotence que la réservation
 * d'avant (ADR 0009) : `requestId` identique pour tous les essais d'une même réservation.
 * Volontairement SANS délai d'abandon (couper la requête n'annule pas l'insertion).
 */
export async function createMyBooking(
  input: { serviceId: string; startsAt: string; locationId: string; website: string },
  requestId: string | null,
): Promise<BookingReceipt> {
  let response;
  try {
    response = await client().rpc("create_my_booking", {
      p_service_id: input.serviceId,
      p_starts_at: input.startsAt,
      p_location_id: input.locationId,
      p_website: input.website || null,
      p_request_id: requestId,
    });
  } catch {
    throw new BookingError("unknown");
  }
  if (response.error) throw toBookingError(response.error);
  const parsed = bookingReceiptRowsSchema.safeParse(response.data);
  if (!parsed.success) throw new BookingError("invalid_response");
  const row = parsed.data[0]!;
  return {
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    serviceName: row.service_name,
    locationLabel: row.location_label,
    cancelToken: row.cancel_token,
  };
}

/** RDV du compte, du plus récent au plus ancien. */
export async function listMyBookings(): Promise<MyBooking[]> {
  let response;
  try {
    response = await client()
      .rpc("list_my_bookings")
      .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  } catch {
    throw new BookingError("unknown");
  }
  if (response.error) throw toBookingError(response.error);
  const parsed = myBookingRowsSchema.safeParse(response.data);
  if (!parsed.success) throw new BookingError("invalid_response");
  return parsed.data.map((row) => ({
    id: row.id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    serviceName: row.service_name,
    locationLabel: row.location_label,
    status: row.status,
    cancelledBy: row.cancelled_by,
    canCancel: row.can_cancel,
  }));
}

/**
 * Annule un de SES RDV : `true` si annulé, `false` s'il ne l'est pas (déjà annulé, terminé,
 * pas à lui) ; erreur `too_late` à moins de 24 h. Sans délai d'abandon (écriture).
 */
export async function cancelMyBooking(id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  let response;
  try {
    response = await client().rpc("cancel_my_booking", { p_id: id });
  } catch {
    throw new BookingError("unknown");
  }
  if (response.error) throw toBookingError(response.error);
  const parsed = cancelResultSchema.safeParse(response.data);
  if (!parsed.success) throw new BookingError("invalid_response");
  return parsed.data;
}

/** Supprime le compte, le profil et l'historique. Erreur `upcoming_booking` s'il reste un RDV. */
export async function deleteMyAccount(): Promise<void> {
  let response;
  try {
    response = await client().rpc("delete_my_account");
  } catch {
    throw new BookingError("unknown");
  }
  if (response.error) throw toBookingError(response.error);
  if (response.data !== true) throw new BookingError("invalid_response");
}
