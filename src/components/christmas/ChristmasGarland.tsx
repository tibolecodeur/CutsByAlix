import type { CSSProperties } from "react";

/**
 * Couleurs d'une guirlande classique d'ampoules en verre (exception saisonnière à la palette,
 * docs/DESIGN.md) : verre teinté éteint (`off`), verre allumé (`base`), cœur chauffé
 * (`core`, près du filament).
 */
const COLORS = [
  { off: "#5e1015", base: "#e0262c", core: "#ffd7b8" },
  { off: "#6a4a08", base: "#f5a40c", core: "#fff4cf" },
  { off: "#0d3d20", base: "#1aa14b", core: "#d9ffd9" },
  { off: "#0f2a5c", base: "#2a6fe8", core: "#dce9ff" },
] as const;

/**
 * Scintillement : chaque couleur est coupée en 2 calques qui ont chacun leur rythme (durée et
 * décalage, en secondes). Les ampoules d'une même couleur ne s'éteignent donc pas toutes
 * ensemble, comme sur une vraie guirlande.
 */
const RHYTHMS = [
  { blink: 5.2, delay: 0 },
  { blink: 6.7, delay: -2.3 },
] as const;

/** Un feston : le fil pend entre deux attaches, deux ampoules accrochées dessus. */
const SWAG_WIDTH = 72;
/** Festons dessinés : 44 × 72 px couvrent un écran de 3 000 px ; le surplus est coupé. */
const SWAG_COUNT = 44;
const WIDTH = SWAG_WIDTH * SWAG_COUNT;
const HEIGHT = 36;
/** Position (x, y) et inclinaison de chaque ampoule dans un feston, posée sur le fil. */
const BULBS_IN_SWAG = [
  { x: 20, y: 9.5, angle: 16 },
  { x: 52, y: 9.5, angle: -14 },
] as const;

type Bulb = {
  key: string;
  x: number;
  y: number;
  angle: number;
  color: number;
  rhythm: number;
};

const BULBS: Bulb[] = Array.from({ length: SWAG_COUNT }).flatMap((_, swag) =>
  BULBS_IN_SWAG.map((bulb, i) => {
    const index = swag * BULBS_IN_SWAG.length + i;
    return {
      key: `${swag}-${i}`,
      x: swag * SWAG_WIDTH + bulb.x,
      y: bulb.y,
      angle: bulb.angle,
      color: index % COLORS.length,
      // Une ampoule sur deux de chaque couleur change de rythme.
      rhythm: Math.floor(index / COLORS.length) % RHYTHMS.length,
    };
  }),
);

/** Ampoule C9 : verre en goutte, plus large en haut, pointe arrondie en bas (repère : douille). */
const BULB_PATH = "M-2.4 5.5 C-4.6 7.6 -4.4 12 -1.6 16.6 Q0 19 1.6 16.6 C4.4 12 4.6 7.6 2.4 5.5 Z";

const SVG_PROPS = {
  width: WIDTH,
  height: HEIGHT,
  viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
  className: "absolute top-0 left-0 block",
} as const;

const place = (bulb: Bulb) => `translate(${bulb.x} ${bulb.y}) rotate(${bulb.angle})`;

/**
 * Guirlande de Noël sous l'en-tête, dessinée comme une vraie guirlande d'ampoules (version
 * « réaliste » demandée par Alix le 2026-12-01) : fil vert torsadé, douilles en plastique
 * vert, ampoules C9 en verre teinté. Éteinte, une ampoule reste visible (verre sombre) ;
 * allumée, son cœur chauffe et un halo de sa couleur l'entoure.
 *
 * Performance mobile (revue design du 2026-11-25) : le dessin est FIXE. Le calque du fond
 * porte le fil, les douilles et les ampoules éteintes ; chaque couleur et chaque rythme a son
 * calque « allumé », et seule l'OPACITÉ de ces 8 calques HTML est animée (index.css,
 * `garland-layer`). Le navigateur les confie à la carte graphique : rien n'est redessiné
 * pendant le scintillement. Ampoules allumées et fixes si l'utilisateur a demandé moins
 * d'animations. Décorative : ni clic, ni doigt, ni lecteur d'écran.
 */
