import { useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/Button";
import { PageMeta } from "@/components/PageMeta";
import { PageHeader, Section } from "@/components/Section";
import { ErrorMessage, LoadingMessage } from "@/components/StatusMessage";
import { getCustomerSession, signOut, type CustomerSession } from "@/features/account/auth";
import {
  deleteMyAccount,
  getMyProfile,
  listMyBookings,
  type CustomerProfile,
  type MyBooking,
} from "@/features/account/data";
import { BookingError } from "@/features/booking/data";
import { useAsync } from "@/lib/useAsync";
import { PastBookings, UpcomingBooking } from "@/pages/account/MyBookings";
import { ProfileForm } from "@/pages/account/ProfileForm";
import { SignInForm } from "@/pages/account/SignInForm";
import { BookingSummary } from "@/pages/booking/BookingSummary";

/**
 * Page « Mon compte » (ADR 0016) : connexion par code, puis mes RDV à venir (annuler, ajouter à
 * l'agenda), l'historique, mes informations, la déconnexion et la suppression du compte.
 * Jamais indexée (`noindex`) : page personnelle.
 */
export function AccountPage() {
  // `undefined` : on ne sait pas encore (lecture de la session gardée) ; `null` : pas connecté.
  const [session, setSession] = useState<CustomerSession | null | undefined>(undefined);
  // Après une connexion ou une déconnexion, le formulaire (ou le bouton) qui avait le focus
  // disparaît : on le pose sur le titre de ce qui s'affiche à la place.
  const [moveFocus, setMoveFocus] = useState(false);
  const signInTitle = useRef<HTMLHeadingElement>(null);
  // Message affiché au-dessus de la connexion (compte supprimé).
  const [notice, setNotice] = useState<string>();

  useEffect(() => {
    if (moveFocus && session === null) signInTitle.current?.focus();
  }, [moveFocus, session]);

  useEffect(() => {
    let active = true;
    void getCustomerSession().then((found) => {
      if (active) setSession(found);
    });
    return () => {
      active = false;
    };
  }, []);

  async function leave(message?: string) {
    await signOut();
    setNotice(message);
    setMoveFocus(true);
    setSession(null);
  }

  return (
    <>
      <PageMeta title="Mon compte" description="Tes rendez-vous chez CutsByAlix." noindex />
      <PageHeader title="Mon compte" lead="Tes rendez-vous, au même endroit." />
      <Section className="pt-0 md:pt-0">
        <div className="flex w-full flex-col gap-10">
          {session === undefined && <LoadingMessage>Chargement de ton compte…</LoadingMessage>}
          {session === null && (
            <section aria-labelledby="signin-title" className="flex flex-col gap-5">
              {notice && (
                <p role="status" className="font-semibold">
                  {notice}
                </p>
              )}
              <h2 id="signin-title" ref={signInTitle} tabIndex={-1}>
                Connexion
              </h2>
              <SignInForm
                idPrefix="account-signin"
                onSignedIn={(signedIn) => {
                  setMoveFocus(true);
                  setSession(signedIn);
                }}
              />
            </section>
          )}
          {session && (
            <AccountContent
              key={session.userId}
              focusOnLoad={moveFocus}
              onSignedOut={() => void leave()}
              onDeleted={() =>
                void leave("Ton compte et ton historique ont été supprimés. À bientôt !")
              }
            />
          )}
        </div>
      </Section>
    </>
  );
}

type AccountData = { profile: CustomerProfile | null; bookings: MyBooking[] };

function AccountContent({
  focusOnLoad,
  onSignedOut,
  onDeleted,
}: {
  focusOnLoad: boolean;
  onSignedOut: () => void;
  onDeleted: () => void;
}) {
  const data = useAsync("account", async (): Promise<AccountData> => {
    const [profile, bookings] = await Promise.all([getMyProfile(), listMyBookings()]);
    return { profile, bookings };
  });
  const [editing, setEditing] = useState(false);
  // Où remettre le focus quand ce qui l'avait disparaît (connexion, rechargement après une
  // annulation, formulaire refermé). Notion React : un `useRef` garde une valeur entre deux
  // affichages SANS en provoquer un nouveau (comme un attribut privé d'un objet Java).
  const firstTitle = useRef<HTMLHeadingElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<"title" | "edit" | null>(focusOnLoad ? "title" : null);

  // Sans tableau de dépendances : après CHAQUE affichage, on regarde si la cible est enfin à
  // l'écran (le compte peut être encore en chargement).
  useEffect(() => {
    const target =
      pendingFocus.current === "title"
        ? firstTitle.current
        : pendingFocus.current === "edit"
          ? editButton.current
          : null;
    if (target) {
      target.focus();
      pendingFocus.current = null;
    }
  });

  /** Relit le compte, puis remet le focus sur le premier titre. */
  function reloadAndFocusTitle() {
    pendingFocus.current = "title";
    data.reload();
  }

  function closeEditing() {
    pendingFocus.current = "edit";
    setEditing(false);
  }

  // Jeton expiré ou compte supprimé ailleurs : on repasse par la connexion.
  const signedOut =
    data.status === "error" &&
    data.error instanceof BookingError &&
    data.error.code === "not_signed_in";
  useEffect(() => {
    if (signedOut) onSignedOut();
  }, [signedOut, onSignedOut]);

  if (data.status === "loading" || data.status === "idle" || signedOut) {
    return <LoadingMessage>Chargement de ton compte…</LoadingMessage>;
  }
  if (data.status === "error") {
    return (
      <ErrorMessage onRetry={data.reload}>
        Impossible de charger ton compte pour le moment.
      </ErrorMessage>
    );
  }

  const { profile, bookings } = data.data;
  if (profile === null) {
    return (
      <section aria-labelledby="profile-title" className="flex flex-col gap-5">
        <h2 id="profile-title" ref={firstTitle} tabIndex={-1}>
          Bienvenue !
        </h2>
        <p>Dis-nous qui tu es pour pouvoir réserver. Tu ne le feras qu'une fois.</p>
        <ProfileForm
          idPrefix="account-profile"
          initial={null}
          submitLabel="Créer mon compte"
          onSaved={reloadAndFocusTitle}
          onSignedOut={onSignedOut}
        />
      </section>
    );
  }

  const now = new Date();
  const upcoming = bookings
    .filter((b) => b.status === "confirmed" && new Date(b.endsAt) > now)
    .reverse(); // la base renvoie du plus récent au plus ancien : le prochain RDV en premier
  const past = bookings.filter((b) => !upcoming.includes(b));

  return (
    <>
      <section aria-labelledby="upcoming-title" className="flex flex-col gap-5">
        <h2 id="upcoming-title" ref={firstTitle} tabIndex={-1}>
          Mes rendez-vous à venir
        </h2>
        {upcoming.length === 0 ? (
          <p>Aucun rendez-vous à venir.</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {upcoming.map((booking) => (
              <UpcomingBooking
                key={booking.id}
                booking={booking}
                onChanged={reloadAndFocusTitle}
                onSignedOut={onSignedOut}
              />
            ))}
          </ul>
        )}
        <p>
          <ButtonLink to="/reserver" className="w-full sm:w-auto">
            Réserver un créneau
          </ButtonLink>
        </p>
      </section>

      <section aria-labelledby="history-title" className="flex flex-col gap-5">
        <h2 id="history-title">Historique</h2>
        <PastBookings bookings={past} now={now} />
      </section>

      <section aria-labelledby="info-title" className="flex flex-col gap-5">
        <h2 id="info-title">Mes informations</h2>
        {editing ? (
          <ProfileForm
            idPrefix="account-profile"
            initial={profile}
            submitLabel="Enregistrer"
            onSaved={() => {
              closeEditing();
              data.reload();
            }}
            onSignedOut={onSignedOut}
            onCancel={closeEditing}
            focusOnMount
          />
        ) : (
          <>
            <BookingSummary
              rows={[
                ["Nom", `${profile.firstName} ${profile.lastName}`],
                ["E-mail", <span className="[overflow-wrap:anywhere]">{profile.email}</span>],
                ["Téléphone", profile.phone ?? "Non renseigné"],
              ]}
            />
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button ref={editButton} variant="secondary" onClick={() => setEditing(true)}>
                Modifier mes informations
              </Button>
              <Button variant="secondary" onClick={onSignedOut}>
                Me déconnecter
              </Button>
            </div>
          </>
        )}
      </section>

      <DeleteAccount
        hasUpcoming={upcoming.length > 0}
        onDeleted={onDeleted}
        onSignedOut={onSignedOut}
      />
    </>
  );
}

/** Suppression du compte (droit à l'effacement), en deux temps. */
function DeleteAccount({
  hasUpcoming,
  onDeleted,
  onSignedOut,
}: {
  hasUpcoming: boolean;
  onDeleted: () => void;
  onSignedOut: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Même suivi du focus que l'annulation d'un RDV (MyBookings.tsx).
  const question = useRef<HTMLParagraphElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const askedOnce = useRef(false);
  useEffect(() => {
    if (confirming) {
      askedOnce.current = true;
      question.current?.focus();
    } else if (askedOnce.current) {
      deleteButton.current?.focus();
    }
  }, [confirming]);

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await deleteMyAccount();
      onDeleted();
    } catch (caught) {
      const code = caught instanceof BookingError ? caught.code : "unknown";
      // Session expirée : retour à la connexion (le parent déconnecte).
      if (code === "not_signed_in") return onSignedOut();
      setError(
        code === "upcoming_booking"
          ? "Tu as encore un rendez-vous à venir : annule-le d'abord, ou attends qu'il soit passé."
          : "Suppression impossible pour le moment. Vérifie ta connexion, puis réessaie.",
      );
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <section aria-labelledby="delete-title" className="flex flex-col gap-4">
      <h2 id="delete-title">Supprimer mon compte</h2>
      <p>
        Ton compte, tes informations et ton historique sont effacés définitivement.
        {hasUpcoming && " Annule d'abord tes rendez-vous à venir."}
      </p>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {confirming ? (
        <div className="flex flex-col gap-3">
          <p ref={question} tabIndex={-1} className="font-semibold">
            Supprimer ton compte pour de bon ?
          </p>
          {/* L'orange va à l'action sûre (garder) ; l'action destructive reste en contour. */}
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <Button
              variant="secondary"
              onClick={() => void remove()}
              disabled={busy}
              aria-busy={busy || undefined}
            >
              {busy ? "Suppression…" : "Oui, supprimer"}
            </Button>
            <Button onClick={() => setConfirming(false)} disabled={busy}>
              Garder mon compte
            </Button>
          </div>
        </div>
      ) : (
        <p>
          <Button ref={deleteButton} variant="secondary" onClick={() => setConfirming(true)}>
            Supprimer mon compte
          </Button>
        </p>
      )}
    </section>
  );
}
