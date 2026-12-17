import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { InstagramLink } from "@/components/InstagramLink";
import { ErrorMessage } from "@/components/StatusMessage";
import { cancelMyBooking, type MyBooking } from "@/features/account/data";
import { BookingError } from "@/features/booking/data";
import { BOOKING_RULES } from "@/lib/bookingRules";
import { formatLongDay, formatTime } from "@/lib/dates";
import { AddToCalendarButton } from "@/pages/booking/AddToCalendarButton";
import { BookingSummary } from "@/pages/booking/BookingSummary";

/** Libellé de l'état d'un RDV passé ou annulé. */
function statusLabel(booking: MyBooking, now: Date): string {
  if (booking.status === "cancelled") {
    return booking.cancelledBy === "barber" ? "Annulé par Alix" : "Annulé";
  }
  return new Date(booking.endsAt) <= now ? "Passé" : "Confirmé";
}

function rows(booking: MyBooking): [string, string][] {
  return [
    ["Prestation", booking.serviceName],
    ["Date", formatLongDay(booking.startsAt)],
    ["Heure", `${formatTime(booking.startsAt)} – ${formatTime(booking.endsAt)}`],
    ["Lieu", booking.locationLabel],
  ];
}

type UpcomingProps = {
  booking: MyBooking;
  /** Le RDV a été annulé (ou n'existe plus) : le parent relit la liste. */
  onChanged: () => void;
  onSignedOut: () => void;
};

/** Un RDV à venir : récap, agenda, annulation en deux temps (pas d'annulation par erreur). */
export function UpcomingBooking({ booking, onChanged, onSignedOut }: UpcomingProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Le bouton touché disparaît (remplacé par la question, ou l'inverse) : le focus suit, pour
  // le clavier et les lecteurs d'écran. `askedOnce` : pas de focus au premier affichage.
  const question = useRef<HTMLParagraphElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const askedOnce = useRef(false);
  useEffect(() => {
    if (confirming) {
      askedOnce.current = true;
      question.current?.focus();
    } else if (askedOnce.current) {
      cancelButton.current?.focus();
    }
  }, [confirming]);

  async function cancel() {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await cancelMyBooking(booking.id);
      // Annulé, ou déjà annulé / terminé (false) : dans les deux cas la liste relue le montre.
      onChanged();
    } catch (caught) {
      const code = caught instanceof BookingError ? caught.code : "unknown";
      if (code === "not_signed_in") return onSignedOut();
      setError(
        code === "too_late"
          ? `Il reste moins de ${BOOKING_RULES.cancelNoticeHours} h : l'annulation en ligne n'est plus possible. Écris à Alix sur Instagram.`
          : "Annulation impossible pour le moment. Vérifie ta connexion, puis réessaie.",
      );
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <li className="flex flex-col gap-4">
      <BookingSummary rows={rows(booking)} />
      <AddToCalendarButton event={booking} />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {booking.canCancel ? (
        confirming ? (
          <div className="flex flex-col gap-3">
            <p ref={question} tabIndex={-1} className="font-semibold">
              Annuler ce rendez-vous ? Le créneau sera libéré.
            </p>
            {/* L'orange va à l'action sûre (garder) ; l'action destructive reste en contour. */}
            <div className="flex flex-col-reverse gap-3 sm:flex-row">
              <Button
                variant="secondary"
                onClick={() => void cancel()}
                disabled={busy}
                aria-busy={busy || undefined}
              >
                {busy ? "Annulation…" : "Oui, annuler"}
              </Button>
              <Button onClick={() => setConfirming(false)} disabled={busy}>
                Garder mon rendez-vous
              </Button>
            </div>
          </div>
        ) : (
          <p>
            <Button ref={cancelButton} variant="secondary" onClick={() => setConfirming(true)}>
              Annuler ce rendez-vous
            </Button>
          </p>
        )
      ) : (
        <p>
          Moins de {BOOKING_RULES.cancelNoticeHours} h avant le rendez-vous : pour annuler, écris à
          Alix. <InstagramLink />
        </p>
      )}
    </li>
  );
}

/** Historique : RDV passés et annulés, du plus récent au plus ancien. */
export function PastBookings({ bookings, now }: { bookings: MyBooking[]; now: Date }) {
  if (bookings.length === 0) return <p>Aucun rendez-vous passé pour l'instant.</p>;
  return (
    <ul className="flex flex-col gap-4">
      {bookings.map((booking) => (
        <li key={booking.id} className="flex flex-col gap-2">
          <p className="font-semibold">{statusLabel(booking, now)}</p>
          <BookingSummary rows={rows(booking)} />
        </li>
      ))}
    </ul>
  );
}
