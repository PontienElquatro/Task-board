import { Component, ChangeDetectionStrategy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TaskService } from '../services/task.service';
import { isOverdue, taskKey } from '../models/task-utils';
import { CollabService } from './collab.service';

/** Charge de l'équipe simulée : qui fait quoi, sans connexion. */
@Component({
  selector: 'app-team-preview', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
<section class="tp" aria-labelledby="tp-title">
  <header class="tp-head"><h2 id="tp-title">Charge de l’équipe</h2><span class="tp-tag">Équipe simulée · sur cet appareil</span></header>
  <div class="tp-grid">
    <article *ngFor="let r of rows()" class="tp-card">
      <header><span class="ci-av" aria-hidden="true">{{collab.initials(r.name)}}</span><div class="tp-who"><b>{{r.name}}</b><small>{{r.role}}</small></div><button *ngIf="r.guest" type="button" class="tp-x" (click)="collab.removeGuest(r.id)" [attr.aria-label]="'Retirer '+r.name" title="Retirer">×</button></header>
      <dl class="tp-stats"><div><dt>À faire</dt><dd class="num">{{r.todo}}</dd></div><div><dt>En cours</dt><dd class="num">{{r.doing}}</dd></div><div><dt>Terminées</dt><dd class="num">{{r.done}}</dd></div><div [class.late]="r.late"><dt>En retard</dt><dd class="num">{{r.late}}</dd></div></dl>
      <ul class="tp-list"><li *ngFor="let t of r.tasks"><a routerLink="/board" [queryParams]="{task:t.id}"><i class="status-dot" [attr.data-status]="t.status"></i><span>{{t.title}}</span><small *ngIf="t.key">{{key(t)}}</small></a></li><li *ngIf="!r.tasks.length" class="tp-empty">Rien d’assigné.</li></ul>
    </article>
    <article *ngIf="unassigned().length" class="tp-card tp-un"><header><div class="tp-who"><b>Non assignées</b><small>À répartir</small></div></header>
      <ul class="tp-list"><li *ngFor="let t of unassigned().slice(0,5)"><a routerLink="/board" [queryParams]="{task:t.id}"><i class="status-dot" [attr.data-status]="t.status"></i><span>{{t.title}}</span></a></li></ul></article>
  </div>
  <form class="tp-invite" (ngSubmit)="invite()" aria-label="Inviter un membre">
    <input name="n" [(ngModel)]="name" placeholder="Nom du membre" aria-label="Nom du membre" maxlength="60" autocomplete="off" />
    <input name="r" [(ngModel)]="role" placeholder="Rôle (facultatif)" aria-label="Rôle" maxlength="60" autocomplete="off" />
    <button class="secondary" type="submit" [disabled]="!name.trim()">Inviter</button>
    <span class="tp-note">Simulation : aucun email n’est envoyé.</span>
  </form>
</section>`,
})
export class TeamPreviewComponent {
  readonly collab = inject(CollabService);
  private readonly tasks = inject(TaskService);
  name = ''; role = ''; readonly sent = signal(0);
  key = taskKey;
  readonly unassigned = computed(() => this.tasks.activeTasks().filter(t => !t.assigneeId && t.status !== 'done'));
  readonly rows = computed(() => this.collab.members().map(m => {
    const list = this.tasks.activeTasks().filter(t => t.assigneeId === m.id);
    const open = list.filter(t => t.status !== 'done');
    return { id: m.id, name: m.name, role: m.role, guest: m.id.startsWith('g-'), todo: list.filter(t => t.status === 'todo').length, doing: list.filter(t => t.status === 'in-progress').length, done: list.filter(t => t.status === 'done').length, late: open.filter(t => isOverdue(t)).length, tasks: open.slice(0, 4) };
  }));
  invite() { if (this.collab.invite(this.name, this.role)) { this.name = ''; this.role = ''; } }
}
