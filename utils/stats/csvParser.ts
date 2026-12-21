/**
 * RFC-4180-compatible CSV parser that handles quoted commas, escaped double
 * quotes (`""`), and CRLF/LF line endings while skipping blank rows.
 */
export function parseCsvRecords(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (ch === '"') {
      if (inQuotes && csvText[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      row.push(cur);
      cur = "";
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && csvText[i + 1] === "\n") i++;
      row.push(cur);
      cur = "";
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    if (row.some((c) => c.trim().length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}

/**
 * Strips placeholder/empty ban tokens ("None", "No Ban", "-", "N/A", etc.).
 */
export function cleanBanName(raw: string): string | undefined {
  const s = raw.trim();
  if (!s || /^(nothing|none|no\s*ban|-|—|n\/a)$/i.test(s)) return undefined;
  return s;
}