export function ChristmasGarland() {
  return (
    <div
      aria-hidden="true"
      data-testid="christmas-garland"
      className="pointer-events-none absolute inset-x-0 top-full h-9 overflow-hidden"
    >
      <svg {...SVG_PROPS}>
        <defs>
          {/* Douille en plastique vert, arrondie : sombre sur les bords, reflet au milieu. */}
          <linearGradient id="garland-socket" x1="0" x2="1">
            <stop offset="0%" stopColor="#0b2414" />
            <stop offset="45%" stopColor="#3d7550" />
            <stop offset="100%" stopColor="#0b2414" />
          </linearGradient>
          {COLORS.map((color, colorIndex) => (
            // Verre éteint : teinté, plus clair au centre, presque noir sur les bords.
            <radialGradient key={colorIndex} id={`garland-off-${colorIndex}`} cx="45%" cy="40%">
              <stop offset="0%" stopColor={color.base} stopOpacity="0.55" />
              <stop offset="60%" stopColor={color.off} />
              <stop offset="100%" stopColor="#0a0a0a" stopOpacity="0.9" />
            </radialGradient>
          ))}
        </defs>
        {/* Fil torsadé : deux brins vert foncé, et des reflets en pointillés pour la torsade. */}
        {Array.from({ length: SWAG_COUNT }, (_, swag) => {
          const d = `M${swag * SWAG_WIDTH} 3 q${SWAG_WIDTH / 2} 19 ${SWAG_WIDTH} 0`;
          return (
            <g key={swag} fill="none" strokeLinecap="round">
              <path d={d} stroke="#10291a" strokeWidth="2.4" />
              <path d={d} stroke="#4f8a62" strokeWidth="1" strokeDasharray="1.6 2.4" />
            </g>
          );
        })}
        {BULBS.map((bulb) => (
          <g key={bulb.key} transform={place(bulb)}>
            <path d={BULB_PATH} fill={`url(#garland-off-${bulb.color})`} />
            <rect x="-2.7" y="-0.5" width="5.4" height="6.5" rx="1.4" fill="url(#garland-socket)" />
            {/* Bague de la douille, et petit reflet blanc sur le verre (toujours visible). */}
            <rect x="-2.7" y="4.2" width="5.4" height="1.1" fill="#07170d" />
            <path
              d="M-2.1 8 C-2.7 10 -2.3 12.2 -1.2 14"
              stroke="#ffffff"
              strokeOpacity="0.7"
              strokeWidth="0.9"
              strokeLinecap="round"
              fill="none"
            />
          </g>
        ))}
      </svg>

      {COLORS.map((color, colorIndex) =>
        RHYTHMS.map((rhythm, rhythmIndex) => (
          <div
            key={`${colorIndex}-${rhythmIndex}`}
            className="garland-layer absolute inset-0"
            style={
              {
                "--twinkle-delay": `${rhythm.delay - colorIndex * 1.3}s`,
                "--blink-duration": `${rhythm.blink + colorIndex * 0.45}s`,
              } as CSSProperties
            }
          >
            <svg {...SVG_PROPS}>
              <defs>
                {/* Verre allumé : cœur chauffé près du filament, couleur saturée, bord plus
                    sombre (le verre est épais sur les côtés). */}
                <radialGradient id={`garland-lit-${colorIndex}`} cx="50%" cy="38%" r="62%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="22%" stopColor={color.core} />
                  <stop offset="60%" stopColor={color.base} />
                  <stop offset="100%" stopColor={color.off} />
                </radialGradient>
                {/* Halo : la lumière colorée qui déborde sur le mur (dégradé, sans flou). */}
                <radialGradient id={`garland-glow-${colorIndex}`}>
                  <stop offset="0%" stopColor={color.base} stopOpacity="0.42" />
                  <stop offset="45%" stopColor={color.base} stopOpacity="0.16" />
                  <stop offset="100%" stopColor={color.base} stopOpacity="0" />
                </radialGradient>
              </defs>
              {BULBS.filter((bulb) => bulb.color === colorIndex && bulb.rhythm === rhythmIndex).map(
                (bulb) => (
                  <g key={bulb.key} transform={place(bulb)}>
                    <circle cx="0" cy="11.5" r="13" fill={`url(#garland-glow-${colorIndex})`} />
                    <path d={BULB_PATH} fill={`url(#garland-lit-${colorIndex})`} />
                    <path
                      d="M-2.1 8 C-2.7 10 -2.3 12.2 -1.2 14"
                      stroke="#ffffff"
                      strokeOpacity="0.85"
                      strokeWidth="0.9"
                      strokeLinecap="round"
                      fill="none"
                    />
                  </g>
                ),
              )}
            </svg>
          </div>
        )),
      )}
    </div>
  );
}
