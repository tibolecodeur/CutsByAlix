import { describe, expect, it } from "vitest";
import {
  buildIcs,
  icsFileName,
  isInAppBrowser,
  type CalendarEvent,
} from "@/features/booking/calendar";

// Samedi 19 décembre 2026, 14 h – 15 h 10 à Paris (heure d'hiver, UTC+1).
const EVENT: CalendarEvent = {
  startsAt: "2026-12-19T13:00:00Z",
  endsAt: "2026-12-19T14:10:00Z",
  serviceName: "Coupe",
  locationLabel: "Les Ponts-de-Cé",
};
const NOW = new Date("2026-12-17T10:30:05Z");

/** Lignes « logiques » du fichier : on recolle les lignes repliées (CRLF + espace). */
function unfoldedLines(ics: string): string[] {
  return ics.replace(/\r\n /g, "").split("\r\n");
}

describe("buildIcs", () => {
  it("décrit un seul événement, avec la prestation, la localité et les heures en UTC", () => {
    const lines = unfoldedLines(buildIcs(EVENT, NOW));

    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("VERSION:2.0");
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
    expect(lines).toContain("SUMMARY:Coupe – CutsByAlix");
    expect(lines).toContain("LOCATION:Les Ponts-de-Cé");
    // UTC (« Z ») : l'agenda du téléphone affiche 14 h à Paris, sans fuseau à décrire.
    expect(lines).toContain("DTSTART:20261219T130000Z");
    expect(lines).toContain("DTEND:20261219T141000Z");
    expect(lines).toContain("DTSTAMP:20261217T103005Z");
  });

  it("garde l'heure exacte le jour du changement d'heure (dimanche 25 octobre)", () => {
    // 14 h à Paris le 25 octobre 2026 = 13 h UTC (heure d'hiver depuis 3 h du matin).
    const lines = unfoldedLines(
      buildIcs({ ...EVENT, startsAt: "2026-10-25T13:00:00Z", endsAt: "2026-10-25T14:10:00Z" }, NOW),
    );
    expect(lines).toContain("DTSTART:20261025T130000Z");
    expect(lines).toContain("DTEND:20261025T141000Z");
  });

  it("donne le moyen d'avoir l'adresse (Instagram) et un rappel 2 h avant", () => {
    const lines = unfoldedLines(buildIcs(EVENT, NOW));
    const description = lines.find((l) => l.startsWith("DESCRIPTION:"));

    expect(description).toContain("Instagram");
    expect(description).toContain("https://www.instagram.com/cutsbyalix/");
    expect(lines).toContain("BEGIN:VALARM");
    expect(lines).toContain("TRIGGER:-PT2H");
    expect(lines).toContain("ACTION:DISPLAY");
  });

  it("n'écrit jamais de jeton d'annulation ni de lien /annuler (les agendas se synchronisent)", () => {
    const withToken = { ...EVENT, cancelToken: "7f1c2a9e-3b4d-4e5f-8a6b-9c0d1e2f3a4b" };
    const ics = buildIcs(withToken, NOW);

    expect(ics).not.toContain("7f1c2a9e");
    expect(ics).not.toContain("/annuler");
  });

  it("donne un identifiant stable pour un même RDV (pas de doublon si on l'ajoute deux fois)", () => {
    const uid = (ics: string) => unfoldedLines(ics).find((l) => l.startsWith("UID:"));
    const first = uid(buildIcs(EVENT, NOW));
    const again = uid(buildIcs(EVENT, new Date("2026-12-18T08:00:00Z")));
    const other = uid(buildIcs({ ...EVENT, startsAt: "2026-12-20T13:00:00Z" }, NOW));

    expect(first).toBe("UID:20261219T130000Z@cutsbyalix");
    expect(again).toBe(first);
    expect(other).not.toBe(first);
  });

  it("sépare les lignes par CRLF et en termine une dernière", () => {
    const ics = buildIcs(EVENT, NOW);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("échappe virgules, points-virgules, antislashs et retours à la ligne", () => {
    const lines = unfoldedLines(
      buildIcs({ ...EVENT, serviceName: "Coupe, barbe; \\ test\nsuite" }, NOW),
    );
    expect(lines).toContain("SUMMARY:Coupe\\, barbe\\; \\\\ test\\nsuite – CutsByAlix");
  });

  it("replie les lignes à 75 octets sans couper un caractère accentué", () => {
    const ics = buildIcs({ ...EVENT, locationLabel: "é".repeat(60) }, NOW);
    const encoder = new TextEncoder();

    for (const line of ics.split("\r\n")) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
    // Recollée, la ligne est intacte : aucun octet d'un « é » n'a été séparé de l'autre.
    expect(unfoldedLines(ics)).toContain(`LOCATION:${"é".repeat(60)}`);
  });
});

describe("icsFileName", () => {
  it("porte la date du RDV à Paris", () => {
    expect(icsFileName(EVENT)).toBe("cutsbyalix-rdv-2026-12-19.ics");
    // 0 h 30 à Paris le 20 = 23 h 30 UTC le 19.
    expect(icsFileName({ ...EVENT, startsAt: "2026-12-19T23:30:00Z" })).toBe(
      "cutsbyalix-rdv-2026-12-20.ics",
    );
  });
});

describe("isInAppBrowser", () => {
  it("reconnaît les navigateurs intégrés d'Instagram et de Facebook", () => {
    expect(
      isInAppBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.40.92",
      ),
    ).toBe(true);
    expect(
      isInAppBrowser(
        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/470.0.0.0;]",
      ),
    ).toBe(true);
  });

  it("laisse tranquilles Safari et Chrome", () => {
    expect(
      isInAppBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      ),
    ).toBe(false);
    expect(
      isInAppBrowser(
        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Mobile Safari/537.36",
      ),
    ).toBe(false);
  });
});
