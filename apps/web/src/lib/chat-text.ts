/**
 * CreativeMind answers in light Markdown. This reads the marks it uses (headings, bold, italic, quotes, lists, rules,
 * code) into plain data that `<ChatText>` draws as React elements. An answer is untrusted text: nothing here makes
 * HTML, links aren't clickable (the address is shown instead) and pictures are never fetched.
 */
export type Inline = string | { mark: "bold" | "italic" | "code"; children: Inline[] };

export type Block =
  | { kind: "text"; inline: Inline[] }
  | { kind: "heading"; inline: Inline[] }
  | { kind: "quote"; blocks: Block[] }
  | { kind: "list"; ordered: boolean; start: number; items: Array<{ depth: number; inline: Inline[] }> }
  | { kind: "code"; text: string }
  | { kind: "rule" };

// Code first (its contents are literal), then an escaped mark, links, bold, italic. `_` only at word edges, so
// snake_case survives; `*` needs text right inside it, so "2 * 3" does.
// Every stretch has a limit, so a long answer full of unclosed marks can't hold the page up.
const MARK =
  /`([^`\n]{1,800})`|\\([\\`*_#>~[\]()-])|!?\[([^\]\n]{0,300})\]\((\S{1,2000}?)\)|\*\*(?=\S)([\s\S]{1,800}?)(?<=\S)\*\*(?!\*)|(?<![\p{L}\p{N}_])__(?=\S)([\s\S]{1,800}?)(?<=\S)__(?![\p{L}\p{N}_])|\*(?=[^\s*])([\s\S]{0,800}?[^\s*]|[\s\S]{0,800}?\*\*)\*(?!\*)|(?<![\p{L}\p{N}_])_(?=[^\s_])([\s\S]{0,800}?[^\s_])_(?![\p{L}\p{N}_])/gu;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const say = (s: string) => {
    if (!s) return;
    const last = out.at(-1);
    if (typeof last === "string") out[out.length - 1] = last + s;
    else out.push(s);
  };
  let at = 0;
  for (const m of text.matchAll(MARK)) {
    say(text.slice(at, m.index));
    at = m.index + m[0].length;
    const [, code, escaped, label, url, bold, bold2, italic, italic2] = m;
    if (code !== undefined) out.push({ mark: "code", children: [code] });
    else if (escaped !== undefined) say(escaped);
    else if (url !== undefined) say(!label || label === url ? url : `${label} (${url})`);
    else if ((bold ?? bold2) !== undefined) out.push({ mark: "bold", children: parseInline((bold ?? bold2)!) });
    else out.push({ mark: "italic", children: parseInline((italic ?? italic2)!) });
  }
  say(text.slice(at));
  return out;
}

const HEADING = /^ {0,3}#{1,6}\s+(\S.*)$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}> ?/;
const ITEM = /^(\s*)(?:[-*+•]|(\d{1,3})[.)])\s+(.*)$/;
const FENCE = /^ {0,3}```/;

export function parseChatText(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "text", inline: parseInline(para.join("\n")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim()) {
      flush();
      continue;
    }
    if (FENCE.test(line)) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !FENCE.test(lines[i]!)) code.push(lines[i]!);
      blocks.push({ kind: "code", text: code.join("\n") });
      continue;
    }
    if (RULE.test(line)) {
      flush();
      blocks.push({ kind: "rule" });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: "heading", inline: parseInline(heading[1]!.trimEnd().replace(/\s#+$/, "").trimEnd()) });
      continue;
    }
    if (QUOTE.test(line)) {
      flush();
      const quoted: string[] = [];
      for (; i < lines.length && QUOTE.test(lines[i]!); i++) quoted.push(lines[i]!.replace(QUOTE, ""));
      i--;
      blocks.push({ kind: "quote", blocks: parseChatText(quoted.join("\n")) });
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      flush();
      const ordered = item[2] !== undefined;
      const items: Array<{ depth: number; text: string }> = [];
      for (; i < lines.length; i++) {
        const next = ITEM.exec(lines[i]!);
        if (next && !RULE.test(lines[i]!)) {
          const depth = Math.min(3, Math.floor(next[1]!.replace(/\t/g, "  ").length / 2));
          // A different kind of list at the outer level is a new list; one nested inside keeps its own number or dash.
          if (depth === 0 && (next[2] !== undefined) !== ordered) break;
          items.push({ depth, text: depth && next[2] ? `${next[2]}. ${next[3]}` : next[3]! });
        } else if (/^\s{2,}\S/.test(lines[i]!) && items.length) items.at(-1)!.text += `\n${lines[i]!.trim()}`;
        // One blank line between items doesn't end the list.
        else if (!lines[i]!.trim() && lines[i + 1] && ITEM.test(lines[i + 1]!) && !RULE.test(lines[i + 1]!)) continue;
        else break;
      }
      i--;
      blocks.push({ kind: "list", ordered, start: Number(item[2] ?? 1), items: items.map((x) => ({ depth: x.depth, inline: parseInline(x.text) })) });
      continue;
    }
    para.push(line);
  }
  flush();
  return blocks;
}
