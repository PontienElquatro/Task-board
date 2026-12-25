import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, HostListener, Input, Output, afterNextRender, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { CollabService } from '../collab/collab.service';
import { Priority, Project, Status } from '../models';

export interface NewTask { title: string; description: string; assigneeId?: string; status: Status; priority: Priority; projectId?: string; when: 'none' | 'today' | 'week' | 'later'; open: boolean; }

/** Quick creation: nothing exists until the name is validated. Enter creates, Esc cancels. */
@Component({
  selector: 'app-new-task-dialog', standalone: true, imports: [CommonModule, FormsModule], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<div class="nt-back" (mousedown)="$event.target===$event.currentTarget && cancel.emit()">
  <div class="nt" role="dialog" aria-modal="true" aria-labelledby="nt-h">
    <header><h2 id="nt-h">Nouvelle tâche</h2><button type="button" class="nt-x" (click)="cancel.emit()" aria-label="Fermer">×</button></header>
    <label class="nt-label" for="nt-name">Nom de la tâche</label>
    <input id="nt-name" class="nt-name" [ngModel]="title()" (ngModelChange)="title.set($event)" (keydown.enter)="$event.preventDefault(); create(false)" maxlength="200" autocomplete="off" placeholder="Ex. Relancer le fournisseur" />
    <p class="nt-err" *ngIf="touched() && !title().trim()" role="alert">Donnez un nom à la tâche pour la créer.</p>
    <label class="nt-label" for="nt-desc">Description <span class="nt-opt">(facultatif)</span></label>
    <textarea id="nt-desc" class="nt-desc" rows="3" [ngModel]="description()" (ngModelChange)="description.set($event)" maxlength="2000" placeholder="Contexte, étapes, liens utiles…"></textarea>
    <div class="nt-row">
      <div class="nt-field"><span class="nt-label">Quand</span>
        <div class="nt-seg" role="radiogroup" aria-label="Quand"><button type="button" role="radio" *ngFor="let w of whens" [attr.aria-checked]="when()===w.id" [class.on]="when()===w.id" (click)="when.set(w.id)">{{w.label}}</button></div></div>
      <div class="nt-field"><span class="nt-label">Priorité</span>
        <div class="nt-seg" role="radiogroup" aria-label="Priorité"><button type="button" role="radio" [attr.aria-checked]="priority()!=='high'" [class.on]="priority()!=='high'" (click)="priority.set('medium')">Normale</button><button type="button" role="radio" [attr.aria-checked]="priority()==='high'" [class.on]="priority()==='high'" (click)="priority.set('high')">Haute</button></div></div>
    </div>
    <div class="nt-field" *ngIf="projects.length"><label class="nt-label" for="nt-proj">Projet</label>
      <select id="nt-proj" [ngModel]="projectId()" (ngModelChange)="projectId.set($event)"><option value="">Sans projet</option><option *ngFor="let p of projects" [value]="p.id">{{p.title}}</option></select></div>
    <div class="nt-field"><label class="nt-label" for="nt-who">Attribuer à</label>
      <select id="nt-who" [ngModel]="assigneeId()" (ngModelChange)="assigneeId.set($event)"><option value="">Personne pour l’instant</option><option *ngFor="let m of collab.members()" [value]="m.id">{{m.id==='me' ? m.name+' (moi)' : m.name}}</option></select></div>
    <footer>
      <span class="nt-hint"><kbd>↵</kbd> créer · <kbd>Échap</kbd> annuler</span>
      <button type="button" class="secondary" (click)="create(true)">Créer et ouvrir</button>
      <button type="button" class="primary" (click)="create(false)">Créer</button>
    </footer>
  </div>
</div>`
})
export class NewTaskDialogComponent {
  @Input() projects: Pick<Project, 'id' | 'title'>[] = [];
  @Input() status: Status = 'todo';
  @Input() set initialProject(v: string | undefined) { this.projectId.set(v ?? ''); }
  @Input() set initialWhen(v: NewTask['when']) { this.when.set(v); }
  @Output() created = new EventEmitter<NewTask>();
  @Output() cancel = new EventEmitter<void>();
  readonly title = signal(''); readonly touched = signal(false); readonly priority = signal<Priority>('medium');
  readonly collab = inject(CollabService);
  readonly description = signal(''); readonly assigneeId = signal('');
  readonly projectId = signal(''); readonly when = signal<NewTask['when']>('none');
  readonly whens: { id: NewTask['when']; label: string }[] = [{ id: 'none', label: 'Sans date' }, { id: 'today', label: 'Aujourd’hui' }, { id: 'week', label: 'Cette semaine' }, { id: 'later', label: 'Plus tard' }];
  private readonly host = inject(ElementRef<HTMLElement>);
  constructor() { afterNextRender(() => (this.host.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#nt-name')?.focus()); }
  @HostListener('document:keydown.escape') esc() { this.cancel.emit(); }
  create(open: boolean) {
    const title = this.title().trim();
    if (!title) { this.touched.set(true); (this.host.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#nt-name')?.focus(); return; }
    this.created.emit({ title, description: this.description().trim(), assigneeId: this.assigneeId() || undefined, status: this.status, priority: this.priority(), projectId: this.projectId() || undefined, when: this.when(), open });
  }
}
