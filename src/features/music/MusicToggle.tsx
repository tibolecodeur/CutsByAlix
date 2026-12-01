import { useEffect, useSyncExternalStore } from "react";
import { backgroundMusic, type MusicPlayer } from "@/features/music/backgroundMusic";
import { cx } from "@/lib/cx";

/**
 * Haut-parleur dessiné à la main (SVG, aucune librairie d'icônes ni emoji) : avec deux ondes
 * quand la musique joue, barré d'une croix quand elle est coupée. Couleur du texte autour
 * (`currentColor`) : blanc sur la vidéo, noir sur l'en-tête blanc.
 */
function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Corps du haut-parleur : aimant (rectangle) et pavillon (trapèze). */}
      <path d="M3.5 9.5h3.2L11.5 5.5v13l-4.8-4H3.5z" fill="currentColor" fillOpacity="0.15" />
      {on ? (
        <>
          <path d="M15 9.2a4 4 0 0 1 0 5.6" />
          <path d="M17.6 6.6a7.6 7.6 0 0 1 0 10.8" />
        </>
      ) : (
        <path d="M15.5 9.5l5 5M20.5 9.5l-5 5" />
      )}
    </svg>
  );
}

/**
 * Bouton de la musique de fond, dans l'en-tête de la vitrine et de l'admin. Il lance aussi
 * le lecteur au premier affichage (`init`, sans effet les fois suivantes) : la musique part
 * dès l'arrivée si le navigateur l'autorise, sinon au premier geste du visiteur.
 *
 * Accessibilité : bouton bascule (`aria-pressed`), nom fixe « Musique de fond » ; il vient
 * tôt dans l'ordre de tabulation, pour couper le son vite (WCAG 1.4.2).
 */
export function MusicToggle({
  className,
  player = backgroundMusic,
}: {
  className?: string;
  player?: MusicPlayer;
}) {
  const status = useSyncExternalStore(player.subscribe, player.getStatus);
  const isOn = status === "playing";

  useEffect(() => {
    void player.init();
  }, [player]);

  return (
    <button
      type="button"
      data-music-toggle
      aria-pressed={isOn}
      aria-label="Musique de fond"
      title={isOn ? "Couper la musique" : "Mettre la musique"}
      onClick={() => void player.toggle()}
      className={cx("inline-flex min-h-tap min-w-tap items-center justify-center", className)}
    >
      <SpeakerIcon on={isOn} />
    </button>
  );
}
