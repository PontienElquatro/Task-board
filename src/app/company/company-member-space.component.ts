import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { CompanyAccess, CompanyAccessService, CompanySpace } from './company-access.service';
import { ROLE_LABEL, WTask, WStatus } from './company-workspace.service';
import { CompanyMembersPanelComponent } from './company-members-panel.component';

@Component({
  selector:'app-company-member-space', standalone:true, imports:[CommonModule,FormsModule,RouterLink,CompanyMembersPanelComponent],
  changeDetection:ChangeDetectionStrategy.OnPush,
  template:`
  <main id="main-content" class="cw">
    <a routerLink="/espaces-entreprise" class="adm-link">Mes entreprises</a>
    <p *ngIf="auth.initializing() || busy()" role="status">Chargement…</p>
    <p *ngIf="error()" role="alert">{{error()}}</p>
    <a *ngIf="!auth.initializing() && !auth.user()" routerLink="/login" class="primary">Se connecter</a>
    <ng-container *ngIf="auth.user()">
      <ng-container *ngIf="!id()">
        <h1>Mes entreprises</h1>
        <p *ngIf="!companies().length && !busy()">Aucun accès entreprise actif.</p>
        <ul class="cw-list"><li *ngFor="let c of companies()"><a [routerLink]="['/espace-entreprise',c.id]">{{c.name}}</a></li></ul>
        <a routerLink="/board" class="secondary">Mon espace personnel</a>
      </ng-container>
      <ng-container *ngIf="space() as s">
        <header class="cw-head"><div><h1>{{s.name}}</h1><p>{{labels[s.role]}} · Espace entreprise</p></div></header>
        <p *ngIf="!s.canWrite" role="status">Cet espace est accessible en lecture seule.</p>
        <form *ngIf="s.canWrite" class="cw-invite" (ngSubmit)="create()">
          <h2>Nouvelle tâche</h2>
          <label>Titre <input name="title" [(ngModel)]="title" required maxlength="160" /></label>
          <label>Service <select name="dept" [(ngModel)]="dept" required><option value="">Choisir</option><option *ngFor="let d of s.departments" [value]="d.id">{{d.name}}</option></select></label>
          <label>Échéance <input name="due" type="date" [(ngModel)]="due" required /></label>
          <button type="submit" class="primary" [disabled]="busy() || !title.trim() || !dept || !due">Créer la tâche</button>
        </form>
        <h2>Travail de mes services</h2>
        <p *ngIf="!s.tasks.length">Aucune tâche accessible pour le moment.</p>
        <ul class="cw-list rows"><li *ngFor="let t of s.tasks">
          <span><strong>{{t.title}}</strong><small>{{department(t)}} · {{t.due}}</small></span>
          <span>{{statusLabels[t.status]}}</span>
          <button type="button" class="secondary" *ngIf="s.canWrite && !t.actions?.length && t.status!=='done'"
            [disabled]="busy()" (click)="change(t,t.status==='todo'?'doing':'done')">{{t.status==='todo'?'Commencer':'Terminer'}}</button>
        </li></ul>
        <details *ngIf="s.role==='admin' && s.canWrite" class="cw-edit"><summary>Gérer les membres</summary>
          <app-company-members-panel [companyId]="id()" [departments]="s.departments" />
        </details>
      </ng-container>
    </ng-container>
  </main>`
})
export class CompanyMemberSpaceComponent {
  readonly auth=inject(AuthService);
  private readonly api=inject(CompanyAccessService);
  readonly id=toSignal(inject(ActivatedRoute).paramMap.pipe(map(p=>p.get('id') ?? '')),{initialValue:''});
  readonly companies=signal<CompanyAccess[]>([]);
  readonly space=signal<CompanySpace|null>(null);
  readonly busy=signal(false); readonly error=signal('');
  readonly labels=ROLE_LABEL;
  title=''; dept=''; due='';
  readonly statusLabels:Record<WStatus,string>={todo:'À faire',doing:'En cours',done:'Terminée'};
  private generation=0;
  constructor() {
    effect(()=>{
      const user=this.auth.user()?.id, id=this.id(), initializing=this.auth.initializing();
      const generation=++this.generation;
      this.space.set(null); this.companies.set([]); this.error.set('');
      if (!user || initializing) { this.busy.set(false); return; }
      this.busy.set(true);
      void (id ? this.api.space(id).then(s=>{if(generation===this.generation)this.space.set(s);})
        : this.api.mine().then(cs=>{if(generation===this.generation)this.companies.set(cs);} ))
        .catch(e=>{if(generation===this.generation)this.error.set(e instanceof Error?e.message:'Chargement impossible.');})
        .finally(()=>{if(generation===this.generation)this.busy.set(false);});
    });
  }
  department(t:WTask) { return this.space()?.departments.find(d=>d.id===t.deptId)?.name ?? 'Service'; }
  async create() {
    if(this.busy() || !this.title.trim() || !this.dept || !this.due)return;
    this.busy.set(true); this.error.set('');
    try { await this.api.createTask(this.id(),this.dept,this.title.trim(),this.due); this.title=''; this.space.set(await this.api.space(this.id())); }
    catch(e) {this.error.set(e instanceof Error?e.message:'Création impossible.');}
    finally {this.busy.set(false);}
  }
  async change(t:WTask,status:WStatus) {
    if(this.busy())return;
    this.busy.set(true); this.error.set('');
    try { await this.api.status(this.id(),t.id,status); this.space.set(await this.api.space(this.id())); }
    catch(e) { this.error.set(e instanceof Error?e.message:'Modification impossible.'); }
    finally {this.busy.set(false);}
  }
}
