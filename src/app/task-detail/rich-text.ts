/** Mini-format de description : titres (#), listes (-), cases (- [ ]) et liens http(s). Aucun HTML n'est injecté. */
export interface Seg { text: string; href?: string; }
export type Block =
  | { kind: 'h'; segs: Seg[] }
  | { kind: 'p'; segs: Seg[] }
  | { kind: 'li'; segs: Seg[] }
  | { kind: 'check'; segs: Seg[]; done: boolean; line: number };

const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

export function inline(text: string): Seg[] {
  const out: Seg[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ text: text.slice(last, i) });
    out.push({ text: m[0], href: m[0] });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export function parseRich(src: string): Block[] {
  const blocks: Block[] = [];
  src.split('\n').forEach((raw, line) => {
    const l = raw.trimEnd();
    if (!l.trim()) return;
    let m: RegExpMatchArray | null;
    if ((m = l.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/))) blocks.push({ kind: 'check', done: m[1] !== ' ', segs: inline(m[2]), line });
    else if ((m = l.match(/^\s*[-*]\s+(.*)$/))) blocks.push({ kind: 'li', segs: inline(m[1]) });
    else if ((m = l.match(/^#{1,3}\s+(.*)$/))) blocks.push({ kind: 'h', segs: inline(m[1]) });
    else blocks.push({ kind: 'p', segs: inline(l) });
  });
  return blocks;
}

export function extractLinks(src: string): string[] {
  return [...new Set([...src.matchAll(URL_RE)].map(m => m[0]))].slice(0, 20);
}

export function toggleCheckLine(src: string, line: number): string {
  const lines = src.split('\n');
  const l = lines[line];
  if (l === undefined) return src;
  lines[line] = /\[ \]/.test(l) ? l.replace('[ ]', '[x]') : l.replace(/\[[xX]\]/, '[ ]');
  return lines.join('\n');
}

export function hostOf(url: string): string { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } }
