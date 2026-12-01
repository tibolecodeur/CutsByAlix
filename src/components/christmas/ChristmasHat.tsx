/**
 * Bonnet de Noël posé sur la lettre « C » du logo du hero.
 *
 * Forme d'après l'image fournie par Thibault (2026-11-25), retournée pour que la pointe et le
 * pompon retombent à GAUCHE. Rendu « réaliste » demandé par Alix le 2026-12-01 (plus de
 * contour noir façon dessin animé) : velours rouge ombré en dégradés (lustre sur le dôme,
 * ombre dans le pli et sur les bords), fourrure et pompon duveteux. Le duvet vient d'un
 * filtre SVG FIXE (bruit + déplacement des bords : aucun flou, rien d'animé), calculé une
 * seule fois par le navigateur.
 *
 * Utilisation : à placer DANS le `<span>` de la lettre « C » (position relative,
 * inline-block). Taille et position en `em` : elles suivent la taille de police du logo, donc
 * le bonnet reste calé sur la lettre à toutes les tailles d'écran. Légèrement incliné,
 * décoratif (aria-hidden), il ne capte ni clic ni doigt (pointer-events: none).
 */
export function ChristmasHat() {
  return (
    <svg
      aria-hidden="true"
      data-testid="christmas-hat"
      viewBox="0 0 210 130"
      // Position et taille en em (voir plus haut), réglées sur captures.
      className="pointer-events-none absolute -top-[0.12em] -left-[0.1em] w-[0.68em] -rotate-[8deg] overflow-visible"
    >
      <defs>
        {/* Velours : rouge vif dans la lumière (haut à droite), bordeaux dans l'ombre. */}
        <linearGradient id="hat-velvet" x1="0.9" y1="0.1" x2="0.1" y2="0.9">
          <stop offset="0%" stopColor="#b10f24" />
          <stop offset="30%" stopColor="#e0243b" />
          <stop offset="62%" stopColor="#b5122a" />
          <stop offset="100%" stopColor="#5e0613" />
        </linearGradient>
        {/* Lustre du velours sur le dôme. */}
        <radialGradient id="hat-sheen" cx="62%" cy="22%" r="42%">
          <stop offset="0%" stopColor="#ff6b7d" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#ff6b7d" stopOpacity="0" />
        </radialGradient>
        {/* Creux du pli sous la pointe. */}
        <linearGradient id="hat-fold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4a0410" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#7d0a1c" stopOpacity="0" />
        </linearGradient>
        {/* Fourrure : blanc cassé, ombrée vers le bas. */}
        <linearGradient id="hat-fur" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#f6efe6" />
          <stop offset="100%" stopColor="#cdbfae" />
        </linearGradient>
        <radialGradient id="hat-pompom" cx="38%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="60%" stopColor="#f1e8dc" />
          <stop offset="100%" stopColor="#bfae99" />
        </radialGradient>
        {/* Duvet : bords de la fourrure effilochés par un bruit fixe, et grain de poils. */}
        <filter id="hat-fluff" x="-15%" y="-25%" width="130%" height="150%">
          <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="4" />
          <feDisplacementMap
            in="SourceGraphic"
            scale="7"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <filter id="hat-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="9" />
          <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.9 -0.35" />
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
      </defs>

      {/* Corps : dôme qui monte à droite, pointe qui retombe à gauche, derrière le bord. */}
      <path
        d="M196 74 C 196 38, 160 10, 112 10 C 74 10, 44 26, 28 50 C 18 66, 12 86, 12 104 L 26 104 C 30 90, 38 80, 52 74 Z"
        fill="url(#hat-velvet)"
      />
      <path
        d="M196 74 C 196 38, 160 10, 112 10 C 74 10, 44 26, 28 50 C 18 66, 12 86, 12 104 L 26 104 C 30 90, 38 80, 52 74 Z"
        fill="url(#hat-sheen)"
      />
      {/* Pli plus sombre sous la pointe, en dégradé (pas de forme découpée). */}
      <path
        d="M44 36 C 32 50, 24 70, 22 96 C 30 80, 40 68, 56 60 C 50 52, 46 44, 44 36 Z"
        fill="url(#hat-fold)"
      />
      {/* Ombre portée de la fourrure sur le velours. */}
      <path
        d="M40 70 C 84 52, 150 48, 194 58"
        fill="none"
        stroke="#3e0410"
        strokeOpacity="0.35"
        strokeWidth="8"
        strokeLinecap="round"
      />
      {/* Bord en fourrure : croissant, bords duveteux, grain de poils par-dessus. */}
      <g filter="url(#hat-fluff)">
        <path
          d="M34 74 C 78 54, 152 50, 196 62 C 208 66, 208 88, 196 90 C 152 80, 80 84, 40 102 C 26 106, 18 80, 34 74 Z"
          fill="url(#hat-fur)"
        />
        {/* Pompon au bout de la pointe, à gauche, sous le bord. */}
        <circle cx="18" cy="112" r="14.5" fill="url(#hat-pompom)" />
      </g>
      <g filter="url(#hat-grain)" opacity="0.35">
        <path
          d="M34 74 C 78 54, 152 50, 196 62 C 208 66, 208 88, 196 90 C 152 80, 80 84, 40 102 C 26 106, 18 80, 34 74 Z"
          fill="#8a7763"
        />
        <circle cx="18" cy="112" r="14" fill="#8a7763" />
      </g>
    </svg>
  );
}
