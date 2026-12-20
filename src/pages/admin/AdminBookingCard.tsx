import { Link } from "react-router";
import { Card } from "@/components/Card";
import { cancelledLabel } from "@/features/admin/bookings";
import type { AdminBooking } from "@/features/admin/data";
import { formatDate, formatLongDay, formatTime } from "@/lib/dates";

/**
 * Un rendez-vous dans une liste : heure, client, prestation et ville. Pas de téléphone ni
 * d'e-mail ici (ils ne sont chargés qu'au détail) ; toute la ligne du haut mène au détail.
 */
export function AdminBookingCard({
  booking,
  showDay = false,
  showYear = false,
  hideName = false,
}: {
  booking: AdminBooking;
  showDay?: boolean;
  /** Date courte avec l'année (« 13 oct. 2026 ») : historique d'un client sur 2 ans. */
  showYear?: boolean;
  /** Sur la fiche d'un client, son nom sur chaque carte ne dit rien de plus. */
  hideName?: boolean;
}) {
  const cancelled = booking.status === "cancelled";
  const hours = `${formatTime(booking.startsAt)} – ${formatTime(booking.endsAt)}`;
  return (
    <Card as="li">
      <Link
        to={`/admin/rendez-vous/${booking.id}`}
        className="link flex min-h-tap flex-col justify-center"
      >
        <span className={cancelled ? "text-xl font-bold line-through" : "text-xl font-bold"}>
          {showDay &&
            (showYear ? (
              <span>{formatDate(booking.startsAt)}, </span>
            ) : (
              <span className="first-letter:uppercase">{formatLongDay(booking.startsAt)}, </span>
            ))}
          {hours}
        </span>
        {!hideName && (
          <span className="font-semibold">
            {booking.firstName} {booking.lastName}
          </span>
        )}
      </Link>
      <p className="text-muted">
        {booking.serviceName} · {booking.locationLabel}
      </p>
      {cancelled && (
        <p>
          <span className="border border-ink px-2 text-sm font-semibold">
            {cancelledLabel(booking.cancelledBy)}
          </span>
        </p>
      )}
    </Card>
  );
}
