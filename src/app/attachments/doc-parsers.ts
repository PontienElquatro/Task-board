/** Lecture d'une archive zip (xlsx/docx) avec les API du navigateur, sans dépendance. */
export async function unzip(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const v = new DataView(buffer), u8 = new Uint8Array(buffer), dec = new TextDecoder();
  let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Archive invalide');
  const count = v.getUint16(eocd + 10, true); let p = v.getUint32(eocd + 16, true);
  const out = new Map<string, string>();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), comment = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen)); p += 46 + nameLen + extra + comment;
    if (!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(name)) continue;
    const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), data = u8.subarray(start, start + csize);
    if (method === 0) out.set(name, dec.decode(data));
    else if (method === 8) out.set(name, await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
  }
  return out;
}

export interface Sheet { name: string; rows: string[][]; truncated: boolean; }
export const MAX_ROWS = 500, MAX_COLS = 40;

const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/[0-9]/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

/** Lecture légère d'un classeur .xlsx (valeurs affichées telles qu'enregistrées ; pas de calcul de formules). */
export async function parseXlsx(buffer: ArrayBuffer): Promise<Sheet[]> {
  const files = await unzip(buffer);
  const text = (p: string) => files.get(p) ?? '';
  const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
  const shared = [...xml(text('xl/sharedStrings.xml')).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent ?? '').join(''));
  const rels = new Map([...xml(text('xl/_rels/workbook.xml.rels')).getElementsByTagName('Relationship')].map(r => [r.getAttribute('Id') ?? '', r.getAttribute('Target') ?? '']));
  const out: Sheet[] = [];
  for (const sh of [...xml(text('xl/workbook.xml')).getElementsByTagName('sheet')]) {
    const target = rels.get(sh.getAttribute('r:id') ?? '') ?? '';
    const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target;
    const doc = xml(text(path)); if (!text(path)) continue;
    const rows: string[][] = []; let truncated = false;
    for (const row of [...doc.getElementsByTagName('row')]) {
      const r = Number(row.getAttribute('r')) - 1; if (r >= MAX_ROWS) { truncated = true; break; }
      const line: string[] = rows[r] = rows[r] ?? [];
      for (const c of [...row.getElementsByTagName('c')]) {
        const i = colIndex(c.getAttribute('r') ?? 'A1'); if (i >= MAX_COLS) { truncated = true; continue; }
        const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
        line[i] = t === 's' ? (shared[Number(v)] ?? '') : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent ?? '').join('') : t === 'b' ? (v === '1' ? 'VRAI' : 'FAUX') : v;
      }
    }
    for (let i = 0; i < rows.length; i++) rows[i] = Array.from(rows[i] ?? [], x => x ?? '');
    out.push({ name: sh.getAttribute('name') ?? 'Feuille', rows, truncated });
  }
  return out;
}

export function parseCsv(src: string): Sheet {
  const first = src.split('\n', 1)[0] ?? ''; const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) { if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; row.push(cell); cell = ''; rows.push(row); row = []; if (rows.length >= MAX_ROWS) return { name: 'CSV', rows: rows.map(r => r.slice(0, MAX_COLS)), truncated: true }; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return { name: 'CSV', rows: rows.map(r => r.slice(0, MAX_COLS)), truncated: false };
}

export interface Mail { headers: { k: string; v: string }[]; body: string; }
export function parseEml(src: string): Mail {
  const [head, ...rest] = src.replace(/\r\n/g, '\n').split('\n\n');
  const unfolded = head.replace(/\n[ \t]+/g, ' ').split('\n');
  const get = (k: string) => unfolded.find(l => l.toLowerCase().startsWith(k.toLowerCase() + ':'))?.slice(k.length + 1).trim() ?? '';
  const headers = [['De', 'From'], ['À', 'To'], ['Cc', 'Cc'], ['Date', 'Date'], ['Objet', 'Subject']].map(([k, h]) => ({ k, v: decodeWords(get(h)) })).filter(h => h.v);
  let body = rest.join('\n\n');
  const boundary = /boundary="?([^";\s]+)"?/i.exec(head)?.[1];
  if (boundary) {
    const part = body.split('--' + boundary).find(p => /content-type:\s*text\/plain/i.test(p));
    if (part) body = part.split('\n\n').slice(1).join('\n\n');
  }
  if (/content-transfer-encoding:\s*quoted-printable/i.test(head)) body = body.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  return { headers, body: body.trim().slice(0, 50000) };
}
function decodeWords(s: string) {
  return s.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_m, cs, enc, t) => {
    try {
      const bytes = enc.toLowerCase() === 'b' ? Uint8Array.from(atob(t), c => c.charCodeAt(0)) : Uint8Array.from(t.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (_x: string, h: string) => String.fromCharCode(parseInt(h, 16))), (c: string) => c.charCodeAt(0));
      return new TextDecoder(cs).decode(bytes);
    } catch { return t; }
  });
}
