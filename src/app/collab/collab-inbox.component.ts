import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../shared/icon.component';
import { DismissMenuDirective } from '../shared/dismiss-menu.directive';
import { CollabService } from './collab.service';

@Component({
  selector: 'app-collab-inbox', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, IconComponent, DismissMenuDirective],
  template: `
<details appDismissMenu class="ci">
  <summary class="ci-btn" aria-label="Activité de l’équipe"><app-icon name="team" /><span *ngIf="collab.unread()" class="ci-dot num">{{collab.unread()}}</span></summary>
  <div class="ci-pop" role="region" aria-label="Activité de l’équipe">
    <header><strong>Activité</strong><button type="button" class="ci-link" [disabled]="!collab.unread()" (click)="collab.markAllRead()">Tout marquer comme lu</button></header>
    <ul>
      <li *ngFor="let a of collab.activities()" [class.unread]="!a.read">
        <a routerLink="/board" [queryParams]="{task:a.taskId}" (click)="collab.markRead(a.id)">
          <span class="ci-av" aria-hidden="true">{{collab.initials(a.from)}}</span>
          <span class="ci-txt"><b>{{a.from}}</b> {{a.kind==='mention' ? 'vous a mentionné' : a.kind==='reply' ? 'a répondu' : ''}} {{a.kind==='assign' ? a.text : '· ' + a.taskTitle}}<small *ngIf="a.kind!=='assign'">{{a.text}}</small><time class="num">{{a.at | date:'dd/MM HH:mm'}}</time></span>
        </a>
      </li>
      <li *ngIf="!collab.activities().length" class="ci-empty">Aucune activité pour l’instant.</li>
    </ul>
    <footer><span>Activité disponible sur cet appareil uniquement.</span></footer>
  </div>
</details>`,
})
export class CollabInboxComponent { readonly collab = inject(CollabService); }
