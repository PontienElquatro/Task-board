import { ChangeDetectionStrategy, Component, EventEmitter, HostListener, Input, Output, computed, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { IconComponent } from '../shared/icon.component';
import { Task } from '../models';
import { dayKey } from '../models/task-utils';

export type Horizon = 'late' | 'today' | 'week' | 'later' | 'done';
export interface BulkAction { action: 'done' | 'today' | 'later' | 'archive' | 'delete'; ids: string[]; }
export interface QuickAdd { title: string; horizon: Exclude<Horizon, 'late' | 'done'>; }
interface Lane { id: Horizon; label: string; hint: string; tasks: Task[]; }

/** Flow: tasks grouped by time horizon instead of fixed columns. Pure presentation, the parent owns the data. */
@Component({
  selector: 'app-flow-board', standalone: true, imports: [CommonModule, FormsModule, DragDropModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<form *ngIf="quickAdd" class="fl-add" (ngSubmit)="submit()" aria-label="Ajout rapide">
  <span class="fl-add-plus" aria-hidden="true"><app-icon name="plus" /></span>
  <input id="flow-add" name="title" [(ngModel)]="draft" autocomplete="off" maxlength="200" placeholder="Qu’y a-t-il à faire ?  (#tag pour étiqueter, ! pour prioriser)" aria-label="Titre de la nouvelle tâche" />
  <div class="fl-when" role="radiogroup" aria-label="Quand">
    <button type="button" role="radio" *ngFor="let h of whens" [attr.aria-checked]="when()===h.id" [class.on]="when()===h.id" (click)="when.set(h.id)">{{h.label}}</button>
  </div>
  <button class="primary fl-add-go" [disabled]="!draft.trim()">Ajouter <kbd>↵</kbd></button>
</form>

<ng-content select="[flowToolbar]"></ng-content>

<div class="fl-lanes" cdkDropListGroup>
  <section *ngFor="let lane of lanes(); trackBy: trackLane" class="fl-lane" [attr.data-lane]="lane.id" [class.is-collapsed]="lane.id==='done' && !showDone()" [attr.aria-label]="lane.label">
    <header class="fl-lane-head">
      <button *ngIf="lane.tasks.length && lane.id!=='done'" type="button" class="fl-sel fl-sel-lane" [class.on]="laneState(lane)==='all'" [class.some]="laneState(lane)==='some'" role="checkbox" [attr.aria-checked]="laneState(lane)==='all' ? 'true' : laneState(lane)==='some' ? 'mixed' : 'false'" [attr.aria-label]="'Sélectionner toutes les tâches : ' + lane.label" (click)="toggleLane(lane)"></button>
      <h2><i class="fl-pip"></i>{{lane.label}}<span class="count num">{{lane.tasks.length}}</span></h2>
      <p>{{lane.hint}}</p>
      <button *ngIf="lane.id==='done'" type="button" class="quiet !min-h-8" (click)="showDone.set(!showDone())">{{showDone() ? 'Masquer' : 'Afficher'}}</button>
    </header>
    <div *ngIf="lane.id!=='done' || showDone()" class="fl-list" cdkDropList [id]="lane.id" [cdkDropListData]="lane.tasks" [cdkDropListSortingDisabled]="true" [cdkDropListEnterPredicate]="canEnter" (cdkDropListDropped)="dropped($event)">
      <article *ngFor="let t of lane.tasks; trackBy: trackTask" class="fl-row" [attr.data-st]="t.status" cdkDrag [cdkDragData]="t" [cdkDragStartDelay]="{touch: 250, mouse: 0}" [attr.data-priority]="t.priority" [class.is-done]="t.status==='done'" [class.is-selected]="isSel(t.id)">
        <button type="button" class="fl-sel" [class.on]="isSel(t.id)" role="checkbox" [attr.aria-checked]="isSel(t.id)" [attr.aria-label]="'Sélectionner : ' + t.title" (click)="pick(t, $event)"></button>
        <button type="button" class="fl-check" [class.on]="t.status==='done'" [attr.aria-label]="(t.status==='done' ? 'Rouvrir : ' : 'Terminer : ') + t.title" (click)="toggle.emit(t)"><app-icon name="check" /></button>
        <button type="button" class="fl-main" (click)="open.emit(t)">
          <span class="fl-title">{{t.title}}</span>
          <span class="fl-meta">
            <span *ngIf="project(t) as p" class="fl-proj"><app-icon name="folder" />{{p}}</span>
            <span *ngFor="let tag of (t.tags ?? []).slice(0,2)" class="fl-tag">#{{tag}}</span>
            <span *ngIf="t.subTasks.length" class="fl-steps num"><svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" stroke-opacity=".2" stroke-width="3"/><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" pathLength="100" [attr.stroke-dasharray]="ratio(t)+' 100'" transform="rotate(-90 10 10)"/></svg>{{doneCount(t)}}/{{t.subTasks.length}}</span>
            <span *ngIf="t.status==='in-progress'" class="fl-live">En cours</span>
          </span>
        </button>
        <span class="fl-due num" *ngIf="t.dueDate" [class.is-late]="lane.id==='late'">{{dueLabel(t)}}</span>
        <span class="fl-quick">
          <button type="button" *ngIf="lane.id!=='today' && lane.id!=='done'" (click)="move.emit({task:t,horizon:'today'})" title="Planifier aujourd’hui">Aujourd’hui</button>
          <button type="button" *ngIf="lane.id!=='later' && lane.id!=='done'" (click)="move.emit({task:t,horizon:'later'})" title="Reporter à plus tard">Plus tard</button>
        </span>
        <div class="fl-drag-preview" *cdkDragPlaceholder></div>
      </article>
      <p *ngIf="!lane.tasks.length" class="fl-empty">{{empty(lane.id)}}</p>
    </div>
  </section>
</div>

<div class="fl-bulk" *ngIf="count()" role="toolbar" aria-label="Actions sur la sélection">
  <span class="fl-bulk-n num">{{count()}} sélectionnée{{count()>1?'s':''}}</span>
  <button type="button" (click)="run('done')">Terminer</button>
  <button type="button" (click)="run('today')">Aujourd’hui</button>
  <button type="button" (click)="run('later')">Plus tard</button>
  <button type="button" (click)="run('archive')">Archiver</button>
  <button type="button" class="danger" (click)="run('delete')">Supprimer</button>
  <button type="button" class="fl-bulk-x" (click)="clear()" aria-label="Annuler la sélection" title="Annuler la sélection (Échap)">×</button>
</div>`
})
export class FlowBoardComponent {
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly count = computed(() => this.selected().size);
  @Output() bulk = new EventEmitter<BulkAction>();
  private anchor: string | null = null;
  private readonly prune = effect(() => { const ids = new Set(this._tasks().map(t => t.id)); const cur = this.selected(); const next = [...cur].filter(i => ids.has(i)); if (next.length !== cur.size) this.selected.set(new Set(next)); });
  isSel(id: string) { return this.selected().has(id); }
  private flat() { return this.lanes().filter(l => l.id !== 'done').flatMap(l => l.tasks); }
  pick(t: Task, e: MouseEvent) {
    const next = new Set(this.selected());
    if (e.shiftKey && this.anchor) {
      const list = this.flat().map(x => x.id); const a = list.indexOf(this.anchor), b = list.indexOf(t.id);
      if (a > -1 && b > -1) list.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(i => next.add(i));
    } else if (next.has(t.id)) next.delete(t.id); else { next.add(t.id); this.anchor = t.id; }
    this.selected.set(next);
  }
  laneState(l: Lane): 'none' | 'some' | 'all' { const n = l.tasks.filter(t => this.selected().has(t.id)).length; return n === 0 ? 'none' : n === l.tasks.length ? 'all' : 'some'; }
  toggleLane(l: Lane) { const next = new Set(this.selected()); const all = this.laneState(l) === 'all'; l.tasks.forEach(t => all ? next.delete(t.id) : next.add(t.id)); this.selected.set(next); }
  clear() { this.selected.set(new Set()); this.anchor = null; }
  run(action: BulkAction['action']) { const ids = [...this.selected()]; if (!ids.length) return; if (action === 'delete' && !window.confirm(ids.length > 1 ? `Supprimer les ${ids.length} tâches sélectionnées ? Cette action ne peut pas être annulée.` : 'Supprimer la tâche sélectionnée ? Cette action ne peut pas être annulée.')) return; this.bulk.emit({ action, ids }); this.clear(); }
  @HostListener('document:keydown', ['$event']) keys(e: KeyboardEvent) {
    if (!this.count() || (e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')) return;
    if (e.key === 'Escape') this.clear();
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.run('delete'); }
  }
  private readonly _tasks = signal<Task[]>([]);
  @Input() set tasks(v: Task[]) { this._tasks.set(v ?? []); }
  /** The personal board creates from this bar; a company creates from its task panel. */
  @Input() quickAdd = true;
  @Input() projectName: (id?: string) => string = () => '';
  @Output() open = new EventEmitter<Task>();
  @Output() toggle = new EventEmitter<Task>();
  @Output() move = new EventEmitter<{ task: Task; horizon: Horizon }>();
  @Output() add = new EventEmitter<QuickAdd>();

  readonly whens: { id: QuickAdd['horizon']; label: string }[] = [{ id: 'today', label: 'Aujourd’hui' }, { id: 'week', label: 'Cette semaine' }, { id: 'later', label: 'Plus tard' }];
  readonly when = signal<QuickAdd['horizon']>('today');
  readonly showDone = signal(false);
  draft = '';

  readonly lanes = computed<Lane[]>(() => {
    const today = dayKey(new Date()); const end = dayKey(new Date(Date.now() + 7 * 864e5));
    const lanes: Lane[] = [
      { id: 'late', label: 'En retard', hint: 'À rattraper ou à replanifier', tasks: [] },
      { id: 'today', label: 'Aujourd’hui', hint: 'Ce qui compte maintenant', tasks: [] },
      { id: 'week', label: 'Cette semaine', hint: 'Dans les 7 prochains jours', tasks: [] },
      { id: 'later', label: 'Plus tard', hint: 'Sans date ou plus loin', tasks: [] },
      { id: 'done', label: 'Terminé', hint: 'Bien joué', tasks: [] }
    ];
    const by = (id: Horizon) => lanes.find(l => l.id === id)!.tasks;
    for (const t of [...this._tasks()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
      const d = t.dueDate ? dayKey(t.dueDate) : '';
      if (t.status === 'done') by('done').push(t);
      else if (d && d < today) by('late').push(t);
      else if ((d && d === today) || (!d && t.status === 'in-progress')) by('today').push(t);
      else if (d && d <= end) by('week').push(t);
      else by('later').push(t);
    }
    by('late').sort((a, b) => dayKey(a.dueDate!).localeCompare(dayKey(b.dueDate!)));
    by('week').sort((a, b) => dayKey(a.dueDate!).localeCompare(dayKey(b.dueDate!)));
    return lanes.filter(l => l.id !== 'late' || l.tasks.length);
  });

  canEnter = (_drag: unknown, drop: { id: string }) => drop.id !== 'late';
  trackLane = (_: number, l: Lane) => l.id;
  trackTask = (_: number, t: Task) => t.id;
  submit() { const title = this.draft.trim(); if (!title) return; this.add.emit({ title, horizon: this.when() }); this.draft = ''; }
  dropped(e: CdkDragDrop<Task[]>) { if (e.previousContainer === e.container) return; this.move.emit({ task: e.item.data, horizon: e.container.id as Horizon }); }
  project(t: Task) { return t.projectId ? this.projectName(t.projectId) : ''; }
  doneCount(t: Task) { return t.subTasks.filter(s => s.completed).length; }
  ratio(t: Task) { return t.subTasks.length ? Math.round(100 * this.doneCount(t) / t.subTasks.length) : 0; }
  empty(id: Horizon) { return id === 'today' ? 'Journée dégagée. Glissez une tâche ici ou ajoutez-en une.' : id === 'week' ? 'Rien de prévu cette semaine.' : id === 'done' ? 'Rien de terminé pour le moment.' : 'Aucune tâche.'; }
  dueLabel(t: Task) {
    const d = t.dueDate!; const diff = Math.round((new Date(dayKey(d) + 'T12:00:00').getTime() - new Date(dayKey(new Date()) + 'T12:00:00').getTime()) / 864e5);
    if (diff === 0) return 'Auj.'; if (diff === 1) return 'Demain'; if (diff === -1) return 'Hier';
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  }
}
