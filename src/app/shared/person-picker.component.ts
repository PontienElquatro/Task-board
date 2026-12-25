import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, Output, computed, effect, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Choose a person among the people of the space being worked in (a company, a team).
 * Typing narrows the suggestions, which float over the content; the person must pick one,
 * free text is never kept. Emptying the field unassigns.
 */
@Component({
  selector: 'app-person-picker',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<div class="pp">
  <input #field type="text" class="pp-input" role="combobox" autocomplete="off" [attr.aria-label]="label" [attr.aria-expanded]="open()" [attr.aria-controls]="listId" aria-autocomplete="list" [attr.aria-activedescendant]="open() && options().length ? listId + '-' + active() : null"
    [placeholder]="placeholder" [value]="text()" (input)="typing($any($event.target).value)" (focus)="show()" (blur)="leave()"
    (keydown.arrowdown)="move(1, $event)" (keydown.arrowup)="move(-1, $event)" (keydown.enter)="enter($event)" (keydown.escape)="escape($event)" />
  <ul *ngIf="open()" class="pp-list" role="listbox" [id]="listId">
    <li *ngFor="let name of options(); let i = index" role="option" [id]="listId + '-' + i" [class.on]="i === active()" [attr.aria-selected]="i === active()" (mousedown)="$event.preventDefault(); choose(name)" (mouseenter)="active.set(i)">
      <span class="pp-av" aria-hidden="true">{{initials(name)}}</span><span>{{name}}</span></li>
    <li *ngIf="!options().length" class="pp-none" role="presentation">Personne ne correspond. Choisissez quelqu’un de la liste.</li>
  </ul>
</div>`
})
export class PersonPickerComponent {
  private static n = 0;
  readonly listId = 'pp-' + PersonPickerComponent.n++;
  @Input() set people(v: string[]) { this._people.set(v ?? []); }
  @Input() set value(v: string | null | undefined) { this.current = v ?? ''; this.text.set(this.current); }
  @Input() placeholder = 'Personne en charge';
  @Input() label = 'Responsable';
  /** Opens as soon as it appears (double-click on a name). */
  @Input() autoFocus = false;
  @Output() valueChange = new EventEmitter<string>();
  /** The person left without choosing anyone (Escape, click away). */
  @Output() cancelled = new EventEmitter<void>();
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly _people = signal<string[]>([]);
  private current = '';
  readonly text = signal(''); readonly open = signal(false); readonly active = signal(0);
  /** Narrowed by what is typed: a word of the name must start with it. */
  readonly options = computed(() => {
    const q = plain(this.text().trim()); const all = this._people();
    if (!q || plain(this.current) === q) return all.slice(0, 8);
    return all.filter(n => plain(n).split(/[\s-]+/).some(w => w.startsWith(q)) || plain(n).startsWith(q)).slice(0, 8);
  });
  constructor() { effect(() => { const el = this.field()?.nativeElement; if (el && this.autoFocus) setTimeout(() => { el.focus(); el.select(); }) }); }
  initials(n: string) { return n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join(''); }
  show() { this.open.set(true); this.active.set(0); }
  typing(v: string) { this.text.set(v); this.open.set(true); this.active.set(0); }
  move(d: number, e: Event) { e.preventDefault(); if (!this.open()) { this.show(); return; } const n = this.options().length; if (n) this.active.set((this.active() + d + n) % n); }
  enter(e: Event) { e.preventDefault(); const o = this.options()[this.active()]; if (this.open() && o) this.choose(o); else if (!this.text().trim()) this.choose(''); }
  escape(e: Event) { e.stopPropagation(); this.text.set(this.current); this.open.set(false); this.field()?.nativeElement.blur(); this.cancelled.emit(); }
  choose(name: string) { this.current = name; this.text.set(name); this.open.set(false); this.valueChange.emit(name); this.field()?.nativeElement.blur(); }
  /** Leaving the field keeps the last chosen person; an emptied field means “no one”. */
  leave() { this.open.set(false); if (!this.text().trim() && this.current) { this.choose(''); return; } this.text.set(this.current); this.cancelled.emit(); }
}
