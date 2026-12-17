import { useState } from "react";
import { Button } from "@/components/Button";
import {
  CALENDAR_REMINDER_HOURS,
  buildIcs,
  icsFileName,
  isInAppBrowser,
  type CalendarEvent,
} from "@/features/booking/calendar";

type DownloadStatus = "idle" | "done" | "failed";

/**
 * Télécharge le fichier .ics du rendez-vous : le téléphone propose ensuite de l'ajouter à son
 * agenda (Calendrier sur iPhone, Google Agenda sur Android). Le fichier est fabriqué dans le
 * navigateur (Blob), au moment du toucher : rien ne part vers un serveur.
 */
function downloadIcs(event: CalendarEvent): void {
  const blob = new Blob([buildIcs(event, new Date())], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = icsFileName(event);
  document.body.append(link);
  link.click();
  link.remove();
  // Libéré plus tard, pas tout de suite : certains navigateurs (iOS) lisent le fichier après.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Bouton « Ajouter à mon agenda ». Comme `CopyLinkButton`, le résultat est annoncé dans une
 * zone `role="status"` présente dès le départ, pour les lecteurs d'écran.
 *
 * Notion React : `useState` garde l'état du bouton entre deux rendus (comme une propriété
 * d'objet en Java) ; l'appeler avec une nouvelle valeur redessine le composant.
 */
export function AddToCalendarButton({ event }: { event: CalendarEvent }) {
  const [status, setStatus] = useState<DownloadStatus>("idle");
  // Lu une fois au rendu : le navigateur ne change pas pendant la visite.
  const inAppBrowser = isInAppBrowser(navigator.userAgent);

  function handleClick() {
    try {
      downloadIcs(event);
      setStatus("done");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <p>
        <Button onClick={handleClick} className="w-full sm:w-auto">
          Ajouter à mon agenda
        </Button>
      </p>
      <p className="text-muted">
        Un rappel s'affichera {CALENDAR_REMINDER_HOURS} h avant le rendez-vous.
      </p>
      {inAppBrowser && (
        <p>
          Tu es dans le navigateur d'Instagram : s'il ne propose pas d'ajouter le rendez-vous, fais
          une capture d'écran de cette page.
        </p>
      )}
      <p role="status" className="font-semibold">
        {status === "done" && "Fichier prêt : ouvre-le pour l'ajouter à ton agenda."}
        {status === "failed" &&
          "Ajout impossible sur cet appareil : fais une capture d'écran de cette page pour garder ton rendez-vous."}
      </p>
    </div>
  );
}
