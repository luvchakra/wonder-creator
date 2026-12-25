/**
 * Where dictated words go in a text box: after `before`, ahead of `after`, with a space only where one is missing. A new
 * line the creator started stays. Words past `max` are dropped, never the creator's own text.
 */
export function placeWords(before: string, spoken: string, after: string, max = Infinity): { text: string; caret: number } {
  const lead = before && !/\s$/.test(before) ? " " : "";
  const trail = after && !/^\s/.test(after) ? " " : "";
  const room = max - before.length - lead.length - trail.length - after.length;
  const words = room > 0 ? spoken.trim().slice(0, room) : "";
  if (!words) return { text: before + after, caret: before.length };
  const head = before + lead + words;
  return { text: head + trail + after, caret: head.length };
}
