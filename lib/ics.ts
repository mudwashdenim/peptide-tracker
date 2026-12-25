import type { PlannedDose } from "./schedule";
import { formatDose } from "./dosing";

const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/[,;]/g, (c) => `\\${c}`).replace(/\r\n?|\n/g, "\\n");
/** Calendar lines may be at most 75 bytes. */
function fold(line: string): string {
  let out = "", size = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (size + n > 74) { out += "\r\n "; size = 1; }
    out += ch; size += n;
  }
  return out;
}

/** Times have no timezone on purpose, so 9:00 stays 9:00 wherever the phone is. */
export function reminderCalendar(p: {
  programId: number | string; peptide: string; doses: PlannedDose[]; time: string; discreet: boolean; now?: Date;
}): string {
  const stamp = (p.now ?? new Date()).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Peptide Tracker//EN", "CALSCALE:GREGORIAN"];
  for (const d of p.doses) {
    const title = p.discreet ? "Tracker reminder" : `Dose day: ${p.peptide} ${formatDose(d.doseMg)}`;
    lines.push("BEGIN:VEVENT", `UID:program-${p.programId}-${d.date}@peptide-tracker`, `DTSTAMP:${stamp}`,
      `DTSTART:${d.date.replaceAll("-", "")}T${p.time.replace(":", "")}00`, "DURATION:PT15M", "TRANSP:TRANSPARENT",
      `SUMMARY:${escape(title)}`, "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(title)}`, "TRIGGER:PT0M", "END:VALARM", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
