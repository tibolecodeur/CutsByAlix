import { useState, type SubmitEvent } from "react";
import { ErrorMessage } from "@/components/StatusMessage";
import { getCustomerSession } from "@/features/account/auth";
import { createMyBooking, type CustomerProfile } from "@/features/account/data";
import {
  BookingError,
  type AvailableSlot,
  type BookingErrorCode,
  type BookingReceipt,
} from "@/features/booking/data";
import { isWithinCancelNotice } from "@/features/booking/notice";
import { BOOKING_RULES } from "@/lib/bookingRules";
import { LOCATION_NOTICE } from "@/lib/contact";
import { formatLongDay, formatTime } from "@/lib/dates";
import { BookingSummary } from "@/pages/booking/BookingSummary";
import { StepActions, StepFrame } from "@/pages/booking/StepFrame";

/**
 * Erreurs qui obligent à choisir un autre créneau : on renvoie à l'étape 2, dont la liste se
 * recharge d'elle-même (l'étape est remontée, donc ses créneaux sont relus en base).
 * « slot_unavailable » couvre aussi un lieu changé ou une dispo retirée : on ne dit pas
 * « réservé par quelqu'un d'autre ».
 */
const SLOT_ERRORS: Partial<Record<BookingErrorCode, string>> = {
  slot_unavailable: "Ce créneau n'est plus disponible. Choisis-en un autre.",
  too_soon: `On réserve au plus tard ${BOOKING_RULES.minNoticeHours} h avant. Choisis un créneau plus tard.`,
  too_far: `On réserve au maximum ${BOOKING_RULES.maxAdvanceDays / 7} semaines à l'avance. Choisis un autre créneau.`,
};

/**
 * Messages sobres : « limit_reached » compte aussi les RDV pris avec le même téléphone ou le
 * même e-mail (ADR 0016). Le téléphone du profil n'est pas vérifié : le message ne doit pas
 * révéler qu'un numéro (peut-être celui d'un autre) a déjà des rendez-vous.
 */
const OTHER_ERRORS: Partial<Record<BookingErrorCode, string>> = {
  limit_reached:
    "Réservation impossible pour le moment. Si tu as déjà des rendez-vous à venir, retrouve-les dans Mon compte.",
  // Plafond global de réservations du site (ADR 0014) : rien à corriger côté client.
  rate_limited:
    "Beaucoup de réservations en ce moment. Réessaie un peu plus tard, ou écris à Alix sur Instagram.",
  invalid_input:
    "Certaines informations ne sont pas acceptées. Reviens à l'étape précédente pour vérifier ton profil.",
  // Même clé, autre réservation (ou trop tard pour rejouer) : une nouvelle clé est tirée, le
  // prochain appui envoie une réservation neuve. Rien n'est dit de la réservation existante.
  request_conflict: "La réservation n'a pas pu être confirmée. Réessaie dans un instant.",
};

const DEFAULT_ERROR =
  "La réservation n'a pas pu être envoyée. Vérifie ta connexion, puis réessaie.";

type SummaryStepProps = {
  serviceId: string;
  serviceName: string;
  slot: AvailableSlot;
  profile: CustomerProfile;
  website: string;
  onWebsiteChange: (value: string) => void;
  /** Clé d'idempotence (ADR 0009), demandée à l'envoi : la même à chaque essai de CETTE réservation. */
  getRequestId: () => string | null;
  focusOnMount: boolean;
  onBack: () => void;
  /** Compte affiché : l'envoi est refusé si la session a changé entre-temps (autre onglet). */
  userId: string;
  /** Session expirée, changée ou profil absent : retour à l'étape « Ton compte ». */
  onAccountLost: () => void;
  onSlotLost: (message: string) => void;
  /** La base refuse la clé (request_conflict) : le parent en tire une nouvelle. */
  onRequestConflict: () => void;
  onBooked: (receipt: BookingReceipt) => void;
};

/** Étape 5 : récapitulatif, puis envoi de la réservation. */
export function SummaryStep(props: SummaryStepProps) {
  const { slot, profile } = props;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // Garde-fou contre le double appui : un seul envoi à la fois.
    if (submitting) return;
    setSubmitting(true);
    setError(undefined);
    try {
      // La base réserve au nom de la session gardée dans le navigateur. Si un autre onglet a
      // changé de compte depuis, on ne réserve pas au nom d'une personne non affichée.
      const current = await getCustomerSession();
      if (current?.userId !== props.userId) {
        props.onAccountLost();
        return;
      }
      const receipt = await createMyBooking(
        {
          serviceId: props.serviceId,
          startsAt: slot.startsAt,
          locationId: slot.locationId,
          website: props.website,
        },
        props.getRequestId(),
      );
      props.onBooked(receipt);
    } catch (caught) {
      const code = caught instanceof BookingError ? caught.code : "unknown";
      const slotMessage = SLOT_ERRORS[code];
      if (code === "not_signed_in" || code === "profile_required") {
        props.onAccountLost();
      } else if (slotMessage) {
        props.onSlotLost(slotMessage);
      } else {
        if (code === "request_conflict") props.onRequestConflict();
        setError(OTHER_ERRORS[code] ?? DEFAULT_ERROR);
        setSubmitting(false);
      }
    }
  }

  return (
    <StepFrame number={4} title="Vérifie et confirme" focusOnMount={props.focusOnMount}>
      <BookingSummary
        rows={[
          ["Prestation", props.serviceName],
          ["Date", formatLongDay(slot.startsAt)],
          ["Heure", `${formatTime(slot.startsAt)} – ${formatTime(slot.endsAt)}`],
          ["Lieu", slot.locationLabel],
          ["Nom", `${profile.firstName} ${profile.lastName}`],
          ["E-mail", profile.email],
          ...(profile.phone ? [["Téléphone", profile.phone] as [string, string]] : []),
        ]}
      />
      <p>
        {isWithinCancelNotice(slot.startsAt, new Date())
          ? `Ce rendez-vous est dans moins de ${BOOKING_RULES.cancelNoticeHours} h : tu ne pourras pas l'annuler en ligne.`
          : `Tu pourras annuler en ligne jusqu'à ${BOOKING_RULES.cancelNoticeHours} h avant le rendez-vous.`}
      </p>
      {/* Pas de lien ici : il ferait quitter le parcours avant la confirmation. Il est sur
          l'écran suivant (ConfirmationStep). Aucune mention de paiement sur /reserver
          (consigne 27). */}
      <p>{LOCATION_NOTICE}</p>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <form onSubmit={handleSubmit} className="relative">
        {/* Piège à robots (honeypot) : hors de l'écran, ignoré par les lecteurs d'écran et
            absent du parcours clavier. Un humain le laisse vide ; un robot qui remplit tous
            les champs se trahit, et la base refuse la réservation. */}
        <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden">
          <label htmlFor="booking-website">Site web (laisse ce champ vide)</label>
          <input
            id="booking-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={props.website}
            onChange={(e) => props.onWebsiteChange(e.target.value)}
          />
        </div>
        <StepActions
          onBack={props.onBack}
          submitLabel={submitting ? "Réservation en cours…" : "Confirmer la réservation"}
          submitting={submitting}
        />
      </form>
    </StepFrame>
  );
}
