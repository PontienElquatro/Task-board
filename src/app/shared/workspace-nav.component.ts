import { Component, computed, inject } from '@angular/core';
import { BrandComponent } from './brand/brand.component';
import { TaskService } from '../services/task.service';
import { dayKey } from '../models/task-utils';
import { IconComponent } from './icon.component';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { DismissMenuDirective } from './dismiss-menu.directive';

@Component({selector:'app-workspace-nav',standalone:true,styleUrl:'./workspace-nav.component.css',imports:[BrandComponent,DismissMenuDirective,IconComponent,CommonModule,RouterLink,RouterLinkActive],template:`
<nav aria-label="Navigation principale" class="workspace-navigation">
 <a routerLink="/board" class="nav-logo" aria-label="Ma’at — Accueil"><app-brand [compact]="true" /></a>
 <div class="nav-groups">
  <div class="nav-group" *ngFor="let group of groups">
   <p class="workspace-navigation-label">{{group.label}}</p>
   <a *ngFor="let item of group.items" [routerLink]="item.path" routerLinkActive="workspace-link-active" ariaCurrentWhenActive="page">
    <app-icon [name]="item.symbol" /><span>{{item.label}}</span>
    <small *ngIf="item.path==='/board' && due()" class="nav-count num" [attr.aria-label]="due()+' à traiter aujourd’hui'">{{due()}}</small>
   </a>
  </div>
 </div>
 <details appDismissMenu class="nav-mobile" #mobileNav>
  <summary class="nav-mobile-summary [&amp;::-webkit-details-marker]:hidden"><span>{{currentLabel()}}</span><span class="nav-mobile-hint">Navigation <app-icon name="chevron" /></span></summary>
  <div class="nav-mobile-list"><a *ngFor="let item of items" [routerLink]="item.path" routerLinkActive="workspace-link-active" ariaCurrentWhenActive="page" (click)="mobileNav.open=false"><app-icon [name]="item.symbol" /><span>{{item.label}}</span></a><a routerLink="/help" (click)="mobileNav.open=false"><app-icon name="help" />Aide et démarrage</a></div>
 </details>
 <div class="workspace-navigation-help"><p class="display">Un projet.<br>Une prochaine action.</p><a routerLink="/help" routerLinkActive="workspace-link-active" ariaCurrentWhenActive="page"><app-icon name="help" />Aide et démarrage</a></div>
</nav>`})
export class WorkspaceNavComponent {
 private readonly router=inject(Router);
 private readonly tasks=inject(TaskService);
 readonly due=computed(()=>{const today=dayKey(new Date());return this.tasks.activeTasks().filter(t=>t.status!=='done' && (t.status==='in-progress' || (t.dueDate && dayKey(t.dueDate)<=today))).length;});
 currentLabel(){return this.items.find(item=>item.path===this.router.url.split(/[?#]/)[0])?.label ?? 'Mon espace';}
 readonly items=[
 {symbol:'team',path:'/team-projects',label:'Projets d’équipe',icon:'M3 7V4h7l2 3h9v13H3z'},
 {symbol:'board',path:'/board',label:'Mon tableau',icon:'M3 4h18v16H3z M9 4v16 M15 4v16'},
 {symbol:'folder',path:'/projects',label:'Mes projets',icon:'M3 7V4h7l2 3h9v13H3z'},
 {symbol:'calendar',path:'/calendar',label:'Calendrier',icon:'M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4'},
 {symbol:'chart',path:'/dashboard',label:'Accueil',icon:'M4 20h16 M6 16V9 M12 16V4 M18 16v-4'},
 {symbol:'team',path:'/team',label:'Équipe',icon:'M16 21v-3a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v3 M12 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M22 21v-3a4 4 0 0 0-3-4 M16 3a3 3 0 0 1 0 6'},
 {symbol:'team',path:'/espaces-entreprise',label:'Mes entreprises',icon:''},
 {symbol:'settings',path:'/settings',label:'Paramètres',icon:'M4 6h16 M4 12h16 M4 18h16 M8 4v4 M16 10v4 M10 16v4'}];

 readonly groups=[{label:'Travail',paths:['/board','/projects','/calendar','/dashboard']},{label:'Collaboration',paths:['/team-projects','/team','/espaces-entreprise']},{label:'Compte',paths:['/settings']}].map(g=>({label:g.label,items:g.paths.map(path=>this.items.find(i=>i.path===path)!)}));
}
