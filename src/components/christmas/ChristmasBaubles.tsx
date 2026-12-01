import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

/**
 * Boules de Noël des pages hors accueil (réserver, annuler, conditions, pages légales, 404),
 * ACCROCHÉES À LA GUIRLANDE de l'en-tête : chaque fil part du point le plus bas d'un feston
 * de la guirlande (entre deux ampoules) et descend dans la marge haute de la page, au-dessus du
 * titre (jamais dessus). Quelques étoiles dorées scintillent autour.
 *
 * Mouvement naturel : chaque boule se balance de gauche à droite avec sa propre amplitude, sa
 * propre durée et son propre point de départ (index.css `bauble-swing`, rotation depuis le
 * haut du fil : `transform` seulement). Elles ne vont donc jamais toutes du même côté.
 * Mouvements réduits : la règle globale les arrête (boules immobiles).
 *
 * Décoratives : ni clic, ni doigt, ni lecteur d'écran.
 */

/** Géométrie de la guirlande (ChristmasGarland) : un feston tous les 72 px, depuis le bord
 *  gauche de l'écran ; son point le plus bas est au milieu, 12,5 px sous le haut de la
 *  guirlande, qui mesure 36 px (2,25 rem) et finit pile en haut de la page. */
const SWAG_WIDTH = 72;
const WIRE_LOW_X = 36;
const WIRE_ABOVE_PAGE = 36 - 12.5;

/**
 * Boules en verre laqué (version « réaliste » demandée par Alix le 2026-12-01) : teinte
 * claire (reflet de la lumière), teinte de base, ombre profonde (côté opposé à la lumière) ;
 * fil (px), diamètre (px), amplitude (°), durée (s), décalage (s).
 */
const BAUBLES = [
  {
    light: "#ff8a7a",
    base: "#c8161d",
    deep: "#4a0508",
    string: 14,
    size: 34,
    amp: 6,
    duration: 3.6,
    delay: -0.4,
  },
  {
    light: "#fff0b3",
    base: "#d9a011",
    deep: "#5a3a02",
    string: 30,
    size: 26,
    amp: 8,
    duration: 2.9,
    delay: -2.1,
  },
  {
    light: "#7fe0a0",
    base: "#127a38",
    deep: "#032612",
    string: 6,
    size: 30,
    amp: 5,
    duration: 3.3,
    delay: -1.2,
  },
] as const;

/** Reflets de lumière (étoiles d'avant) : position (px) par rapport à la première boule,
 *  taille, décalage (s). */
const STARS = [
  { dx: -34, top: 62, size: 14, delay: 0 },
  { dx: 40, top: 86, size: 10, delay: -0.7 },
  { dx: 176, top: 70, size: 12, delay: -1.3 },
] as const;

/** Placement par défaut (écran de 375 px) avant la mesure, et dans les tests (jsdom). */
const DEFAULT_ANCHORS = [180, 252, 324];

/**
 * Points d'accroche : les 3 derniers points bas de feston qui tombent dans la colonne de
 * contenu (bord droit du titre), pour que les boules restent au-dessus du texte de la page.
 */
function anchorsFor(columnRight: number): number[] {
  if (columnRight <= 0) return DEFAULT_ANCHORS;
  const last = Math.floor((columnRight - 20 - WIRE_LOW_X) / SWAG_WIDTH);
  const first = Math.max(0, last - 2);
  return [first, first + 1, first + 2].map((k) => WIRE_LOW_X + k * SWAG_WIDTH);
}

/**
 * Boule de Noël en verre : ombrage sphérique (lumière en haut à gauche, ombre profonde en bas
 * à droite), lumière renvoyée sur le bord opposé, reflet net d'une fenêtre, attache en métal
 * doré strié avec son anneau. Aucun contour : le volume vient uniquement des dégradés.
 */
