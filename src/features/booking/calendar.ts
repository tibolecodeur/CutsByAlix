import { parseISO } from "date-fns";
import type { BookingReceipt } from "@/features/booking/data";
import { INSTAGRAM, LOCATION_NOTICE } from "@/lib/contact";
import { parisDayKey } from "@/lib/dates";

/**
 * Fichier agenda (.ics, format iCalendar, RFC 5545) d'un rendez-vous, créé DANS le navigateur :
 * rien ne part vers un serveur, aucune donnée personnelle (ni nom, ni téléphone, ni e-mail).
 *
 * Volontairement absent : le jeton et le lien d'annulation. Les agendas se synchronisent dans le
 * cloud (iCloud, Google) : le lien y serait copié, hors de la main du client.
 */
export type CalendarEvent = Pick<
  BookingReceipt,
  "startsAt" | "endsAt" | "serviceName" | "locationLabel"
>;

/** Rappel affiché par l'agenda avant le rendez-vous (choix de Thibault du 2026-12-17). */
export const CALENDAR_REMINDER_HOURS = 2;

const CRLF = "\r\n";
const MAX_LINE_OCTETS = 75;
const encoder = new TextEncoder();

/**
 * Instant au format iCalendar en UTC : « 20261219T130000Z ». L'UTC évite de décrire le fuseau
 * de Paris dans le fichier : l'agenda du téléphone convertit lui-même, changement d'heure compris.
 */
function toIcsUtc(value: Date | string): string {
  const date = typeof value === "string" ? parseISO(value) : value;
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** Échappe le texte d'une propriété (RFC 5545 §3.3.11). */
function escapeText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/**
 * Replie une ligne trop longue (RFC 5545 §3.1) : 75 OCTETS au plus par ligne, la suite sur une
 * ligne qui commence par une espace. On compte en octets UTF-8 (un « é » en fait 2) et on ne
 * coupe jamais au milieu d'un caractère.
 */
function foldLine(line: string): string {
  const parts: string[] = [];
  let current = "";
  let currentOctets = 0;
  for (const char of line) {
    const octets = encoder.encode(char).length;
    // Les lignes de suite commencent par une espace, qui compte dans les 75 octets.
    const limit = parts.length === 0 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1;
    if (currentOctets + octets > limit) {
      parts.push(current);
      current = "";
      currentOctets = 0;
    }
    current += char;
    currentOctets += octets;
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
}

/** Texte complet du fichier .ics. `now` sert au champ DTSTAMP (date de création du fichier). */
export function buildIcs(event: CalendarEvent, now: Date): string {
  const description = `${LOCATION_NOTICE}\nInstagram : ${INSTAGRAM.url}`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CutsByAlix//Reservation//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    // Stable pour un même créneau (deux RDV ne se chevauchent jamais) : ajouter deux fois le
    // fichier met à jour l'événement au lieu de le dupliquer. Aucun identifiant de la base.
    `UID:${toIcsUtc(event.startsAt)}@cutsbyalix`,
    `DTSTAMP:${toIcsUtc(now)}`,
    `DTSTART:${toIcsUtc(event.startsAt)}`,
    `DTEND:${toIcsUtc(event.endsAt)}`,
    `SUMMARY:${escapeText(`${event.serviceName} – CutsByAlix`)}`,
    `LOCATION:${escapeText(event.locationLabel)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `URL:${INSTAGRAM.url}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(`${event.serviceName} – CutsByAlix`)}`,
    `TRIGGER:-PT${CALENDAR_REMINDER_HOURS}H`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}

/** Nom du fichier téléchargé, daté du jour du RDV à Paris : « cutsbyalix-rdv-2026-12-19.ics ». */
export function icsFileName(event: Pick<CalendarEvent, "startsAt">): string {
  return `cutsbyalix-rdv-${parisDayKey(event.startsAt)}.ics`;
}

/**
 * Navigateur intégré d'Instagram ou de Facebook (le client arrive souvent par le lien du profil
 * d'Alix). Ces navigateurs bloquent souvent les téléchargements : on propose alors d'ouvrir la
 * page dans Safari ou Chrome. Simple indice, jamais un blocage.
 */
export function isInAppBrowser(userAgent: string): boolean {
  return /\b(Instagram|FBAN|FBAV|FB_IAB)\b/.test(userAgent);
}
