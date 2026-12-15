/**
 * Largest font size (px, capped at maxPx) at which the label wraps onto at
 * most maxLines lines within `width` px without splitting a word.
 */
export function fitTierLabelPx(
  label: string,
  opts: { maxPx: number; width: number; maxLines: number }
): number {
  const words = (label || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return opts.maxPx;
  const longest = words.reduce((m, w) => Math.max(m, w.length), 0);
  for (let px = opts.maxPx; px >= 11; px--) {
    const charsPerLine = Math.floor(opts.width / (px * 0.62));
    if (longest > charsPerLine) continue;
    let lines = 1;
    let cur = 0;
    for (const w of words) {
      if (cur === 0) cur = w.length;
      else if (cur + 1 + w.length <= charsPerLine) cur += 1 + w.length;
      else {
        lines++;
        cur = w.length;
      }
    }
    if (lines <= opts.maxLines) return px;
  }
  return 11;
}

export function tierLabelLines(label: string): number {
  return (label || "").trim().length > 24 ? 4 : 3;
}

/**
 * Only splits a single unspaced word that still exceeds one line even at the
 * minimum font size, inserting `-\n` so it wraps with hyphenation instead of
 * overflowing the tier tile. Normal words are returned untouched.
 */
export function hyphenateOversizedWords(
  label: string,
  fontPx: number,
  width: number
): string {
  const maxChars = Math.max(6, Math.floor(width / (fontPx * 0.62)));
  return (label || "").replace(/\S+/g, (word) => {
    if (word.length <= maxChars) return word;
    const chunkSize = Math.max(4, maxChars - 1);
    const parts: string[] = [];
    for (let i = 0; i < word.length; i += chunkSize) {
      parts.push(word.slice(i, i + chunkSize));
    }
    return parts.join("-\n");
  });
}
