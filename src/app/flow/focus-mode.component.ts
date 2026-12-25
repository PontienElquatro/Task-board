import { ChangeDetectionStrategy, Component, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IconComponent } from '../shared/icon.component';
import { Task } from '../models';
import { dayKey } from '../models/task-utils';

/**
 * Session de focus : on choisit combien de temps on a, Ma'at propose ce qui est en retard, prévu aujourd'hui ou déjà en cours,
 * puis on traite une tâche à la fois. Un bilan clôt la session. Plein écran, pas une fenêtre.
 */
@Component({
  selector: 'app-focus-mode', standalone: true, imports: [CommonModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<div class="fo" role="region" aria-label="Session de focus">
  <header class="fo-top"><span class="fo-brand">Session de focus</span>
    <span *ngIf="phase()==='run'" class="fo-count num">Tâche {{index + 1}} sur {{queue.length}}</span>
    <span *ngIf="phase()==='run' && minutes()" class="fo-clock num" [class.is-over]="remaining() <= 0" aria-live="off">{{remaining() > 0 ? clock(remaining()) : 'Temps écoulé'}}</span>
    <button type="button" class="fo-exit" (click)="exit.emit()"><app-icon name="close" />Quitter <kbd>Échap</kbd></button></header>
  <div *ngIf="phase()==='run' && minutes()" class="fo-bar" aria-hidden="true"><span [style.width.%]="progress()"></span></div>

  <main *ngIf="phase()==='intro'" class="fo-stage">
    <h1 class="fo-title">Une tâche à la fois.</h1>
    <p class="fo-desc">Ma’at réunit ce qui est en retard, prévu aujourd’hui ou déjà en cours. Vous les traitez dans l’ordre, sans le reste du tableau sous les yeux.</p>
    <ol class="fo-queue"><li *ngFor="let t of queue; let i = index"><span class="num">{{i + 1}}</span><span class="fo-q-title">{{t.title}}</span><span class="fo-reason" [attr.data-r]="reasonKey(t)">{{reason(t)}}</span></li></ol>
    <fieldset class="fo-length"><legend>Temps disponible</legend>
      <label *ngFor="let m of lengths" [class.on]="minutes()===m"><input type="radio" name="len" [value]="m" [checked]="minutes()===m" (change)="minutes.set(m)" />{{m ? m + ' min' : 'Sans minuteur'}}</label></fieldset>
    <div class="fo-actions"><button type="button" class="primary fo-done" (click)="start()"><app-icon name="play" />Commencer</button><button type="button" class="quiet" (click)="exit.emit()">Plus tard</button></div>
  </main>

  <ng-container *ngIf="phase()==='run'">
    <main *ngIf="task as t" class="fo-stage">
      <p class="fo-kicker">{{reason(t)}}</p>
      <h1 class="fo-title">{{t.title}}</h1>
      <p *ngIf="t.description" class="fo-desc">{{t.description}}</p>
      <ul *ngIf="t.subTasks.length" class="fo-steps"><li *ngFor="let s of t.subTasks" [class.on]="s.completed"><button type="button" (click)="step.emit({task:t,id:s.id})" [attr.aria-pressed]="s.completed"><i><app-icon name="check" /></i>{{s.title}}</button></li></ul>
      <p *ngIf="minutes() && remaining() <= 0" class="fo-over" role="status">Le temps prévu est écoulé. <button type="button" class="quiet" (click)="extra.set(extra() + 600)">Prolonger de 10 min</button> <button type="button" class="quiet" (click)="finishSession()">Clôturer la session</button></p>
      <div class="fo-actions"><button type="button" class="primary fo-done" (click)="finish()"><app-icon name="check" />Terminer</button><button type="button" class="secondary" (click)="skip()">Passer</button><button type="button" class="quiet" (click)="open.emit(t)">Ouvrir la tâche</button><button type="button" class="quiet" (click)="running.set(!running())" *ngIf="minutes()">{{running() ? 'Pause' : 'Reprendre'}}</button></div>
    </main>
  </ng-container>

  <main *ngIf="phase()==='recap'" class="fo-stage">
    <p class="fo-kicker">Session terminée</p>
    <h1 class="fo-title">{{doneList.length ? doneList.length + (doneList.length > 1 ? ' tâches terminées' : ' tâche terminée') : 'Session terminée'}}</h1>
    <p class="fo-desc">{{minutesSpent()}} min de concentration<span *ngIf="left() > 0"> · {{left()}} tâche{{left() > 1 ? 's' : ''}} restante{{left() > 1 ? 's' : ''}} pour une prochaine session</span>.</p>
    <ul *ngIf="doneList.length" class="fo-done-list"><li *ngFor="let t of doneList"><app-icon name="check" />{{t.title}}</li></ul>
    <div class="fo-actions"><button type="button" class="primary fo-done" (click)="exit.emit()">Retour au flux</button></div>
  </main>
</div>`
})
export class FocusModeComponent implements OnInit, OnDestroy {
  @Input() queue: Task[] = [];
  @Output() exit = new EventEmitter<void>();
  @Output() complete = new EventEmitter<Task>();
  @Output() open = new EventEmitter<Task>();
  @Output() step = new EventEmitter<{ task: Task; id: string }>();
  readonly lengths = [25, 45, 60, 0];
  readonly phase = signal<'intro' | 'run' | 'recap'>('intro');
  readonly minutes = signal(25);
  readonly seconds = signal(0);
  readonly extra = signal(0);
  readonly running = signal(true);
  index = 0;
  doneList: Task[] = [];
  private timer?: ReturnType<typeof setInterval>;
  private fresh = new Map<string, Task>();
  @Input() set live(tasks: Task[]) { this.fresh = new Map(tasks.map(t => [t.id, t])); }
  get task(): Task | undefined { const t = this.queue[this.index]; return t ? (this.fresh.get(t.id) ?? t) : undefined; }
  ngOnInit() { this.timer = setInterval(() => { if (this.phase() === 'run' && this.running()) this.seconds.update(s => s + 1); }, 1000); }
  ngOnDestroy() { clearInterval(this.timer); }
  total() { return this.minutes() * 60 + this.extra(); }
  remaining() { return this.total() - this.seconds(); }
  progress() { return Math.min(100, (100 * this.seconds()) / Math.max(1, this.total())); }
  minutesSpent() { return Math.max(1, Math.round(this.seconds() / 60)); }
  left() { return this.queue.length - this.doneList.length; }
  clock(s: number) { return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  reasonKey(t: Task) { const today = dayKey(new Date()); return t.dueDate && dayKey(t.dueDate) < today ? 'late' : t.status === 'in-progress' ? 'doing' : 'today'; }
  reason(t: Task) { return { late: 'En retard', doing: 'En cours', today: 'Aujourd’hui' }[this.reasonKey(t)]; }
  start() { this.index = 0; this.seconds.set(0); this.extra.set(0); this.doneList = []; this.phase.set(this.queue.length ? 'run' : 'recap'); }
  finish() { const t = this.task; if (!t) return; this.doneList = [...this.doneList, t]; this.complete.emit(t); this.next(); }
  skip() { this.next(); }
  finishSession() { this.phase.set('recap'); }
  private next() { if (this.index + 1 >= this.queue.length) { this.phase.set('recap'); return; } this.index++; }
  @HostListener('document:keydown.escape') onEsc() { this.exit.emit(); }
}
