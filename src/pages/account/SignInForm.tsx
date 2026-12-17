import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { ErrorMessage } from "@/components/StatusMessage";
import { Turnstile } from "@/components/Turnstile";
import {
  CODE_LENGTH,
  CustomerAuthError,
  requestCode,
  verifyCode,
  type CustomerAuthErrorCode,
  type CustomerSession,
} from "@/features/account/auth";
import { focusAndReveal, focusAndRevealById } from "@/lib/focus";
import { turnstileSiteKey } from "@/lib/turnstile";

/**
 * Connexion par code (ADR 0016), en deux écrans : l'e-mail, puis le code reçu.
 * Le même message s'affiche que l'adresse ait déjà un compte ou non : on ne révèle rien.
 */

const MESSAGES: Record<CustomerAuthErrorCode, string> = {
  invalid_email: "Cet e-mail ne semble pas valide. Exemple : prenom@exemple.fr.",
  invalid_code: "Ce code est faux ou a expiré. Vérifie-le, ou demande un nouveau code.",
  too_many_attempts: "Trop d'essais. Attends une minute, puis réessaie.",
  captcha: "La vérification anti-robot a échoué. Réessaie.",
  network: "Connexion impossible pour le moment. Vérifie ta connexion, puis réessaie.",
  unknown: "Connexion impossible pour le moment. Réessaie dans un instant.",
};

type SignInFormProps = {
  /** Préfixe des `id` HTML (deux formulaires ne doivent jamais partager un id). */
  idPrefix: string;
  onSignedIn: (session: CustomerSession) => void;
};

export function SignInForm({ idPrefix, onSignedIn }: SignInFormProps) {
  const [phase, setPhase] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const captchaRequired = turnstileSiteKey() !== null;
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaUnavailable, setCaptchaUnavailable] = useState(false);
  // Un jeton Turnstile ne sert qu'une fois. Changer la `key` du widget le fait redessiner par
  // React (démonté puis remonté), ce qui redonne un jeton neuf.
  const [captchaRound, setCaptchaRound] = useState(0);
  const codeInput = useRef<HTMLInputElement>(null);

  const emailId = `${idPrefix}-email`;
  const codeId = `${idPrefix}-code`;
  const sentToId = `${idPrefix}-sent-to`;

  // Changement d'écran (e-mail ↔ code) : le formulaire précédent disparaît avec le bouton qui
  // avait le focus. On le pose sur le champ du nouvel écran (pas au premier affichage : la page
  // ou l'étape gère déjà son propre focus).
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (phase === "code") focusAndReveal(codeInput.current);
    else focusAndRevealById(emailId);
  }, [phase, emailId]);

  function fail(caught: unknown, field: CustomerAuthErrorCode[]) {
    const reason = caught instanceof CustomerAuthError ? caught.code : "unknown";
    if (field.includes(reason)) {
      setFieldError(MESSAGES[reason]);
      setError(undefined);
    } else {
      setError(MESSAGES[reason]);
    }
  }

  async function handleEmail(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFieldError(undefined);
    setError(undefined);
    try {
      const cleaned = await requestCode(email, captchaToken ?? undefined);
      setSentTo(cleaned);
      setCode("");
      setPhase("code");
    } catch (caught) {
      fail(caught, ["invalid_email"]);
      // Le jeton a été consommé : nouveau widget, nouveau jeton.
      setCaptchaToken(null);
      setCaptchaRound((round) => round + 1);
      focusAndRevealById(emailId);
    } finally {
      setBusy(false);
    }
  }

  async function handleCode(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFieldError(undefined);
    setError(undefined);
    try {
      onSignedIn(await verifyCode(sentTo, code));
    } catch (caught) {
      fail(caught, ["invalid_code"]);
      focusAndReveal(codeInput.current);
      setBusy(false);
    }
  }

  if (phase === "email") {
    const waitingForCaptcha = captchaRequired && captchaToken === null;
    return (
      <form onSubmit={handleEmail} noValidate className="flex flex-col gap-5">
        <p>
          Pas de mot de passe : on t'envoie un code à {CODE_LENGTH} chiffres par e-mail. Si tu n'as
          pas encore de compte, il est créé à ce moment-là.
        </p>
        <Field
          id={emailId}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          label="Ton e-mail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldError}
          maxLength={254}
        />
        <Turnstile
          key={captchaRound}
          onToken={setCaptchaToken}
          onLoadError={() => setCaptchaUnavailable(true)}
        />
        {captchaUnavailable && (
          <ErrorMessage>
            La vérification anti-robot ne se charge pas. Vérifie ta connexion ou désactive ton
            bloqueur de publicités pour ce site, puis recharge la page.
          </ErrorMessage>
        )}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <p>
          <Button type="submit" disabled={busy || waitingForCaptcha} className="w-full sm:w-auto">
            {busy ? "Envoi…" : "Recevoir mon code"}
          </Button>
        </p>
      </form>
    );
  }

  return (
    <form onSubmit={handleCode} noValidate className="flex flex-col gap-5">
      <p id={sentToId} role="status">
        Code envoyé à <strong className="[overflow-wrap:anywhere]">{sentTo}</strong>. Pense à
        regarder dans tes spams. Il est valable 10 minutes.
      </p>
      <Field
        ref={codeInput}
        id={codeId}
        name="code"
        type="text"
        inputMode="numeric"
        // Sur iPhone et Android, le clavier propose le code reçu par e-mail ou SMS.
        autoComplete="one-time-code"
        pattern="[0-9]*"
        label="Code reçu"
        describedBy={sentToId}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, "").slice(0, CODE_LENGTH))}
        error={fieldError}
        maxLength={CODE_LENGTH}
      />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex flex-col-reverse gap-3 sm:flex-row">
        <Button
          variant="secondary"
          onClick={() => {
            setPhase("email");
            setFieldError(undefined);
            setError(undefined);
            setCaptchaToken(null);
          }}
          className="w-full sm:w-auto"
        >
          Changer d'e-mail ou renvoyer
        </Button>
        <Button type="submit" disabled={busy} className="w-full sm:w-auto">
          {busy ? "Vérification…" : "Valider le code"}
        </Button>
      </div>
    </form>
  );
}
