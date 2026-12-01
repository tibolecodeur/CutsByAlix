/**
 * Musique de fond du site (tout le site, admin compris : demande de Thibault du 2026-12-01).
 *
 * UN SEUL lecteur pour toute l'application, créé hors de React (un module, comme un singleton
 * Java ou un service Symfony) : la musique continue sans couper quand on change de page, même
 * entre la vitrine et l'admin, qui n'ont pas le même gabarit. Les composants s'y abonnent par
 * `useSyncExternalStore` (useBackgroundMusic.ts).
 *
 * Démarrage : on essaie de lancer la musique dès l'arrivée. Safari (iOS) et Chrome refusent
 * presque toujours un son lancé sans geste du visiteur ; dans ce cas, elle démarre au premier
 * toucher, clic ou touche du clavier, n'importe où sur la page. Le bouton de l'en-tête la
 * coupe ou la relance ; le choix « coupée » est mémorisé dans le navigateur.
 *
 * Volume : le fichier est DÉJÀ enregistré doucement (-36 LUFS, baissé de 26 dB ; -10 dB le 2026-12-01 = deux fois moins fort à l'oreille), car
 * Safari sur iPhone ignore `audio.volume`. Le fondu d'entrée ne joue donc qu'ailleurs.
 */

/** Fichiers servis par notre domaine : AAC (partout), puis Opus (Chromium sans AAC). */
export const MUSIC_SOURCES = [
  { src: "/media/musique/fond.m4a", type: "audio/mp4" },
  { src: "/media/musique/fond.webm", type: 'audio/webm; codecs="opus"' },
] as const;

export const MUSIC_STORAGE_KEY = "cutsbyalix:musique";
const FADE_IN_MS = 1500;

/**
 * - `idle` : pas encore lancée ;
 * - `waiting` : le navigateur a refusé le démarrage automatique, on attend un premier geste ;
 * - `playing` : en lecture ;
 * - `off` : coupée par le visiteur (choix mémorisé).
 */
export type MusicStatus = "idle" | "waiting" | "playing" | "off";

/** Ce dont le lecteur a besoin d'un élément audio (un vrai `<audio>`, ou un faux en test). */
export type AudioLike = Pick<HTMLAudioElement, "play" | "pause" | "loop" | "volume" | "paused">;

/** Événements qui comptent comme un geste du visiteur pour Safari et Chrome. */
const UNLOCK_EVENTS = ["pointerup", "touchend", "click", "keydown"] as const;

/** Lecture / écriture du choix, sans planter si le stockage est bloqué (navigation privée). */
function readPreference(): string | null {
  try {
    return window.localStorage.getItem(MUSIC_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writePreference(value: "on" | "off") {
  try {
    window.localStorage.setItem(MUSIC_STORAGE_KEY, value);
  } catch {
    // Stockage indisponible : le choix vaut pour cette visite seulement.
  }
}

function createAudioElement(): AudioLike {
  const audio = document.createElement("audio");
  // Rien n'est téléchargé avant la première lecture (4G).
  audio.preload = "none";
  for (const source of MUSIC_SOURCES) {
    const element = document.createElement("source");
    element.src = source.src;
    element.type = source.type;
    audio.append(element);
  }
  return audio;
}

export function createMusicPlayer(createAudio: () => AudioLike = createAudioElement) {
  let status: MusicStatus = "idle";
  let audio: AudioLike | null = null;
  let fadeFrame = 0;
  const listeners = new Set<() => void>();

  function setStatus(next: MusicStatus) {
    if (next === status) return;
    status = next;
    listeners.forEach((listener) => listener());
  }

  function getStatus(): MusicStatus {
    return status;
  }

  function getAudio(): AudioLike {
    if (!audio) {
      audio = createAudio();
      audio.loop = true;
    }
    return audio;
  }

  /** Montée douce du volume (sans effet sur iPhone, où le volume est fixé par le téléphone). */
  function fadeIn(element: AudioLike) {
    cancelAnimationFrame(fadeFrame);
    const start = performance.now();
    element.volume = 0;
    const step = (now: number) => {
      // L'horodatage de la première image peut précéder `start` : on borne entre 0 et 1
      // (hors de cet intervalle, le navigateur lève une erreur).
      const progress = Math.min(1, Math.max(0, (now - start) / FADE_IN_MS));
      element.volume = progress;
      if (progress < 1) fadeFrame = requestAnimationFrame(step);
    };
    fadeFrame = requestAnimationFrame(step);
  }

  /** Lance la lecture. Vrai si le navigateur l'a acceptée. */
  async function play(): Promise<boolean> {
    const element = getAudio();
    try {
      await element.play();
      fadeIn(element);
      return true;
    } catch {
      return false;
    }
  }

  function removeUnlockListeners() {
    UNLOCK_EVENTS.forEach((type) => document.removeEventListener(type, onFirstGesture, true));
  }

  function onFirstGesture(event: Event) {
    // Un geste sur le bouton de la musique est traité par le bouton lui-même (toggle).
    const target = event.target;
    if (target instanceof Element && target.closest("[data-music-toggle]")) return;
    removeUnlockListeners();
    if (status !== "waiting") return;
    void play().then((ok) => {
      if (ok && status === "waiting") setStatus("playing");
    });
  }

  /** Démarrage automatique refusé : on attend le premier geste du visiteur. */
  function waitForGesture() {
    setStatus("waiting");
    UNLOCK_EVENTS.forEach((type) => document.addEventListener(type, onFirstGesture, true));
  }

  function onVisibilityChange() {
    if (status !== "playing" || !audio) return;
    // Onglet caché (autre appli, écran verrouillé) : pause ; retour : reprise.
    if (document.hidden) audio.pause();
    else void audio.play().catch(() => {});
  }

  return {
    getStatus,

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Premier lancement (une seule fois par visite, quel que soit le nombre d'appels). */
    async init() {
      if (status !== "idle") return;
      document.addEventListener("visibilitychange", onVisibilityChange);
      if (readPreference() === "off") {
        setStatus("off");
        return;
      }
      waitForGesture();
      if (await play()) {
        removeUnlockListeners();
        // Relu par une fonction : entre-temps, le visiteur a pu couper la musique.
        if (getStatus() === "waiting") setStatus("playing");
      }
    },

    /** Bouton de l'en-tête : coupe la musique si elle joue, la (re)lance sinon. */
    async toggle() {
      if (status === "playing") {
        cancelAnimationFrame(fadeFrame);
        getAudio().pause();
        writePreference("off");
        setStatus("off");
        return;
      }
      removeUnlockListeners();
      writePreference("on");
      setStatus("playing");
      if (!(await play())) waitForGesture();
    },
  };
}

export type MusicPlayer = ReturnType<typeof createMusicPlayer>;

/** Le lecteur unique de l'application. */
export const backgroundMusic = createMusicPlayer();
