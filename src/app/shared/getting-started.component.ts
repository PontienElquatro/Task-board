import { Component, Input, computed, effect, inject, untracked, Injector, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { ProjectService } from '../services/project.service';
import { TaskService } from '../services/task.service';
import { IconComponent } from './icon.component';
import { OnboardingService } from '../services/onboarding.service';

interface Step { id: string; title: string; text: string; cta: string; link: string; query?: Record<string, string>; done: boolean; optional?: boolean }

/** Guide progressif : une seule étape à la fois, la suivante se débloque quand la précédente est faite. */
@Component({selector:'app-getting-started',standalone:true,imports:[CommonModule,RouterLink,IconComponent],template:`
<p *ngIf="guide.error() && !force" role="alert" class="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{guide.error()}} <button type="button" class="secondary min-h-11" (click)="guide.retry()">Réessayer</button></p>

<!-- Bandeau discret sur le tableau : seulement l'étape en cours -->
<section *ngIf="!force && !guide.hidden() && current() as s" class="gs-bar" aria-label="Premiers pas dans Ma’at">
  <span class="gs-count num">Étape {{index()+1}} sur {{steps().length}}</span>
  <div class="gs-text"><b>{{s.title}}</b><span>{{s.text}}</span></div>
  <a class="primary gs-cta" [routerLink]="s.link" [queryParams]="s.query">{{s.cta}}</a>
  <button type="button" class="gs-skip" (click)="dismiss()">Passer le guide</button>
</section>

<!-- Page Aide : parcours complet, étape en cours mise en avant -->
<section *ngIf="force" class="gs" aria-label="Premiers pas dans Ma’at">
  <header class="gs-head"><div><h2>Premiers pas</h2><p class="num">{{doneCount()}} sur {{steps().length}} étapes réalisées</p></div>
    <div class="gs-progress" role="progressbar" aria-label="Progression du démarrage" [attr.aria-valuenow]="doneCount()" aria-valuemin="0" [attr.aria-valuemax]="steps().length"><span [style.width.%]="doneCount()/steps().length*100"></span></div></header>
  <ol class="gs-steps">
    <li *ngFor="let s of steps(); let i = index" class="gs-step" [class.done]="s.done" [class.now]="i===index() && !allDone()" [class.next]="!s.done && i>index()">
      <span class="gs-dot" aria-hidden="true"><app-icon *ngIf="s.done" name="check" /><span *ngIf="!s.done" class="num">{{i+1}}</span></span>
      <div class="gs-body">
        <h3>{{s.title}}<small *ngIf="s.optional">Facultatif</small></h3>
        <ng-container *ngIf="i===index() && !allDone(); else collapsed"><p>{{s.text}}</p><a class="primary" [routerLink]="s.link" [queryParams]="s.query">{{s.cta}}</a></ng-container>
        <ng-template #collapsed><p *ngIf="s.done" class="gs-ok">Fait</p></ng-template>
      </div>
    </li>
  </ol>
  <p *ngIf="allDone()" class="gs-finish">Vous avez fait le tour. Le reste se découvre en travaillant : ⌘K pour tout retrouver.</p>
</section>`})
export class GettingStartedComponent implements OnInit {
 @Input() force=false;
 private readonly auth=inject(AuthService);
 private readonly projects=inject(ProjectService);
 private readonly tasks=inject(TaskService);
 readonly guide=inject(OnboardingService);
 private readonly injector=inject(Injector);
 readonly hasProject=computed(()=>this.projects.projects().length>0);
 readonly hasTask=computed(()=>this.tasks.tasks().length>0);
 readonly steps=computed<Step[]>(()=>{
  const t=this.tasks.tasks();
  return [
   {id:'project',title:'Créez votre projet',text:'Un tableau pour votre objectif, vos idées et vos prochaines actions.',cta:'Créer un projet',link:'/projects',query:{create:'project'},done:this.hasProject()},
   {id:'task',title:'Ajoutez une tâche',text:'Commencez par une action simple. Les détails viendront ensuite.',cta:'Ouvrir mon tableau',link:'/board',query:{create:'task'},done:this.hasTask()},
   {id:'plan',title:'Donnez-lui une échéance',text:'Ouvrez la tâche et choisissez une date : elle apparaît alors dans le calendrier.',cta:'Voir mon tableau',link:'/board',done:t.some(x=>!!x.dueDate)},
   {id:'detail',title:'Découpez en actions ou joignez un document',text:'Dans la vue tâche, ajoutez des actions, un PDF, un Excel ou un e-mail.',cta:'Ouvrir une tâche',link:'/board',done:t.some(x=>x.subTasks.length>0||(x.attachments?.length??0)>0)},
   {id:'team',title:'Avancez en équipe',text:'Assignez une tâche à un membre et mentionnez-le avec @ dans un commentaire.',cta:'Voir l’équipe',link:'/team',done:t.some(x=>!!x.assigneeId),optional:true},
  ];
 });
 readonly doneCount=computed(()=>this.steps().filter(s=>s.done).length);
 readonly index=computed(()=>{const i=this.steps().findIndex(s=>!s.done);return i<0?this.steps().length-1:i;});
 readonly allDone=computed(()=>this.doneCount()===this.steps().length);
 readonly current=computed(()=>this.allDone()?null:this.steps()[this.index()]);
 /** Étapes essentielles (projet + tâche) : le bandeau du tableau s'efface ensuite. */
 readonly completed=computed(()=>Number(this.hasProject())+Number(this.hasTask()));
 ngOnInit(){effect(()=>{this.auth.user();const initializing=this.auth.initializing();const all=this.allDone();untracked(()=>{if(!this.force&&!initializing){this.guide.enter();if(all)this.guide.dismiss();}});},{injector:this.injector});}
 dismiss(){this.guide.dismiss();}
}
