import { useEffect, useEffectEvent, useRef } from "react";
import { turnstileSiteKey } from "@/lib/turnstile";

/**
 * Captcha Cloudflare Turnstile (décision du 2026-12-17, ADR 0016), affiché seulement si la clé
 * de site `VITE_TURNSTILE_SITE_KEY` est définie. Il protège la demande de code de connexion :
 * sans lui, un robot pourrait épuiser le quota d'e-mails et bloquer toutes les réservations.
 *
 * Le script de Cloudflare n'est chargé QUE sur l'écran de connexion (pas sur la vitrine), à la
 * première utilisation. Il est autorisé dans la CSP (`public/_headers`). Le jeton obtenu est
 * transmis à Supabase Auth, qui le vérifie avec la clé secrète.
 *
 * Notion React : `useRef` garde une référence vers le `<div>` réel du DOM (comme un
 * `getElementById`), pour que le script de Cloudflare y dessine son widget ; `useEffect` lance
 * ce dessin APRÈS l'affichage, et son « nettoyage » retire le widget quand l'écran change.
 * `useEffectEvent` donne au widget la DERNIÈRE version des fonctions du parent sans le
 * redessiner à chaque frappe.
 */

type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      language?: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile"));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("turnstile"));
    };
    document.head.append(script);
  });
  return scriptPromise;
}

type TurnstileProps = {
  /** Nouveau jeton, ou `null` quand il expire ou que le widget échoue. */
  onToken: (token: string | null) => void;
  /** Le script n'a pas pu être chargé (réseau, bloqueur) : le parent affiche un message. */
  onLoadError: () => void;
};

export function Turnstile({ onToken, onLoadError }: TurnstileProps) {
  const container = useRef<HTMLDivElement>(null);
  const siteKey = turnstileSiteKey();
  const emitToken = useEffectEvent((token: string | null) => onToken(token));
  const emitLoadError = useEffectEvent(() => onLoadError());

  useEffect(() => {
    if (!siteKey || !container.current) return;
    const element = container.current;
    let widgetId: string | null = null;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled) return;
        widgetId = api.render(element, {
          sitekey: siteKey,
          language: "fr",
          callback: (token) => emitToken(token),
          "expired-callback": () => emitToken(null),
          "error-callback": () => emitToken(null),
        });
      })
      .catch(() => {
        if (!cancelled) emitLoadError();
      });
    return () => {
      cancelled = true;
      if (widgetId !== null) window.turnstile?.remove(widgetId);
    };
  }, [siteKey]);

  if (!siteKey) return null;
  return <div ref={container} className="min-h-[65px]" />;
}
