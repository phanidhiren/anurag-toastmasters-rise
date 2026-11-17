import { describe, expect, it } from "vitest";
import { clubMessageParser } from "@/lib/club/parser";

const members = [
  {
    id: 19,
    fullName: "Phani D. Revu",
    displayName: "Phani",
    aliases: ["R. Phani Dhiren", "Phani Dhiren"],
  },
  { id: 4, fullName: "Anushka Kalanidhi", displayName: "Anushka", aliases: [] },
  { id: 5, fullName: "Aseni Morapaka", displayName: "Aseni", aliases: ["Morapaka Aseni"] },
  { id: 10, fullName: "Gautham Chilamkurthi", displayName: "Gautham", aliases: ["C Gautham"] },
];

const roster = `ANURAG Toastmasters Meeting #246

🗓️ Date: 21st November 2026
⏰ Time: 4:00 PM
🏛️ Venue: D-Block Seminar Hall

Theme: Gratitude

🎭 ROLE PLAYERS: 🎭

🧑🏻‍⚖️ SAA: ™️ Aseni
👩🏻‍💼 TMOD: ™️ Phani Dhiren
🚦 Timer: ™️ Anushka
🤵🏻 GE: DTM Srinidhi

🗣️ Speaker - 1: ™️ Gautham
📑 Project: L2P1 Engaging Humour
🗂️ Title: Laugh Lines
👨🏻‍🏫 Evaluator - 1: ™️ Aseni`;

describe("WhatsApp roster reader (ported from Floot)", () => {
  const [draft] = clubMessageParser.parse(roster, members);

  it("finds the meeting number, date and theme", () => {
    expect(draft?.meetingNumber).toBe(246);
    expect(draft?.date).toBe("2026-11-21");
    expect(draft?.theme).toBe("Gratitude");
  });

  it("matches members by name and alias, and keeps outside guests as guests", () => {
    const byRole = new Map(draft?.roles?.map((r) => [r.role, r]));
    expect(byRole.get("tmod")?.name.memberId).toBe(19);
    expect(byRole.get("timer")?.name.memberId).toBe(4);
    expect(byRole.get("ge")?.name.status).toBe("guest");
  });

  it("reads the speech details", () => {
    const speaker = draft?.roles?.find((r) => r.role === "speaker");
    expect(speaker?.name.memberId).toBe(10);
    expect(speaker?.projectCode).toBe("L2P1");
    expect(speaker?.speechTitle).toBe("Laugh Lines");
  });
});
