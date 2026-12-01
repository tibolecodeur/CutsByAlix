import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMusicPlayer,
  MUSIC_STORAGE_KEY,
  type AudioLike,
} from "@/features/music/backgroundMusic";

/** Faux élément audio : `play` réussit ou échoue selon `allowAutoplay`. */
function fakeAudio(allowAutoplay: boolean) {
  const audio = {
    loop: false,
    volume: 1,
    paused: true,
    play: vi.fn(() => {
      if (!allowAutoplay) return Promise.reject(new Error("NotAllowedError"));
      audio.paused = false;
      return Promise.resolve();
    }),
    pause: vi.fn(() => {
      audio.paused = true;
    }),
  };
  return audio;
}

/** Laisse passer les promesses en attente (lecture acceptée ou refusée). */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("Musique de fond", () => {
  it("démarre dès l'arrivée si le navigateur l'autorise, en boucle", async () => {
    const audio = fakeAudio(true);
    const player = createMusicPlayer(() => audio as unknown as AudioLike);
    await player.init();
    expect(player.getStatus()).toBe("playing");
    expect(audio.loop).toBe(true);
  });

  it("fondu d'entrée : volume toujours entre 0 et 1, même si l'image précède le départ", async () => {
    const volumes: number[] = [];
    const audio = fakeAudio(true);
    Object.defineProperty(audio, "volume", {
      get: () => volumes.at(-1) ?? 1,
      set: (value: number) => volumes.push(value),
    });
    const start = performance.now();
    const times = [start - 5, start + 750, start + 5000];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      const time = times.shift();
      if (time !== undefined) callback(time);
      return 1;
    });
    const player = createMusicPlayer(() => audio as unknown as AudioLike);
    await player.init();
    vi.unstubAllGlobals();
    expect(volumes.every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(volumes.at(-1)).toBe(1);
  });

  it("démarrage refusé : attend le premier geste, puis joue", async () => {
    const audio = fakeAudio(false);
    const player = createMusicPlayer(() => audio as unknown as AudioLike);
    await player.init();
    expect(player.getStatus()).toBe("waiting");

    // Le geste débloque la lecture (comme un vrai téléphone).
    audio.play.mockImplementation(() => Promise.resolve());
    document.body.dispatchEvent(new Event("pointerup", { bubbles: true }));
    await flush();
    expect(player.getStatus()).toBe("playing");

    // Un seul déblocage : les gestes suivants ne relancent rien.
    const calls = audio.play.mock.calls.length;
    document.body.dispatchEvent(new Event("click", { bubbles: true }));
    await flush();
    expect(audio.play.mock.calls.length).toBe(calls);
  });

  it("un toucher sur le bouton de la musique n'est pas pris pour le premier geste", async () => {
    const audio = fakeAudio(false);
    const player = createMusicPlayer(() => audio as unknown as AudioLike);
    await player.init();
    const button = document.createElement("button");
    button.setAttribute("data-music-toggle", "");
    document.body.append(button);
    audio.play.mockImplementation(() => Promise.resolve());
    button.dispatchEvent(new Event("pointerup", { bubbles: true }));
    await flush();
    expect(player.getStatus()).toBe("waiting");
    button.remove();
  });

  it("le bouton coupe la musique, mémorise le choix, et la relance", async () => {
    const audio = fakeAudio(true);
    const player = createMusicPlayer(() => audio as unknown as AudioLike);
    await player.init();

    await player.toggle();
    expect(player.getStatus()).toBe("off");
    expect(audio.pause).toHaveBeenCalled();
    expect(window.localStorage.getItem(MUSIC_STORAGE_KEY)).toBe("off");

    await player.toggle();
    expect(player.getStatus()).toBe("playing");
    expect(window.localStorage.getItem(MUSIC_STORAGE_KEY)).toBe("on");
  });

  it("coupée lors d'une visite précédente : ne démarre pas", async () => {
    window.localStorage.setItem(MUSIC_STORAGE_KEY, "off");
    const audio = fakeAudio(true);
    const player = createMusicPlayer(() => audio as unknown as AudioLike);
    await player.init();
    expect(player.getStatus()).toBe("off");
    expect(audio.play).not.toHaveBeenCalled();
  });

  it("init ne lance qu'une fois, même appelé par plusieurs boutons", async () => {
    const audio = fakeAudio(true);
    const player = createMusicPlayer(() => audio as unknown as AudioLike);
    await Promise.all([player.init(), player.init()]);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it("stockage bloqué (navigation privée) : la musique marche quand même", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    const audio = fakeAudio(true);
    const player = createMusicPlayer(() => audio as unknown as AudioLike);
    await player.init();
    expect(player.getStatus()).toBe("playing");
    await player.toggle();
    expect(player.getStatus()).toBe("off");
  });

  it("onglet caché : pause ; retour : reprise", async () => {
    const audio = fakeAudio(true);
    const player = createMusicPlayer(() => audio as unknown as AudioLike);
    await player.init();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(audio.pause).toHaveBeenCalled();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(player.getStatus()).toBe("playing");
  });
});
