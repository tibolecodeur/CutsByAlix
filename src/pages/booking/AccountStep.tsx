import { useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { ErrorMessage, LoadingMessage } from "@/components/StatusMessage";
import { getCustomerSession, signOut, type CustomerSession } from "@/features/account/auth";
import { getMyProfile, type CustomerProfile } from "@/features/account/data";
import { BookingError } from "@/features/booking/data";
import { ProfileForm } from "@/pages/account/ProfileForm";
import { SignInForm } from "@/pages/account/SignInForm";
import { StepActions, StepFrame } from "@/pages/booking/StepFrame";

type AccountStepProps = {
  focusOnMount: boolean;
  onBack: () => void;
  /** Client connecté avec un profil complet : on passe au récapitulatif. */
  onReady: (session: CustomerSession, profile: CustomerProfile) => void;
};

type State =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "error"; session: CustomerSession }
  | { kind: "profile"; session: CustomerSession; profile: CustomerProfile | null }
  | { kind: "ready"; session: CustomerSession; profile: CustomerProfile };

/**
 * Étape 3 (ADR 0016) : le compte est obligatoire pour réserver. Trois cas :
 * - pas connecté : e-mail puis code ;
 * - connecté sans profil (première fois) : prénom, nom, téléphone facultatif, consentement ;
 * - connecté avec profil : on affiche qui réserve, avec « Ce n'est pas moi ».
 */
export function AccountStep({ focusOnMount, onBack, onReady }: AccountStepProps) {
  const [state, setState] = useState<State>({ kind: "loading" });

  /** Après connexion (ou au montage) : lit le profil pour savoir quoi afficher. */
  async function loadProfile(session: CustomerSession) {
    setState({ kind: "loading" });
    try {
      const profile = await getMyProfile();
      setState(
        profile ? { kind: "ready", session, profile } : { kind: "profile", session, profile: null },
      );
    } catch (caught) {
      // Jeton expiré ou compte supprimé : on reconnecte.
      if (caught instanceof BookingError && caught.code === "not_signed_in") {
        await signOut();
        setState({ kind: "signed-out" });
      } else {
        setState({ kind: "error", session });
      }
    }
  }

  // Au montage : session gardée dans ce navigateur ? Notion React : un effet avec un tableau de
  // dépendances vide ne s'exécute qu'une fois, après le premier affichage (comme un
  // constructeur qui irait chercher des données). `active` ignore une réponse arrivée après
  // que l'étape a été quittée.
  useEffect(() => {
    let active = true;
    void getCustomerSession().then((session) => {
      if (!active) return;
      if (session) void loadProfile(session);
      else setState({ kind: "signed-out" });
    });
    return () => {
      active = false;
    };
  }, []);

  async function switchAccount() {
    await signOut();
    setState({ kind: "signed-out" });
  }

  return (
    <StepFrame number={3} title="Ton compte" focusOnMount={focusOnMount}>
      {state.kind === "loading" && <LoadingMessage>Chargement de ton compte…</LoadingMessage>}

      {state.kind === "signed-out" && (
        <>
          <SignInForm
            idPrefix="booking-signin"
            onSignedIn={(session) => void loadProfile(session)}
          />
          <p>
            <Button variant="secondary" onClick={onBack} className="w-full sm:w-auto">
              Retour
            </Button>
          </p>
        </>
      )}

      {state.kind === "error" && (
        <>
          <ErrorMessage onRetry={() => void loadProfile(state.session)}>
            Impossible de charger ton compte pour le moment.
          </ErrorMessage>
          <p>
            <Button variant="secondary" onClick={onBack} className="w-full sm:w-auto">
              Retour
            </Button>
          </p>
        </>
      )}

      {state.kind === "profile" && (
        <>
          <p>
            Dernière étape avant le récapitulatif : dis-nous qui tu es. Tu ne le feras qu'une fois.
          </p>
          <ProfileForm
            idPrefix="booking-profile"
            initial={state.profile}
            submitLabel="Continuer"
            onSaved={(profile) => onReady(state.session, profile)}
            onSignedOut={() => void switchAccount()}
          />
        </>
      )}

      {state.kind === "ready" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onReady(state.session, state.profile);
          }}
          className="flex flex-col gap-5"
        >
          <p>
            Tu réserves en tant que{" "}
            <strong>
              {state.profile.firstName} {state.profile.lastName}
            </strong>{" "}
            (<span className="[overflow-wrap:anywhere]">{state.profile.email}</span>).
          </p>
          <p>
            <Button variant="secondary" onClick={() => void switchAccount()}>
              Ce n'est pas moi
            </Button>
          </p>
          <StepActions onBack={onBack} submitLabel="Continuer" />
        </form>
      )}
    </StepFrame>
  );
}
