import type { CSSProperties } from "react";
import { usePrefersReducedMotion } from "@/lib/usePrefersReducedMotion";

/** Nombre de flocons : tous à partir de md, les MOBILE_COUNT premiers sur téléphone. */
const FLAKE_COUNT = 64;
const MOBILE_COUNT = 36;

/**
 * Trois profondeurs, comme une vraie chute de neige vue de près (version « réaliste » demandée
 * par Alix le 2026-12-01, à la place des cristaux dessinés) :
 * - loin : poussière de neige, minuscule, lente, plus transparente ;
 * - milieu : flocons moyens ;
 * - près : gros flocons duveteux, plus rapides, qui se balancent plus et tournent lentement.
 * Part de chaque profondeur, taille (px), durée de chute (s), balancement (px), opacité.
 */
const DEPTHS = [
  { share: 0.45, size: [2, 3.5], duration: [16, 24], sway: [6, 14], opacity: [0.5, 0.75] },
  { share: 0.35, size: [4, 6.5], duration: [11, 16], sway: [14, 28], opacity: [0.8, 0.95] },
  { share: 0.2, size: [8, 12], duration: [7, 10], sway: [26, 48], opacity: [0.9, 1] },
] as const;

/** Formes irrégulières des gros flocons (border-radius) : jamais un rond parfait. */
const SHAPES = [
  "48% 52% 44% 56% / 54% 46% 56% 44%",
  "56% 44% 52% 48% / 46% 56% 44% 54%",
  "44% 56% 58% 42% / 52% 44% 56% 48%",
] as const;

type Flake = {
  left: number; // % de la largeur
  size: number; // px
  duration: number; // s, durée de la chute
  delay: number; // s, négatif : le flocon est déjà en route au chargement
  sway: number; // px, amplitude du balancement
  drift: number; // px, dérive du vent sur toute la chute
  spin: number; // deg, rotation sur toute la chute (gros flocons seulement)
  shape: string;
  alt: boolean; // seconde trajectoire
  opacity: number;
};

/**
 * Suite pseudo-aléatoire FIXE (même rendu à chaque visite, tests stables) : un générateur
 * congruentiel simple, graine constante. Ce n'est pas de la cryptographie, juste une
 * répartition qui a l'air naturelle.
 */
function makeFlakes(): Flake[] {
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const between = ([min, max]: readonly [number, number]) =>
    Math.round((min + next() * (max - min)) * 10) / 10;

  return Array.from({ length: FLAKE_COUNT }, (_, index) => {
    // Profondeur tirée au sort selon sa part : les mobiles ont donc les trois profondeurs.
    const roll = next();
    const depthIndex =
      roll < DEPTHS[0].share ? 0 : roll < DEPTHS[0].share + DEPTHS[1].share ? 1 : 2;
    const depth = DEPTHS[depthIndex]!;
    const near = depthIndex === 2;
    const duration = between(depth.duration);
    return {
      left: Math.round(next() * 1000) / 10,
      size: between(depth.size),
      duration,
      delay: -Math.round(next() * duration * 10) / 10,
      sway: between(depth.sway),
      // Vent léger vers la droite, plus sensible sur les flocons proches.
      drift: Math.round((near ? 30 : 12) + next() * (near ? 50 : 30)),
      spin: near ? Math.round(90 + next() * 180) * (index % 2 ? 1 : -1) : 0,
      shape: near ? SHAPES[index % SHAPES.length]! : "50%",
      alt: index % 2 === 1,
      opacity: between(depth.opacity),
    };
  });
}

const FLAKES = makeFlakes();

/**
 * Neige qui tombe sur les pages publiques (Noël). Calque fixe, décoratif : invisible pour les
 * lecteurs d'écran, il ne capte ni les clics ni le doigt. UNE seule animation `transform` par
 * flocon (index.css, `snow-fall`) : chute, vent, balancement et rotation ensemble.
 * Au-dessus de l'en-tête (z-45) : sinon son verre dépoli serait recalculé à chaque image tant
 * qu'un flocon passe derrière. Rien du tout si l'utilisateur a demandé moins d'animations.
 */
export function Snowfall() {
  const reducedMotion = usePrefersReducedMotion();
  if (reducedMotion) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="snowfall"
      // h-lvh : la plus grande hauteur d'écran (barre d'adresse rentrée) ; la chute n'est
      // pas recalculée quand la barre d'adresse du téléphone apparaît ou disparaît.
      className="pointer-events-none fixed inset-x-0 top-0 z-[45] h-lvh overflow-hidden [contain:strict]"
    >
      {FLAKES.map((flake, index) => (
        <span
          key={index}
          className={index < MOBILE_COUNT ? "snowflake" : "snowflake hidden md:block"}
          // Variables CSS lues par index.css. React les pose par le DOM (element.style), ce
          // que la CSP autorise, contrairement à un attribut style écrit dans le HTML.
          style={
            {
              left: `${flake.left}%`,
              width: flake.size,
              height: flake.size,
              opacity: flake.opacity,
              "--snow-path": flake.alt ? "snow-fall-alt" : "snow-fall",
              "--snow-duration": `${flake.duration}s`,
              "--snow-delay": `${flake.delay}s`,
              "--snow-sway": `${flake.sway}px`,
              "--snow-drift": `${flake.drift}px`,
              "--snow-spin": `${flake.spin}deg`,
              "--snow-shape": flake.shape,
            } as CSSProperties
          }
        >
          <span className="snowflake-body" />
        </span>
      ))}
    </div>
  );
}
