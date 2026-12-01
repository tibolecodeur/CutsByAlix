// Ajoute les assertions DOM de jest-dom à `expect` (toBeInTheDocument, toBeVisible…).
// Chargé automatiquement avant chaque fichier de test via `setupFiles` dans vite.config.ts.
import "@testing-library/jest-dom/vitest";

// jsdom ne sait pas lire de son (« Not implemented ») : la lecture est refusée, comme sur un
// téléphone qui bloque le démarrage automatique (musique de fond, src/features/music/).
// Certains fichiers tournent sous Node, sans navigateur simulé : rien à faire pour eux.
if (typeof window !== "undefined") {
  window.HTMLMediaElement.prototype.play = () => Promise.reject(new Error("NotAllowedError"));
  window.HTMLMediaElement.prototype.pause = () => {};
}