function Bauble({
  light,
  base,
  deep,
  size,
  id,
}: {
  light: string;
  base: string;
  deep: string;
  size: number;
  id: string;
}) {
  return (
    <svg width={size} height={size + 8} viewBox="0 0 40 48" className="block overflow-visible">
      <defs>
        <radialGradient id={`${id}-glass`} cx="36%" cy="34%" r="72%" fx="32%" fy="30%">
          <stop offset="0%" stopColor={light} />
          <stop offset="30%" stopColor={base} />
          <stop offset="78%" stopColor={deep} />
          <stop offset="100%" stopColor={deep} />
        </radialGradient>
        {/* Lumière renvoyée par la pièce sur le bas de la boule. */}
        <radialGradient id={`${id}-bounce`} cx="68%" cy="86%" r="40%">
          <stop offset="0%" stopColor={light} stopOpacity="0.55" />
          <stop offset="100%" stopColor={light} stopOpacity="0" />
        </radialGradient>
        {/* Reflet net (fenêtre) : blanc franc qui s'estompe. */}
        <radialGradient id={`${id}-shine`} cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="70%" stopColor="#ffffff" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        {/* Métal doré de l'attache, strié verticalement. */}
        <linearGradient id={`${id}-cap`} x1="0" x2="1">
          <stop offset="0%" stopColor="#6b4e12" />
          <stop offset="30%" stopColor="#f3d27a" />
          <stop offset="55%" stopColor="#b48a2c" />
          <stop offset="80%" stopColor="#f8e3a3" />
          <stop offset="100%" stopColor="#5c420e" />
        </linearGradient>
      </defs>
      {/* Anneau de l'attache. */}
      <ellipse cx="20" cy="2.6" rx="2.4" ry="2.2" fill="none" stroke="#a7822a" strokeWidth="1" />
      {/* Boule. */}
      <circle cx="20" cy="28" r="19" fill={`url(#${id}-glass)`} />
      <circle cx="20" cy="28" r="19" fill={`url(#${id}-bounce)`} />
      {/* Reflet principal (fenêtre), et petit point de lumière. */}
      <ellipse
        cx="13.2"
        cy="19.5"
        rx="4.6"
        ry="6.6"
        fill={`url(#${id}-shine)`}
        transform="rotate(-32 13.2 19.5)"
      />
      <circle cx="10.6" cy="27.4" r="1.1" fill="#ffffff" fillOpacity="0.6" />
      {/* Attache : collerette et stries. */}
      <path d="M14.6 6.2h10.8l-0.6 5.6h-9.6z" fill={`url(#${id}-cap)`} />
      <g stroke="#5c420e" strokeOpacity="0.55" strokeWidth="0.5">
        <path d="M17 6.4v5.2M19.4 6.4v5.3M21.8 6.4v5.3M24 6.4v5.2" />
      </g>
      <ellipse cx="20" cy="11.8" rx="4.9" ry="1" fill="#000000" fillOpacity="0.25" />
    </svg>
  );
}

/**
 * Reflet de lumière qui scintille dans le décor (remplace les étoiles plates) : point
 * lumineux doré et quatre rayons fins qui s'effilent, comme un reflet sur une guirlande.
 */
function Star({ size, id }: { size: number; id: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="block">
      <defs>
        <radialGradient id={id}>
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="25%" stopColor="#ffe08a" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#e0a400" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="6" fill={`url(#${id})`} />
      <path
        d="M12 0.5 L12.7 11.3 L23.5 12 L12.7 12.7 L12 23.5 L11.3 12.7 L0.5 12 L11.3 11.3 Z"
        fill="#e9b52a"
        fillOpacity="0.85"
      />
    </svg>
  );
}

export function ChristmasBaubles() {
  const ref = useRef<HTMLDivElement>(null);
  const [anchors, setAnchors] = useState<number[]>(DEFAULT_ANCHORS);

  // useLayoutEffect : on mesure la page AVANT que le navigateur l'affiche (pas de saut visible
  // des boules), puis à chaque changement de largeur (rotation du téléphone, fenêtre).
  useLayoutEffect(() => {
    const decor = ref.current;
    // La colonne de contenu est la bande sœur du décor (le conteneur du titre).
    const column = decor?.nextElementSibling;
    if (!decor || !column) return;
    function measure() {
      const decorBox = decor!.getBoundingClientRect();
      const columnBox = column!.getBoundingClientRect();
      const paddingRight = parseFloat(getComputedStyle(column!).paddingRight) || 0;
      setAnchors(anchorsFor(columnBox.right - paddingRight - decorBox.left));
    }
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-testid="christmas-baubles"
      // Du fil de la guirlande (au-dessus de la page) jusqu'au haut du titre : la marge haute
      // de l'en-tête de page. Les fils s'allongent sur desktop, où la marge est plus grande.
      className="pointer-events-none absolute inset-x-0 h-[calc(var(--spacing-section)+23.5px)] overflow-hidden md:h-[calc(var(--spacing-section-lg)+23.5px)] md:[--bauble-extra:1.5rem]"
      style={{ top: -WIRE_ABOVE_PAGE }}
    >
      {STARS.map((star, index) => (
        <span
          key={index}
          className="christmas-star absolute"
          style={
            {
              left: anchors[0]! + star.dx,
              top: star.top,
              "--twinkle-delay": `${star.delay}s`,
            } as CSSProperties
          }
        >
          <Star size={star.size} id={`glint-${index}`} />
        </span>
      ))}
      {BAUBLES.map((bauble, index) => (
        <span
          key={index}
          className="bauble-swing absolute top-0 flex flex-col items-center"
          style={
            {
              left: anchors[index]! - bauble.size / 2,
              width: bauble.size,
              "--swing-amp": `${bauble.amp}deg`,
              "--swing-duration": `${bauble.duration}s`,
              "--swing-delay": `${bauble.delay}s`,
            } as CSSProperties
          }
        >
          {/* Crochet posé sur le fil de la guirlande, puis le fil de la boule. */}
          <span className="block size-[5px] -translate-y-[2px] rounded-full border border-[#a7822a]" />
          <span
            className="block w-px bg-[#b8933a]/80"
            style={{ height: `calc(${bauble.string}px + var(--bauble-extra, 0px))` }}
          />
          <Bauble
            light={bauble.light}
            base={bauble.base}
            deep={bauble.deep}
            size={bauble.size}
            id={`bauble-${index}`}
          />
        </span>
      ))}
    </div>
  );
}
