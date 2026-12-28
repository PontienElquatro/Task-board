import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject, signal, afterNextRender } from '@angular/core';
import { CommonModule } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import { IconComponent } from '../shared/icon.component';
import { Attachment, Status, Task } from '../models';
import { DocViewerComponent } from '../attachments/doc-viewer.component';
import { AttachmentStore, MAX_FILE_BYTES, PreviewMode, previewMode, sizeText } from '../attachments/attachment-store';
import { TaskService } from '../services/task.service';
import { parseRich } from './rich-text';
import { AuthService } from '../services/auth.service';

export interface TaskDetailAdapter {
  people?: string[]; groups?: string[]; owner?: string; siblings?: Task[]; projectName?: string;
  assignTask?(taskId: string, name: string): void; updateTask?(task: Task): void;
  toggleSubTask?(taskId: string, subId: string): void; updateTaskStatus?(taskId: string, status: Status): void; archiveTask?(taskId: string): void;
}

@Component({
  selector: 'app-task-detail', standalone: true, imports: [CommonModule, A11yModule, IconComponent, DocViewerComponent],
  template: `
<div class="tdv-backdrop" (click)="close.emit()">
  <section class="tdv" role="dialog" aria-modal="true" aria-labelledby="tdv-title" cdkTrapFocus [cdkTrapFocusAutoCapture]="true" (keydown.escape)="close.emit()" (click)="$event.stopPropagation()">
    <nav class="tdv-head cb" aria-label="Commandes de la tâche">
      <button type="button" class="cb-btn" cdkFocusInitial [class.active]="explorerOpen()" [attr.aria-pressed]="explorerOpen()" (click)="explorerOpen.set(!explorerOpen())" aria-label="Explorateur" title="Explorateur"><app-icon name="folder" /></button>
      <button type="button" class="cb-btn" [class.active]="panel()==='details'" (click)="showPanel('details')" aria-label="Détails" title="Détails"><app-icon name="settings" /></button>
      <button type="button" class="cb-btn" (click)="edit.emit(task)" aria-label="Modifier la tâche" title="Modifier"><app-icon name="edit" /></button>
      <button type="button" class="cb-btn" [class.active]="panel()==='actions'" (click)="showPanel('actions')" aria-label="Actions" title="Actions"><app-icon name="check" /></button>
      <button type="button" class="cb-btn" [class.active]="panel()==='comments'" (click)="showPanel('comments')" aria-label="Commentaires" title="Commentaires"><app-icon name="chat" /></button>
      <span class="tdv-rail-spacer"></span>
      <button type="button" class="cb-btn" (click)="setStatus(task.status==='done' ? 'todo' : 'done')" [attr.aria-label]="task.status==='done' ? 'Rouvrir la tâche' : 'Terminer la tâche'" title="Changer le statut"><app-icon name="check" /></button>
      <button type="button" class="cb-btn" (click)="close.emit()" aria-label="Retour au tableau" title="Retour au tableau"><app-icon name="arrow-right" class="tdv-back" /></button>
    </nav>
    <div class="tdv-grid" [style.--explorer-width.px]="explorerWidth()" [class.no-explorer]="!explorerOpen()">
      <nav *ngIf="explorerOpen()" class="tdv-explorer tv-plan" aria-label="Autres tâches">
        <header class="tv-plan-head"><h2>Explorateur</h2></header>
        <button type="button" class="tdv-fold tv-node tv-root" [attr.aria-expanded]="!folded()" (click)="folded.set(!folded())">{{folded() ? '▸' : '▾'}} {{adapter?.projectName || 'Tâches'}} <small>{{(tasks.length ? tasks : (adapter?.siblings ?? [])).length}}</small></button>
        <ng-container *ngIf="!folded()">
          <ng-container *ngFor="let item of (tasks.length ? tasks : (adapter?.siblings ?? [])); trackBy: trackTask">
            <button type="button" class="tv-node" [class.active]="item.id===task.id" [attr.aria-current]="item.id===task.id ? 'page' : null" (click)="selectTask(item)"><span class="tdv-dot" [attr.data-status]="item.status"></span><span>{{item.title}}</span></button>
            <div *ngIf="item.id===task.id" class="tdv-tree tv-tree"><button type="button" (click)="panel.set('details')">Description et détails</button><button type="button" (click)="panel.set('actions')">Actions · {{task.subTasks.length}}</button><button type="button" (click)="panel.set('comments')">Commentaires · {{task.comments?.length || 0}}</button></div>
          </ng-container>
        </ng-container>
      </nav>
      <div *ngIf="explorerOpen()" class="tdv-resize" role="separator" tabindex="0" aria-label="Largeur de l’explorateur" aria-orientation="vertical" [attr.aria-valuenow]="explorerWidth()" (pointerdown)="resize($event)" (keydown.arrowleft)="width(-20)" (keydown.arrowright)="width(20)"></div>
      <main class="tdv-main tv-center" id="task-detail-main">
        <header class="tv-head"><div><p class="tv-crumb">{{adapter?.projectName || (task.projectId ? projectName(task.projectId) : 'Tâche personnelle')}}</p><div class="tv-title-row">
        <h1 id="tdv-title">{{task.title}}</h1></div></div><button type="button" class="secondary" (click)="edit.emit(task)"><app-icon name="edit" /> Modifier</button></header>
        <div class="tdv-tags"><span class="tdv-chip" [attr.data-status]="task.status">{{statusLabel(task.status)}}</span><span class="tdv-chip" [attr.data-priority]="task.priority">{{priorityLabel(task.priority)}}</span><span *ngFor="let tag of task.tags" class="tdv-chip">#{{tag}}</span></div>
        <section class="tdv-description"><h2>Description</h2><p *ngIf="!task.description">Aucune description pour le moment.</p><div *ngFor="let block of descriptionBlocks" [class.font-semibold]="block.kind==='h'" [class.pl-4]="block.kind==='li' || block.kind==='check'"><span *ngIf="block.kind==='li'">• </span><span *ngIf="block.kind==='check'">{{block.done ? '☑' : '☐'}} </span><ng-container *ngFor="let seg of block.segs"><a *ngIf="seg.href; else plain" [href]="seg.href" target="_blank" rel="noopener noreferrer">{{seg.text}}</a><ng-template #plain>{{seg.text}}</ng-template></ng-container></div></section>
        <section class="tdv-files" aria-labelledby="tdv-files-title"><div class="tdv-section-head"><h2 id="tdv-files-title">Documents</h2><label class="secondary tdv-upload">Joindre un fichier<input type="file" (change)="addFile($event)" hidden /></label></div><p class="tdv-hint">Fichiers conservés sur cet appareil, jusqu’à 50 Mo chacun.</p><ul><li *ngFor="let file of task.attachments ?? []"><span><strong>{{file.name}}</strong><small>{{sizeText(file.size)}}</small></span><button type="button" class="secondary" [disabled]="!previewMode(file.name)" (click)="showPreview(file)">{{previewMode(file.name) ? 'Aperçu' : 'Aperçu indisponible'}}</button><button type="button" class="quiet" (click)="removeFile(file)">Retirer</button></li><li *ngIf="!task.attachments?.length" class="tdv-empty">Aucun document joint.</li></ul></section>
        <section class="tdv-info"><div><span>Début</span><strong>{{task.startDate ? (task.startDate | date:'dd/MM/yyyy') : 'Non planifié'}}</strong></div><div><span>Échéance</span><strong [class.late]="overdue(task)">{{task.dueDate ? (task.dueDate | date:'dd/MM/yyyy') : 'Aucune échéance'}}</strong></div><div><span>Projet</span><strong>{{adapter?.projectName || (task.projectId ? projectName(task.projectId) : 'Sans projet')}}</strong></div></section>
      </main>
      <aside class="tdv-side tv-side" id="task-detail-panel">
        <div class="tdv-tabs tv-side-tabs" role="tablist" aria-label="Panneau de tâche">
          <button type="button" role="tab" [attr.aria-selected]="panel()==='details'" (click)="panel.set('details')">Détails</button>
          <button type="button" role="tab" [attr.aria-selected]="panel()==='actions'" (click)="panel.set('actions')">Actions</button>
          <button type="button" role="tab" [attr.aria-selected]="panel()==='comments'" (click)="panel.set('comments')">Commentaires</button>
        </div>
        <ng-container *ngIf="panel()==='details'">
        <section><h2>Avancement</h2><label for="tdv-status">Statut</label><select id="tdv-status" [value]="task.status" (change)="setStatus($any($event.target).value)"><option value="todo">À faire</option><option value="in-progress">En cours</option><option value="done">Terminé</option></select><button type="button" class="tdv-complete" [class.is-done]="task.status==='done'" (click)="setStatus(task.status==='done' ? 'todo' : 'done')"><app-icon name="check" />{{task.status==='done' ? 'Rouvrir la tâche' : 'Terminer la tâche'}}</button></section>
        <section class="tdv-checklist"><div class="tdv-section-head"><h2>Étapes</h2><span class="num">{{doneSteps}} / {{task.subTasks.length}}</span></div><p *ngIf="!task.subTasks.length" class="tdv-empty">Aucune sous-tâche. Ajoutez-en depuis « Modifier » pour décomposer le travail.</p><label *ngFor="let step of task.subTasks" [class.is-done]="step.completed"><input type="checkbox" [checked]="step.completed" (change)="toggleStep(step.id)"><span>{{step.title}}</span></label></section>
        <p class="tdv-hint">Vos modifications sont enregistrées dans votre espace lorsque vous changez une étape ou le statut.</p>
        </ng-container>
        <section *ngIf="panel()==='actions'" class="tdv-checklist">
          <h2>Actions et sous-actions</h2>
          <div *ngFor="let row of actionRows()" class="tdv-action tv-item" [style.margin-left.px]="row.depth * 14">
            <label><input type="checkbox" [checked]="row.step.completed" (change)="toggleStep(row.step.id)"><span>{{row.step.title}}</span></label>
            <button type="button" class="quiet" (click)="parent.set(row.step.id)">Ajouter une sous-action</button>
          </div>
          <form (submit)="$event.preventDefault();addAction()">
            <p *ngIf="parent()">Sous-action de {{parentName()}} <button type="button" class="quiet" (click)="parent.set('')">Annuler</button></p>
            <input aria-label="Titre de l’action" maxlength="200" [value]="actionDraft()" (input)="actionDraft.set($any($event.target).value)" placeholder="Nouvelle action">
            <button type="submit" class="secondary" [disabled]="!actionDraft().trim()">Ajouter</button>
          </form>
        </section>
        <section *ngIf="panel()==='comments'" class="tdv-comments">
          <h2>Commentaires</h2>
          <article class="tv-item tv-comment" *ngFor="let comment of task.comments ?? []">
            <strong>{{comment.author}}</strong><small>{{comment.at | date:'dd/MM/yyyy HH:mm'}}</small><p>{{comment.text}}</p>
            <button *ngFor="let emoji of emojis" type="button" class="quiet" [attr.aria-pressed]="reacted(comment.id,emoji)" (click)="react(comment.id,emoji)">{{emoji}} {{comment.reactions[emoji]?.length || ''}}</button>
          </article>
          <form (submit)="$event.preventDefault();addComment()">
            <textarea aria-label="Votre commentaire" maxlength="4000" [value]="commentDraft()" (input)="commentDraft.set($any($event.target).value)" placeholder="Écrire un commentaire"></textarea>
            <button type="submit" class="secondary" [disabled]="!commentDraft().trim()">Publier</button>
          </form>
        </section>
      </aside>
    </div>
    <div *ngIf="previewBlob() as blob" class="tdv-preview-back" role="presentation" (click)="closePreview()"><section class="tdv-preview" role="dialog" aria-modal="true" aria-label="Aperçu du document" (click)="$event.stopPropagation()"><header><strong>{{previewName()}}</strong><button type="button" class="secondary" (click)="closePreview()">Fermer l’aperçu</button></header><app-doc-viewer [blob]="blob" [name]="previewName()" [mode]="previewType()!" /></section></div>
  </section>
</div>`,
  styleUrl: './task-detail.component.css', changeDetection: ChangeDetectionStrategy.OnPush
})
export class TaskDetailComponent {
  constructor() {
    afterNextRender(() => {
      if (window.matchMedia('(max-width:850px)').matches) this.explorerOpen.set(false);
    });
  }
  showPanel(panel: 'details'|'actions'|'comments') {
    this.panel.set(panel);
    if (window.matchMedia('(max-width:850px)').matches) {
      requestAnimationFrame(() => document.getElementById('task-detail-panel')?.scrollIntoView({block:'start'}));
    }
  }
  private readonly files = inject(AttachmentStore);
  private readonly taskService = inject(TaskService);
  private readonly auth = inject(AuthService);
  readonly explorerOpen = signal(true);
  readonly explorerWidth = signal(240);
  readonly folded = signal(false);
  readonly panel = signal<'details' | 'actions' | 'comments'>('details');
  readonly actionDraft = signal('');
  readonly commentDraft = signal('');
  readonly parent = signal('');
  readonly emojis = ['👍','✅','🎉','👀'];
  private update(task: Task) {
    if (this.adapter?.updateTask) this.adapter.updateTask(task);
    else this.taskService.updateTask(task);
  }
  private authorId() { return this.auth.user()?.id ?? 'local'; }
  addComment() {
    const text = this.commentDraft().trim(); if (!text) return;
    this.update({ ...this.task, comments: [...(this.task.comments ?? []), { id: crypto.randomUUID(), authorId: this.authorId(), author: this.auth.displayName(), text, at: Date.now(), reactions: {} }] });
    this.commentDraft.set('');
  }
  reacted(id: string, emoji: string) { return !!this.task.comments?.find(c => c.id === id)?.reactions[emoji]?.includes(this.authorId()); }
  react(id: string, emoji: string) {
    if (!this.emojis.includes(emoji)) return;
    const who = this.authorId();
    this.update({ ...this.task, comments: (this.task.comments ?? []).map(c => {
      if (c.id !== id) return c;
      const prior = c.reactions[emoji] ?? [];
      return { ...c, reactions: { ...c.reactions, [emoji]: prior.includes(who) ? prior.filter(x => x !== who) : [...prior, who] } };
    }) });
  }
  actionRows() {
    const steps = this.task.subTasks; const rows: { step: typeof steps[number]; depth: number }[] = [];
    const seen = new Set<string>();
    const visit = (parentId: string | undefined, depth: number) => {
      for (const step of steps.filter(s => s.parentId === parentId)) {
        if (seen.has(step.id)) continue;
        seen.add(step.id); rows.push({ step, depth }); visit(step.id, depth + 1);
      }
    };
    visit(undefined, 0);
    for (const step of steps) if (!seen.has(step.id)) rows.push({ step, depth: 0 });
    return rows;
  }
  parentName() { return this.task.subTasks.find(s => s.id === this.parent())?.title ?? ''; }
  addAction() {
    const title = this.actionDraft().trim(); if (!title) return;
    this.update({ ...this.task, subTasks: [...this.task.subTasks, { id: crypto.randomUUID(), title, completed: false, ...(this.parent() ? { parentId: this.parent() } : {}) }] });
    this.actionDraft.set(''); this.parent.set('');
  }
  width(delta: number) { this.explorerWidth.update(w => Math.max(180, Math.min(420, w + delta))); }
  resize(event: PointerEvent) {
    const target = event.currentTarget as HTMLElement; const start = event.clientX; const initial = this.explorerWidth();
    target.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => this.explorerWidth.set(Math.max(180, Math.min(420, initial + e.clientX - start)));
    const end = () => { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', end); target.removeEventListener('pointercancel', end); };
    target.addEventListener('pointermove', move); target.addEventListener('pointerup', end); target.addEventListener('pointercancel', end);
  }
  readonly previewBlob = signal<Blob | null>(null);
  readonly previewName = signal('');
  readonly previewType = signal<PreviewMode | null>(null);
  readonly sizeText = sizeText;
  readonly previewMode = previewMode;
  @Input({ required: true }) task!: Task;
  @Input() tasks: Task[] = [];
  @Input() adapter?: TaskDetailAdapter;
  @Input() projectName: (id?: string) => string = () => '';
  @Output() close = new EventEmitter<void>();
  @Output() edit = new EventEmitter<Task>();
  @Output() select = new EventEmitter<Task>();
  @Output('selectTask') selectTaskOutput = new EventEmitter<Task>();
  @Output() remove = new EventEmitter<void>();
  @Output() statusChange = new EventEmitter<Status>();
  @Output() stepToggle = new EventEmitter<string>();
  async addFile(event: Event) {
    const input = event.target as HTMLInputElement; const file = input.files?.[0]; input.value = '';
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return;
    const id = crypto.randomUUID();
    try { await this.files.put(`${this.task.id}:${id}`, file); this.persistAttachments([...(this.task.attachments ?? []), { id, name: file.name.slice(0, 255), size: file.size, type: file.type.slice(0, 120), addedAt: Date.now() }]); }
    catch { /* storage failure leaves task metadata untouched */ }
  }
  async removeFile(file: Attachment) { try { await this.files.remove(`${this.task.id}:${file.id}`); this.persistAttachments((this.task.attachments ?? []).filter(x => x.id !== file.id)); } catch { /* preserve metadata on storage failure */ } }
  async showPreview(file: Attachment) {
    const mode = previewMode(file.name); if (!mode) return;
    try { const blob = await this.files.get(`${this.task.id}:${file.id}`); if (!blob) return; this.previewName.set(file.name); this.previewType.set(mode); this.previewBlob.set(blob); }
    catch { /* file remains available for download from its original device */ }
  }
  closePreview() { this.previewBlob.set(null); this.previewName.set(''); this.previewType.set(null); }
  private persistAttachments(attachments: Attachment[]) {
    const updated = { ...this.task, attachments };
    if (this.adapter?.updateTask) this.adapter.updateTask(updated);
    else if (this.taskService.tasks().some(t => t.id === this.task.id)) this.taskService.updateTask(updated);
  }
  selectTask(item: Task) { this.select.emit(item); this.selectTaskOutput.emit(item); }
  setStatus(status: Status) { if (this.adapter?.updateTaskStatus) this.adapter.updateTaskStatus(this.task.id, status); else this.statusChange.emit(status); }
  toggleStep(id: string) { if (this.adapter?.toggleSubTask) this.adapter.toggleSubTask(this.task.id, id); else this.stepToggle.emit(id); }
  get descriptionBlocks() { return parseRich(this.task.description || ''); }
  get doneSteps() { return this.task.subTasks.filter(step => step.completed).length; }
  statusLabel(status: Status) { return ({ todo: 'À faire', 'in-progress': 'En cours', done: 'Terminé' } as const)[status]; }
  priorityLabel(priority: Task['priority']) { return ({ low: 'Priorité basse', medium: 'Priorité moyenne', high: 'Priorité haute' } as const)[priority]; }
  overdue(task: Task) { return task.status !== 'done' && !!task.dueDate && task.dueDate < new Date(new Date().setHours(0, 0, 0, 0)); }
  trackTask(_index: number, task: Task) { return task.id; }
}
