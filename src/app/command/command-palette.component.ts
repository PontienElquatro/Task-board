import { ChangeDetectionStrategy, Component, ElementRef, HostListener, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CommandPaletteService } from './command-palette.service';
import { TaskService } from '../services/task.service';
import { ProjectService } from '../services/project.service';
import { ThemeService } from '../services/theme.service';
import { IconComponent } from '../shared/icon.component';

interface Cmd { id: string; group: string; label: string; hint?: string; icon: string; run: () => void; }

/** Global search and commands (Ctrl/⌘ + K). One input: find a task or project, jump to a page, or create a task. */
@Component({
  selector: 'app-command-palette', standalone: true, imports: [CommonModule, FormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<div *ngIf="palette.isOpen()" class="cp-backdrop" (mousedown)="palette.close()">
  <div class="cp" role="dialog" aria-modal="true" aria-label="Recherche et commandes" (mousedown)="$event.stopPropagation()">
    <div class="cp-input"><app-icon name="search" />
      <input #field role="combobox" aria-expanded="true" aria-controls="cp-list" [attr.aria-activedescendant]="'cp-' + active()" autocomplete="off" spellcheck="false" placeholder="Chercher une tâche, un projet, une page… ou écrire une nouvelle tâche" [ngModel]="query()" (ngModelChange)="query.set($event); active.set(0)" (keydown)="onKey($event)" />
      <kbd>Échap</kbd></div>
    <ul id="cp-list" class="cp-list" role="listbox">
      <ng-container *ngFor="let c of results(); let i = index">
        <li *ngIf="i === 0 || results()[i-1].group !== c.group" class="cp-group" role="presentation">{{c.group}}</li>
        <li role="option" [id]="'cp-' + i" [class.on]="i === active()" [attr.aria-selected]="i === active()" (mousemove)="active.set(i)" (click)="run(c)"><app-icon [name]="c.icon" /><span class="cp-label">{{c.label}}</span><span *ngIf="c.hint" class="cp-hint">{{c.hint}}</span></li>
      </ng-container>
      <li *ngIf="!results().length" class="cp-none">Aucun résultat.</li>
    </ul>
    <p class="cp-foot"><span><kbd>↑</kbd><kbd>↓</kbd> naviguer</span><span><kbd>↵</kbd> ouvrir</span></p>
  </div>
</div>`
})
export class CommandPaletteComponent {
  readonly palette = inject(CommandPaletteService);
  private readonly router = inject(Router);
  private readonly tasks = inject(TaskService);
  private readonly projects = inject(ProjectService);
  private readonly theme = inject(ThemeService);
  readonly query = signal('');
  readonly active = signal(0);
  @ViewChild('field') field?: ElementRef<HTMLInputElement>;

  private readonly pages: Cmd[] = [
    { id: 'p-board', group: 'Aller à', label: 'Mon tableau', icon: 'board', run: () => this.go('/board') },
    { id: 'p-home', group: 'Aller à', label: 'Accueil', icon: 'chart', run: () => this.go('/dashboard') },
    { id: 'p-projects', group: 'Aller à', label: 'Mes projets', icon: 'folder', run: () => this.go('/projects') },
    { id: 'p-cal', group: 'Aller à', label: 'Calendrier', icon: 'calendar', run: () => this.go('/calendar') },
    { id: 'p-team', group: 'Aller à', label: 'Équipe', icon: 'team', run: () => this.go('/team') },
    { id: 'p-settings', group: 'Aller à', label: 'Paramètres', icon: 'settings', run: () => this.go('/settings') },
    { id: 'p-theme', group: 'Actions', label: 'Changer de thème', icon: 'moon', run: () => this.theme.toggleDarkMode() }
  ];
  readonly results = computed<Cmd[]>(() => {
    const q = this.query().trim().toLowerCase();
    const out: Cmd[] = [];
    if (q) out.push({ id: 'create', group: 'Créer', label: `Créer la tâche « ${this.query().trim()} »`, icon: 'plus', run: () => this.create(this.query().trim()) });
    const foundTasks = this.tasks.activeTasks().filter(t => !q || t.title.toLowerCase().includes(q) || (t.tags ?? []).some(g => g.toLowerCase().includes(q)))
      .slice(0, q ? 6 : 5).map<Cmd>(t => ({ id: 't-' + t.id, group: q ? 'Tâches' : 'Tâches récentes', label: t.title, hint: t.status === 'done' ? 'Terminée' : t.status === 'in-progress' ? 'En cours' : '', icon: 'check', run: () => this.go('/board', { task: t.id }) }));
    const foundProjects = this.projects.projects().filter(p => !p.archived && (!q || p.title.toLowerCase().includes(q)))
      .slice(0, 4).map<Cmd>(p => ({ id: 'pr-' + p.id, group: 'Projets', label: p.title, icon: 'folder', run: () => this.go('/board', { project: p.id }) }));
    const foundPages = this.pages.filter(p => !q || p.label.toLowerCase().includes(q));
    return [...out, ...foundTasks, ...foundProjects, ...foundPages];
  });

  constructor() {
    effect(() => { if (this.palette.isOpen()) { this.query.set(''); this.active.set(0); setTimeout(() => this.field?.nativeElement.focus()); } });
  }
  onKey(e: KeyboardEvent) {
    const n = this.results().length; if (!n) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); this.active.set((this.active() + 1) % n); this.scroll(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); this.active.set((this.active() - 1 + n) % n); this.scroll(); }
    else if (e.key === 'Enter') { e.preventDefault(); const c = this.results()[this.active()]; if (c) this.run(c); }
  }
  private scroll() { setTimeout(() => document.getElementById('cp-' + this.active())?.scrollIntoView({ block: 'nearest' })); }
  run(c: Cmd) { this.palette.close(); c.run(); }
  private go(path: string, queryParams?: Record<string, string>) { void this.router.navigate([path], { queryParams }); }
  private create(title: string) {
    try {
      this.tasks.addTask({ title, description: '', status: 'todo', priority: 'medium', tags: [], subTasks: [], projectId: undefined });
      const created = this.tasks.tasks().at(-1);
      this.go('/board', created ? { task: created.id } : undefined);
    } catch { /* the task service reports validation problems through its notice */ }
  }
}
