import { ChangeDetectionStrategy, Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild, inject, signal } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { PreviewMode } from './attachment-store';
import type { Mail, Sheet } from './doc-parsers';

/** Aperçu intégré : PDF (pdf.js), classeur Excel/CSV, Word (.docx), e-mail .eml, texte. Les bibliothèques ne se chargent qu'à l'ouverture. */
@Component({
  selector: 'app-doc-viewer', standalone: true, imports: [CommonModule], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<div class="dv" [attr.data-mode]="mode" #host>
  <p *ngIf="state()==='loading'" class="dv-note" role="status">Chargement de l’aperçu…</p>
  <p *ngIf="state()==='error'" class="dv-note" role="alert">Impossible d’afficher ce fichier ici. Utilisez « Télécharger ».</p>

  <div *ngIf="mode==='pdf'" class="dv-pdf"><div class="dv-pdf-bar" *ngIf="pages()"><span class="num">{{pages()}} page{{pages()>1?'s':''}}</span>
    <span class="dv-zoom"><button type="button" class="quiet !min-h-8" (click)="zoom(-0.15)" aria-label="Réduire">−</button><span class="num">{{(scale()*100).toFixed(0)}} %</span><button type="button" class="quiet !min-h-8" (click)="zoom(0.15)" aria-label="Agrandir">+</button></span></div>
    <div class="dv-pages" #pagesEl></div></div>

  <img *ngIf="mode==='image' && mediaUrl()" class="dv-media-image" [src]="mediaUrl()" [alt]="name" />
  <video *ngIf="mode==='video' && mediaUrl()" class="dv-media-video" [src]="mediaUrl()" controls preload="metadata">La lecture vidéo n’est pas prise en charge par ce navigateur.</video>

  <div *ngIf="mode==='sheet' && sheets().length" class="dv-sheet">
    <div class="dv-grid"><table><thead><tr><th class="dv-corner"></th><th *ngFor="let c of colHeads(); let i = index">{{c}}</th></tr></thead>
      <tbody><tr *ngFor="let r of current().rows; let ri = index"><th>{{ri+1}}</th><td *ngFor="let _ of colHeads(); let ci = index" [attr.title]="r[ci] || null">{{r[ci]}}</td></tr></tbody></table>
      <p *ngIf="current().truncated" class="dv-note">Aperçu limité aux {{maxRows}} premières lignes et {{maxCols}} premières colonnes.</p></div>
    <div class="dv-sheet-tabs" role="tablist"><button type="button" role="tab" *ngFor="let s of sheets(); let i = index" [class.active]="i===sheetIx()" [attr.aria-selected]="i===sheetIx()" (click)="sheetIx.set(i)">{{s.name}}</button></div></div>

  <article *ngIf="mode==='docx'" class="dv-doc" [innerHTML]="html()"></article>

  <article *ngIf="mode==='eml' && mail() as m" class="dv-mail"><dl><ng-container *ngFor="let h of m.headers"><dt>{{h.k}}</dt><dd>{{h.v}}</dd></ng-container></dl><pre>{{m.body}}</pre></article>

  <pre *ngIf="mode==='text'" class="dv-text">{{text()}}</pre>
</div>`
})
export class DocViewerComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) blob!: Blob;
  @Input({ required: true }) name = '';
  @Input({ required: true }) mode!: PreviewMode;
  @ViewChild('pagesEl') pagesEl?: ElementRef<HTMLDivElement>;
  @ViewChild('host', { static: true }) host!: ElementRef<HTMLElement>;
  private readonly doc = inject(DOCUMENT);
  readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  readonly pages = signal(0);
  readonly scale = signal(1);
  readonly sheets = signal<Sheet[]>([]);
  readonly sheetIx = signal(0);
  readonly html = signal('');
  readonly mail = signal<Mail | null>(null);
  readonly text = signal('');
  readonly maxRows = 500; readonly maxCols = 40;
  private pdf: any; private gen = 0;
  readonly mediaUrl = signal('');
  current() { return this.sheets()[this.sheetIx()] ?? { name: '', rows: [], truncated: false }; }
  colHeads() { const n = Math.max(1, ...this.current().rows.map(r => r.length)); return Array.from({ length: n }, (_, i) => { let s = '', k = i + 1; while (k > 0) { const m = (k - 1) % 26; s = String.fromCharCode(65 + m) + s; k = Math.floor((k - 1) / 26); } return s; }); }
  ngOnChanges(c: SimpleChanges) { if (c['blob'] || c['mode']) { this.revokeMedia(); if ((this.mode === 'image' || this.mode === 'video') && this.blob) this.mediaUrl.set(URL.createObjectURL(this.blob)); void this.load(); } }
  ngOnDestroy() { this.gen++; this.pdf?.destroy?.(); this.revokeMedia(); }
  private revokeMedia() { const url = this.mediaUrl(); if (url) URL.revokeObjectURL(url); this.mediaUrl.set(''); }

  private async load() {
    const gen = ++this.gen; this.state.set('loading');
    try {
      if (this.mode === 'pdf') await this.loadPdf(gen);
      else if (this.mode === 'sheet') { const P = await import('./doc-parsers'); this.sheets.set(/\.csv$/i.test(this.name) ? [P.parseCsv(await this.blob.text())] : await P.parseXlsx(await this.blob.arrayBuffer())); }
      else if (this.mode === 'docx') { const m: any = await import('mammoth/mammoth.browser'); this.html.set((await (m.default ?? m).convertToHtml({ arrayBuffer: await this.blob.arrayBuffer() })).value); }
      else if (this.mode === 'eml') this.mail.set((await import('./doc-parsers')).parseEml(await this.blob.text()));
      else if (this.mode === 'text') this.text.set((await this.blob.text()).slice(0, 200000));
      if (gen === this.gen) this.state.set('ready');
    } catch { if (gen === this.gen) this.state.set('error'); }
  }

  private async loadPdf(gen: number) {
    const lib: any = await import('pdfjs-dist');
    lib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', this.doc.baseURI).href;
    this.pdf?.destroy?.();
    this.pdf = await lib.getDocument({ data: new Uint8Array(await this.blob.arrayBuffer()) }).promise;
    if (gen !== this.gen) return;
    this.pages.set(this.pdf.numPages); this.state.set('ready');
    setTimeout(() => void this.renderPages(gen));
  }
  zoom(d: number) { this.scale.set(Math.min(2.5, Math.max(0.5, +(this.scale() + d).toFixed(2)))); void this.renderPages(this.gen); }
  private async renderPages(gen: number) {
    const el = this.pagesEl?.nativeElement; if (!el || !this.pdf) return;
    el.replaceChildren();
    const avail = Math.max(320, el.clientWidth - 32), dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    for (let n = 1; n <= Math.min(this.pdf.numPages, 80); n++) {
      const page = await this.pdf.getPage(n); if (gen !== this.gen) return;
      const base = page.getViewport({ scale: 1 }), cssScale = (avail / base.width) * this.scale();
      const vp = page.getViewport({ scale: cssScale * dpr });
      const canvas = this.doc.createElement('canvas'); canvas.className = 'dv-page'; canvas.width = vp.width; canvas.height = vp.height;
      canvas.style.width = vp.width / dpr + 'px'; canvas.style.height = vp.height / dpr + 'px'; canvas.setAttribute('aria-label', `Page ${n}`);
      el.appendChild(canvas);
      await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
    }
  }
}
