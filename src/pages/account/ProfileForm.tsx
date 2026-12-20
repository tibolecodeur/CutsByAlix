import { useEffect, useState, type SubmitEvent } from "react";
import { Link } from "react-router";
import { Button } from "@/components/Button";
import { Choice } from "@/components/Choice";
import { Field } from "@/components/Field";
import { ErrorMessage } from "@/components/StatusMessage";
import { saveMyProfile, type CustomerProfile } from "@/features/account/data";
import {
  validateProfile,
  type ProfileErrors,
  type ProfileForm as ProfileFormValues,
} from "@/features/account/validation";
import { BookingError } from "@/features/booking/data";
import { focusAndRevealById } from "@/lib/focus";
import { GroupError } from "@/pages/booking/StepFrame";

type ProfileFormProps = {
  idPrefix: string;
  /** Profil existant (modification) ; `null` à la première connexion (consentement demandé). */
  initial: CustomerProfile | null;
  submitLabel: string;
  onSaved: (profile: CustomerProfile) => void;
  /** Session expirée pendant la saisie : le parent repasse par la connexion. */
  onSignedOut: () => void;
  onCancel?: () => void;
  /** Le formulaire s'ouvre à la demande (« Modifier ») : le focus va sur le premier champ. */
  focusOnMount?: boolean;
};

/** Profil du client : prénom, nom, téléphone facultatif (ADR 0016). Rien d'autre. */
export function ProfileForm(props: ProfileFormProps) {
  const creating = props.initial === null;
  const [form, setForm] = useState<ProfileFormValues>({
    firstName: props.initial?.firstName ?? "",
    lastName: props.initial?.lastName ?? "",
    phone: props.initial?.phone ?? "",
    consent: false,
  });
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const ids = {
    firstName: `${props.idPrefix}-first-name`,
    lastName: `${props.idPrefix}-last-name`,
    phone: `${props.idPrefix}-phone`,
    consent: `${props.idPrefix}-consent`,
  };

  // Notion React : un effet avec `[]` ne tourne qu'au premier affichage du formulaire.
  useEffect(() => {
    if (props.focusOnMount) focusAndRevealById(`${props.idPrefix}-first-name`);
  }, [props.focusOnMount, props.idPrefix]);

  function update<K extends keyof ProfileFormValues>(key: K, value: ProfileFormValues[K]) {
    setForm({ ...form, [key]: value });
    if (errors[key]) setErrors({ ...errors, [key]: undefined });
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const found = validateProfile(form, creating);
    setErrors(found);
    const firstInvalid = (Object.keys(ids) as (keyof typeof ids)[]).find((k) => found[k]);
    if (firstInvalid) {
      focusAndRevealById(ids[firstInvalid]);
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      props.onSaved(await saveMyProfile(form));
    } catch (caught) {
      const code = caught instanceof BookingError ? caught.code : "unknown";
      if (code === "not_signed_in") {
        props.onSignedOut();
        return;
      }
      setError(
        code === "invalid_input"
          ? "Certaines informations ne sont pas acceptées. Vérifie ton prénom, ton nom et ton téléphone."
          : "Enregistrement impossible pour le moment. Vérifie ta connexion, puis réessaie.",
      );
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      <Field
        id={ids.firstName}
        name="firstName"
        type="text"
        autoComplete="given-name"
        label="Prénom"
        value={form.firstName}
        onChange={(e) => update("firstName", e.target.value)}
        error={errors.firstName}
        maxLength={50}
      />
      <Field
        id={ids.lastName}
        name="lastName"
        type="text"
        autoComplete="family-name"
        label="Nom"
        value={form.lastName}
        onChange={(e) => update("lastName", e.target.value)}
        error={errors.lastName}
        maxLength={50}
      />
      <Field
        id={ids.phone}
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        label="Téléphone (facultatif)"
        hint="Pour qu'Alix puisse te prévenir en cas d'imprévu."
        value={form.phone}
        onChange={(e) => update("phone", e.target.value)}
        error={errors.phone}
        maxLength={20}
      />
      {creating && (
        <div className="flex flex-col gap-2">
          <Choice
            id={ids.consent}
            type="checkbox"
            name="consent"
            checked={form.consent}
            onChange={(e) => update("consent", e.target.checked)}
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby={errors.consent ? `${ids.consent}-error` : undefined}
          >
            J'accepte que ces informations servent à gérer mes rendez-vous et mon historique chez
            CutsByAlix.
          </Choice>
          <GroupError id={`${ids.consent}-error`} message={errors.consent} />
          <p>
            <Link
              to="/politique-confidentialite"
              className="link inline-flex min-h-tap items-center"
            >
              Lire la politique de confidentialité
            </Link>
          </p>
        </div>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex flex-col-reverse gap-3 sm:flex-row">
        {props.onCancel && (
          <Button variant="secondary" onClick={props.onCancel} className="w-full sm:w-auto">
            Annuler
          </Button>
        )}
        <Button type="submit" disabled={saving} className="w-full sm:w-auto">
          {saving ? "Enregistrement…" : props.submitLabel}
        </Button>
      </div>
    </form>
  );
}
