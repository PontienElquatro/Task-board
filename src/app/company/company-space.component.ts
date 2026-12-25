import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { CompanyService, Department, childrenOf, deptCode, licenceOf, licenceStatus, orderedDepts, pathName, subtreeIds, topLevel } from '../admin/company.service';
import { Activity, CompanyWorkspaceService, Member, ROLE_HELP, ROLE_LABEL, Role, WAction, WStatus, WTask, actionsOf, dayISO, isReady, keyPrefixOf, progressOf, waitingOn, withActions } from './company-workspace.service';
import { can, canCheckAction, canSeeTask, canUnder, licencePhase, MAAT_GUARDRAILS, PERMISSION_GROUPS, PERMISSIONS, PERMISSION_LABEL, ROLE_GROUPS } from './permissions';
import { FlowBoardComponent, Horizon, QuickAdd, BulkAction } from '../flow/flow-board.component';
import { TaskColumnComponent } from '../task-column/task-column.component';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { PersonPickerComponent } from '../shared/person-picker.component';
import { TaskDetailComponent, TaskDetailAdapter } from '../task-detail/task-detail.component';
import { Task, SubTask, Status } from '../models';

/** One line of a workflow: an action of a task, or a whole task that has no actions. */
interface FlowItem { key: string; task: WTask; action?: WAction; }

type Tab = 'direction' | 'services' | 'day' | 'team' | 'activity' | 'access';

@Component({
  selector: 'app-company-space', standalone: true, imports: [CommonModule, FormsModule, RouterLink, TaskDetailComponent, PersonPickerComponent, FlowBoardComponent, TaskColumnComponent, DragDropModule], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<main id="main-content" class="cw" *ngIf="company() as c; else missing" [hidden]="!!opened()">
  <div class="cw-preview" role="note" *ngIf="!self()">Aperçu réservé à la console. Les invitations de cet aperçu ne donnent pas accès à un espace partagé. <a routerLink="/admin">← Retour à la console</a></div>
  <p *ngIf="companyError() || wsSvc.error()" role="alert">{{companyError() || wsSvc.error()}}</p>
  <header class="cw-head">
    <div class="cw-id"><span class="cw-logo" aria-hidden="true">{{initials(c.name)}}</span><div><h1>{{c.name}}</h1><p>{{tops().length}} services<ng-container *ngIf="subCount()"> · {{subCount()}} sous-service{{subCount()>1?'s':''}}</ng-container> · {{ws().members.length}} personnes</p></div></div>
    <label class="cw-as" *ngIf="!self()"><span>Voir en tant que</span>
      <select [ngModel]="personaId()" (ngModelChange)="setPersona($event)" aria-label="Voir l’espace en tant que">
        <option *ngFor="let m of activeMembers()" [value]="m.id">{{m.name}} · {{roleLabel[m.role]}}</option></select></label>
  </header>
  <aside *ngIf="!gated() && unreadMine().length" class="cw-news" aria-label="Pour vous">
    <header><strong>Pour vous</strong><span class="cw-news-n num">{{unreadMine().length}}</span><button type="button" class="quiet !min-h-8" (click)="markSeen()">Tout marquer comme lu</button></header>
    <ul><li *ngFor="let e of unreadMine().slice(0,5)"><button type="button" (click)="openNews(e)"><span>{{e.note}}</span><time class="num">{{e.at | date:'dd/MM HH:mm'}}</time></button></li></ul>
    <small *ngIf="unreadMine().length>5">et {{unreadMine().length-5}} autre(s)</small>
  </aside>
  <nav class="cw-tabs" *ngIf="!gated()" aria-label="Vues de l’espace"><button type="button" *ngFor="let t of tabs()" [class.on]="tab()===t.id" [attr.aria-current]="tab()===t.id ? 'page' : null" (click)="tab.set(t.id)">{{t.label}}</button></nav>
  <p class="cw-lic-banner" *ngIf="licBanner() && !gated()" [attr.data-p]="lp().phase" role="status"><span>{{licBanner()}}</span><button *ngIf="role()==='admin' && allow('service.request')" type="button" class="adm-link" (click)="askLicence()">Demander le renouvellement</button></p>
  <section *ngIf="gated()" class="cw-gate" aria-label="Accès suspendu"><h2>{{lp().phase==='locked' ? 'Espace verrouillé' : 'Accès suspendu'}}</h2>
    <p>{{lp().phase==='locked' ? 'La licence de ' + c.name + ' est expirée depuis plus de 30 jours. Vos données sont conservées intactes.' : 'La licence de ' + c.name + ' est expirée. En attendant son renouvellement, seul l’administrateur peut accéder à l’espace.'}}</p>
    <p *ngIf="adminNames()">Contactez {{adminNames()}} pour la faire renouveler.</p>
    <button *ngIf="role()==='admin'" type="button" class="primary" (click)="askLicence()">Demander le renouvellement à Ma’at</button></section>
  <p class="cw-ro" *ngIf="role()==='reader' && !gated()" role="status">Vous êtes en lecture seule : le rôle « Lecteur » ne permet pas de modifier.</p>

  <!-- DIRECTION -->
  <section *ngIf="!gated() && tab()==='direction'" aria-label="Vue direction">
    <div class="cw-kpis">
      <div><span>Tâches ouvertes</span><strong>{{kpi().open}}</strong></div>
      <div [class.warn]="kpi().late"><span>En retard</span><strong>{{kpi().late}}</strong></div>
      <div><span>Terminées</span><strong>{{kpi().done}}</strong></div>
      <div><span>Demandes entre services</span><strong>{{kpi().requests}}</strong></div>
    </div>
    <h2 class="cw-h2">Services</h2>
    <div class="cw-depts"><div class="cw-dwrap" *ngFor="let d of tops()"><button type="button" class="cw-dept" (click)="openDept(d.id)">
      <span class="cw-dn"><strong>{{d.name}}</strong><small>{{leadOf(d.id)}} · {{handleOf(d)}}</small></span>
      <span class="cw-bar" role="img" [attr.aria-label]="pct(d.id)+' % terminé'"><i [style.width.%]="pct(d.id)"></i></span>
      <span class="cw-dm"><span>{{count(d.id,'open')}} ouvertes</span><span [class.late]="count(d.id,'late')">{{count(d.id,'late')}} en retard</span><span>{{pct(d.id)}} %</span></span>
    </button>
    <div class="cw-subs" *ngIf="subs(d.id).length" role="group" [attr.aria-label]="'Sous-services de '+d.name"><button type="button" *ngFor="let s of subs(d.id)" (click)="openDept(s.id)"><span>↳ {{s.name}}</span><em>{{count(s.id,'open')}} ouvertes<ng-container *ngIf="count(s.id,'late')"> · <b>{{count(s.id,'late')}} en retard</b></ng-container></em></button></div></div></div>
    <h2 class="cw-h2">À surveiller</h2>
    <ul class="cw-list" *ngIf="watch().length; else calm"><li *ngFor="let t of watch()"><span class="cw-dot late"></span><span class="cw-t">{{t.title}}<small>{{deptName(t.deptId)}} · {{nameOf(t.assigneeId)}}</small></span><span class="cw-due late">{{dueLabel(t)}}</span></li></ul>
    <ng-template #calm><p class="cw-empty">Rien en retard. Tout est sous contrôle.</p></ng-template>
    <h2 class="cw-h2">Organisation</h2>
    <div class="cw-org">
      <div class="cw-card"><h3>Ajouter un sous-service</h3><p>Un sous-service s’ajoute sous un service existant de l’entreprise.</p>
        <div class="cw-irow"><select [(ngModel)]="subParent" aria-label="Service parent"><option value="">Choisir le service parent</option><option *ngFor="let d of tops()" [value]="d.id">{{d.name}}</option></select>
          <input [(ngModel)]="subName" (keydown.enter)="addSub()" placeholder="Nom du sous-service" aria-label="Nom du sous-service" maxlength="80" />
          <button type="button" class="secondary" (click)="addSub()" [disabled]="!subParent || !subName.trim()">Ajouter</button></div></div>
      <div class="cw-card"><h3>Besoin d’un nouveau service ?</h3><p>Les services et leurs codes sont créés par Ma’at. Envoyez votre demande, elle sera traitée par l’équipe de la plateforme.</p>
        <div class="cw-irow"><input [(ngModel)]="askName" (keydown.enter)="askService()" placeholder="Ex. Service juridique" aria-label="Nom du service demandé" maxlength="80" />
          <button type="button" class="secondary" (click)="askService()" [disabled]="!askName.trim()">Envoyer à Ma’at</button></div>
        <ul class="cw-asked" *ngIf="asked('service').length"><li *ngFor="let r of asked('service')"><span>{{r.text}}</span><em>{{r.status==='accepted' ? 'Acceptée' : r.status==='declined' ? 'Refusée' : 'Envoyée à Ma’at'}} · {{r.at | date:'dd/MM'}}</em></li></ul></div>
    </div>
  </section>

  <!-- SERVICES -->
  <section *ngIf="!gated() && tab()==='services'" aria-label="Vue service">
    <div class="cw-dtabs" role="tablist"><button type="button" role="tab" *ngFor="let d of visibleDepts()" [attr.aria-selected]="dept()?.id===d.id" [class.on]="dept()?.id===d.id" [class.sub]="d.parentId" (click)="deptId.set(d.id)">{{d.parentId ? '↳ ' : ''}}{{d.name}}</button></div>
    <ng-container *ngIf="dept() as d; else noDept">
      <div class="cw-sub"><div><h2>{{fullName(d)}}</h2><p>Responsable : {{leadOf(d.id)}} · {{count(d.id,'open')}} ouvertes<ng-container *ngIf="subs(d.id).length"> · inclut {{subs(d.id).length}} sous-service{{subs(d.id).length>1?'s':''}}</ng-container></p></div></div>
      <div class="cw-subform" *ngIf="canSub(d) && role()!=='admin'"><details class="cw-edit"><summary>Créer un sous-service</summary><div class="cw-irow"><input [(ngModel)]="subHere" [ngModelOptions]="{standalone:true}" (keydown.enter)="addSubIn(d)" placeholder="Nom du sous-service" aria-label="Nom du sous-service" maxlength="80" /><button type="button" class="secondary" (click)="addSubIn(d)" [disabled]="!subHere.trim()">Créer dans {{d.name}}</button></div></details></div>
      <div class="cw-add-row" *ngIf="canCreate()"><button type="button" class="primary" (click)="newTask(d.id)">Nouvelle tâche</button>
        <details class="cw-edit cw-steps" *ngIf="canManage() || role()==='lead'"><summary>Actions par défaut du service</summary>
          <p class="cw-pool-sub">Chaque nouvelle tâche de ce service démarre avec ces actions, dans cet ordre. Une par ligne.</p>
          <textarea rows="4" [ngModel]="stepsText(d.id)" (ngModelChange)="stepsDraft=$event" [ngModelOptions]="{standalone:true}" [attr.aria-label]="'Actions par défaut de '+d.name"></textarea>
          <button type="button" class="secondary" (click)="saveSteps(d.id)">Enregistrer</button></details></div>
      <div class="cw-req" *ngIf="canEdit()"><span class="cw-rl">Demander à un autre service</span>
        <select [(ngModel)]="reqDept" aria-label="Service destinataire"><option value="">Choisir un service</option><option *ngFor="let o of otherDepts(d.id)" [value]="o.id">{{fullName(o)}}</option></select>
        <input [(ngModel)]="reqTitle" (keydown.enter)="sendRequest(d)" placeholder="Ex. Valider le devis du client" aria-label="Objet de la demande" maxlength="150" />
        <button type="button" class="secondary" (click)="sendRequest(d)" [disabled]="!reqDept || !reqTitle.trim()">Envoyer</button></div>
      <div class="cw-pool" *ngIf="pool(d.id).length && canEdit()"><h3>À prendre <em>{{pool(d.id).length}}</em></h3><p class="cw-pool-sub">Actions prêtes à démarrer et tâches sans responsable.</p>
        <ul class="cw-list rows"><li *ngFor="let p of pool(d.id)"><span class="cw-t"><button type="button" class="cw-open" (click)="openTask(p.task.id)">{{p.action ? p.action.title : p.task.title}}</button><small *ngIf="p.action">{{p.task.title}}</small><small *ngIf="!p.action && p.task.fromDeptId">Demande de {{deptName(p.task.fromDeptId)}}</small></span><span class="cw-due" [class.late]="isLate(p.task)">{{dueLabel(p.task)}}</span>
          <button type="button" class="secondary" (click)="claim(p)">Prendre</button></li></ul></div>
      <h3 class="cw-h3">Workflow du service</h3>
      <input type="search" class="cw-search" [(ngModel)]="search" [ngModelOptions]="{standalone:true}" placeholder="Rechercher par nom ou par numéro (ex. AN-12)" aria-label="Rechercher une tâche" />
      <ul class="cw-list rows"><li *ngFor="let t of filtered(d.id)" [class.done]="t.status==='done'">
        <button type="button" class="cw-st" [attr.data-s]="t.status" [disabled]="!canEdit() || hasActions(t)" (click)="cycle(t)" [attr.aria-label]="'Statut : '+statusLabel[t.status]+(hasActions(t) ? '. Suit les actions.' : '. Changer.')" [title]="hasActions(t) ? statusLabel[t.status]+' · suit les actions' : statusLabel[t.status]"></button>
        <span class="cw-t"><span class="cw-no" *ngIf="t.key">{{prefix()}}-{{t.key}}</span><button type="button" class="cw-open" (click)="openTask(t.id)">{{t.title}}</button><small *ngIf="t.fromDeptId || t.deptId!==d.id">{{t.deptId!==d.id ? deptName(t.deptId) : ''}}{{t.deptId!==d.id && t.fromDeptId ? ' · ' : ''}}{{t.fromDeptId ? 'Demande de '+deptName(t.fromDeptId) : ''}}</small></span>
        <span class="cw-prog" *ngIf="hasActions(t); else plainWho">{{prog(t).done}}/{{prog(t).total}} actions</span>
        <ng-template #plainWho><span class="cw-who-w">
          <app-person-picker *ngIf="whoKey()===t.id; else whoTxt" class="cw-give" [people]="assignees()" [value]="ownerName(t)" [autoFocus]="true" placeholder="Personne ou service" label="Responsable" (valueChange)="assignTo(t,$event)" (cancelled)="whoKey.set('')" />
          <ng-template #whoTxt><span class="cw-who-t" [attr.tabindex]="canGive() ? 0 : null" [attr.title]="canGive() ? 'Double-cliquez pour changer' : null" (dblclick)="canGive() && whoKey.set(t.id)" (keydown.enter)="canGive() && whoKey.set(t.id)">{{ownerName(t) || 'Non assignée'}}</span></ng-template></span></ng-template>
        <span class="cw-due" [class.late]="isLate(t)">{{dueLabel(t)}}</span></li></ul>
      <p class="cw-empty" *ngIf="!deptTasks(d.id).length">Aucune tâche dans ce service pour le moment.</p>
    </ng-container>
    <ng-template #noDept><p class="cw-empty">Aucun service accessible avec ce rôle.</p></ng-template>
  </section>

  <!-- MON WORKFLOW -->
  <section *ngIf="!gated() && tab()==='day'" aria-label="Mon workflow">
    <div class="fl-hero">
      <div class="fl-hero-text"><p class="eyebrow">{{c.name}} · {{persona()?.name}}</p><h1>Mon workflow</h1><p class="subtitle">{{daySummary()}}</p></div>
      <div class="fl-hero-actions"><div class="fl-switch" role="tablist" aria-label="Vue"><button type="button" role="tab" [class.on]="view()==='flow'" [attr.aria-selected]="view()==='flow'" (click)="setView('flow')">Flux</button><button type="button" role="tab" [class.on]="view()==='board'" [attr.aria-selected]="view()==='board'" (click)="setView('board')">Tableau</button></div><button *ngIf="canCreate() && mineDept()" type="button" class="primary" (click)="newTask(mineDept()!.id)">Nouvelle tâche</button></div>
    </div>
    <p class="cw-pool-hint" *ngIf="poolCount()" role="status"><span>{{poolCount()}} {{poolCount()>1?'éléments sans responsable':'élément sans responsable'}} dans vos services.</span><button type="button" class="adm-link" (click)="tab.set('services')">Voir et prendre</button></p>
    <app-flow-board *ngIf="view()==='flow'" [quickAdd]="false" [tasks]="myTasks()" [projectName]="deptNameOf" (open)="openItem($event)" (toggle)="toggleItem($event)" (move)="moveItem($event.task,$event.horizon)" (add)="quickAdd($event)" (bulk)="bulkItems($event)"></app-flow-board>
    <div *ngIf="view()==='board'" class="board-grid" cdkDropListGroup>
      <app-task-column *ngFor="let col of columns" [label]="col.label" [status]="col.status" [tasks]="byStatus(col.status)" [dragDisabled]="true" (taskSelected)="openItem($event)" (taskEdit)="openItem($event)" (taskStatus)="setItemStatus($event.task,$event.status)" (taskAdd)="addIn(col.status)"></app-task-column>
    </div>
  </section>

  <!-- EQUIPE -->
  <section *ngIf="!gated() && tab()==='team'" aria-label="Équipe">
    <div class="cw-lic" *ngIf="canManage()"><h2 class="cw-h2 first">Licence</h2>
      <div class="cw-card"><div class="cw-lic-top"><div><strong>Licence {{licence().plan}}</strong><small>Accordée par Ma’at · valable jusqu’au {{licence().end | date:'dd/MM/yyyy'}}</small></div><span class="cw-pill" [attr.data-l]="licStatus()">{{licStatus()}}</span></div>
        <div class="cw-seats"><span class="cw-bar" role="img" [attr.aria-label]="seatsUsed()+' places utilisées sur '+licence().seats"><i [style.width.%]="seatsPct()"></i></span><span class="cw-seat-n"><b>{{seatsUsed()}}</b> / {{licence().seats}} places utilisées</span></div>
        <div class="cw-lic-act"><button type="button" class="secondary" (click)="askLicence()">Demander un changement de licence</button><span class="cw-asked-n" *ngIf="asked('licence').length">Demande envoyée à Ma’at le {{asked('licence')[0].at | date:'dd/MM'}}</span></div></div></div>
    <details><summary>Aperçu des membres de démonstration</summary>
    <div class="cw-invite" *ngIf="canManage()"><h2 class="cw-h2">Inviter quelqu’un</h2>
      <div class="cw-irow"><input type="email" [(ngModel)]="invEmail" (keydown.enter)="invite()" placeholder="prenom.nom@entreprise.com" aria-label="E-mail à inviter" />
        <select [(ngModel)]="invRole" aria-label="Rôle"><option *ngFor="let r of roles" [value]="r">{{roleLabel[r]}}</option></select>
        <select [(ngModel)]="invDept" aria-label="Service"><option *ngFor="let d of ordered()" [value]="d.id">{{fullName(d)}}</option></select>
        <button type="button" class="primary" (click)="invite()" [disabled]="!validEmail(invEmail) || !seatsLeft()">Envoyer l’invitation</button></div>
      <p class="cw-note" *ngIf="!seatsLeft()">Toutes les places de la licence sont utilisées. Demandez plus de places à Ma’at ci-dessus.</p></div>
    <p class="cw-note" *ngIf="!canManage()">Seul un administrateur peut inviter ou changer les rôles.</p>
    <h2 class="cw-h2">Membres ({{ws().members.length}})</h2>
    <table class="cw-table"><thead><tr><th>Personne</th><th>Rôle</th><th>Services</th><th>Statut</th><th></th></tr></thead><tbody>
      <tr *ngFor="let m of ws().members"><td><strong>{{m.name}}</strong><small>{{m.email}}</small></td>
        <td><select *ngIf="canManage(); else rl" [ngModel]="m.role" (ngModelChange)="setRole(m,$event)" [attr.aria-label]="'Rôle de '+m.name"><option *ngFor="let r of roles" [value]="r">{{roleLabel[r]}}</option></select><ng-template #rl>{{roleLabel[m.role]}}</ng-template></td>
        <td><span class="cw-chips ro"><span *ngFor="let d of assigned(m)">{{fullName(d)}}</span><em *ngIf="!assigned(m).length">Aucun service</em></span>
          <details class="cw-edit" *ngIf="canManage()"><summary>Modifier les services</summary><span class="cw-chips"><button type="button" *ngFor="let d of ordered()" [class.on]="m.deptIds.includes(d.id)" (click)="toggleDept(m,d.id)" [attr.aria-pressed]="m.deptIds.includes(d.id)">{{fullName(d)}}</button></span></details></td>
        <td><span class="cw-pill" [attr.data-s]="m.status">{{m.status==='active' ? 'Actif' : 'Invitation envoyée'}}</span></td>
        <td class="cw-act"><a *ngIf="canManage() && m.status==='invited'" class="adm-link" [routerLink]="['/invitation', token(m)]">Ouvrir le lien</a><button *ngIf="canManage() && m.status==='invited'" type="button" class="adm-link" (click)="accept(m)">Simuler l’acceptation</button><button *ngIf="canManage() && m.id!==personaId()" type="button" class="adm-link danger" (click)="remove(m)">Retirer</button></td></tr></tbody></table></details>
  </section>
  <section *ngIf="!gated() && tab()==='activity'" aria-label="Activité" class="cw-log">
    <h2 class="cw-h2 first">Activité</h2><p class="cw-sub">Ce qui s’est passé dans l’espace de {{c.name}}, du plus récent au plus ancien.</p>
    <p *ngIf="!logDays().length" class="cw-empty">Rien pour l’instant. Les créations, changements de statut, actions terminées et documents ajoutés apparaîtront ici.</p>
    <div *ngFor="let d of logDays()" class="cw-log-day"><h3>{{d.label}}</h3>
      <ul><li *ngFor="let e of d.items"><span class="cw-log-av" aria-hidden="true">{{initials(e.by)}}</span>
        <span class="cw-log-txt"><strong>{{e.by}}</strong> {{e.text}}<small *ngIf="keyOf(e.key) as k"> · {{k}}</small></span><time class="num">{{e.at | date:'HH:mm'}}</time></li></ul></div>
  </section>

  <section *ngIf="!gated() && tab()==='access'" aria-label="Mes accès" class="cw-acc">
    <div class="cw-acc-id"><span class="cw-acc-av" aria-hidden="true">{{initials(persona()?.name ?? '')}}</span>
      <div><h2 class="cw-h2 first">{{persona()?.name}}</h2><p class="cw-sub">{{persona()?.email}} · {{c.name}}</p></div>
      <div class="cw-acc-role"><span class="cw-pill" data-s="active">{{roleLabel[role()]}}</span><small>{{roleHelp[role()]}}</small></div></div>
    <div class="cw-acc-grid">
      <div class="cw-card"><h3>Mon périmètre</h3>
        <p class="cw-sub" *ngIf="role()==='admin'; else scoped">Toute l’entreprise : tous les services et leurs sous-services.</p>
        <ng-template #scoped><p class="cw-sub">Les services où vous travaillez, et leurs sous-services.</p></ng-template>
        <ul class="cw-scope"><li *ngFor="let d of visibleDepts()"><span>{{fullName(d)}}</span><code>{{handleOf(d)}}</code><em>{{scopeVia(d)}}</em></li></ul></div>
      <div class="cw-card"><h3>Ce que je peux faire</h3>
        <div class="cw-can" *ngFor="let g of permGroups"><h4>{{g.label}}</h4><ul><li *ngFor="let p of g.items" [attr.data-on]="has(role(),p)"><span aria-hidden="true">{{has(role(),p) ? '✓' : '—'}}</span><span class="sr-only">{{has(role(),p) ? 'Autorisé :' : 'Non autorisé :'}}</span>{{permLabel[p]}}</li></ul></div></div>
    </div>
    <div class="cw-card"><h3>Besoin d’un droit en plus ?</h3>
      <p class="cw-sub">Les droits viennent du groupe de rôles. Demandez à {{adminNames() || 'l’administrateur de l’entreprise'}} de vous changer de groupe ; il le fait depuis l’onglet Équipe.</p></div>
    <h2 class="cw-h2">Les groupes de rôles</h2>
    <p class="cw-sub">Rien n’est permis sans qu’un groupe l’accorde. Votre colonne est repérée.</p>
    <div class="cw-scroll"><table class="cw-matrix"><thead><tr><th scope="col">Droit</th><th scope="col" *ngFor="let r of roles" [class.me]="r===role()">{{roleLabel[r]}}</th></tr></thead>
      <tbody><tr *ngFor="let p of perms"><th scope="row">{{permLabel[p]}}</th><td *ngFor="let r of roles" [class.me]="r===role()" [attr.data-on]="has(r,p)"><span class="sr-only">{{has(r,p) ? 'Oui' : 'Non'}}</span><span aria-hidden="true">{{has(r,p) ? '●' : '—'}}</span></td></tr></tbody></table></div>
    <h2 class="cw-h2">Garde-fous imposés par Ma’at</h2>
    <p class="cw-sub">Un socle de sécurité commun à toutes les entreprises. {{c.name}} peut le renforcer, jamais l’assouplir.</p>
    <ul class="cw-rails"><li *ngFor="let g of guardrails"><strong>{{g.title}}</strong><span>{{g.text}}</span></li></ul>
  </section>
</main>
<app-task-detail *ngIf="openedTask() as ot" [task]="ot" [adapter]="adapter()" (close)="closeTask()" (remove)="closeTask()" (selectTask)="switchTask($event)"></app-task-detail>
<ng-template #missing><main id="main-content" class="cw"><p class="cw-empty">Entreprise introuvable. <a routerLink="/admin">Retour à la console</a></p></main></ng-template>`
})
export class CompanySpaceComponent {
  readonly companyError = signal('');
  private readonly svc = inject(CompanyService); readonly wsSvc = inject(CompanyWorkspaceService); private readonly auth = inject(AuthService);
  private readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map(p => p.get('id') ?? '')), { initialValue: '' });
  readonly company = computed(() => this.svc.companies().find(c => c.id === this.id() || c.slug === this.id()) ?? null);
  readonly ws = computed(() => { const c = this.company(); return c ? this.wsSvc.workspace(c)() : { tasks: [] as WTask[], members: [] as Member[] }; });
  readonly perms = PERMISSIONS; readonly permLabel = PERMISSION_LABEL; has(r: Role, p: (typeof PERMISSIONS)[number]) { return ROLE_GROUPS[r].includes(p); }
  readonly permGroups = PERMISSION_GROUPS; readonly guardrails = MAAT_GUARDRAILS;
  adminNames() { return this.activeMembers().filter(m => m.role === 'admin').map(m => m.name).join(' ou '); }
  /** Why a service is in my perimeter: assigned to it, or a sub-service of one I am in. */
  scopeVia(d: Department) { if (this.role() === 'admin') return 'Administrateur'; const p = this.persona(); return p?.deptIds.includes(d.id) ? 'Affecté' : 'Via ' + (this.company()?.departments.find(x => x.id === d.parentId)?.name ?? 'son service parent'); }
  readonly roles: Role[] = ['admin', 'lead', 'member', 'reader']; readonly roleLabel = ROLE_LABEL; readonly roleHelp = ROLE_HELP;
  readonly statusLabel: Record<WStatus, string> = { todo: 'À faire', doing: 'En cours', done: 'Terminée' };
  /** When the signed-in person is a member of this company, they see their own space instead of the preview. */
  readonly self = computed(() => { const email = this.auth.user()?.email?.toLowerCase(); if (!email || this.auth.adminAccess()) return null; return this.ws().members.find(m => m.status === 'active' && m.email.toLowerCase() === email) ?? null; });
  readonly personaId = signal(''); readonly tab = signal<Tab>('direction'); readonly deptId = signal('');
  newTitle = ''; subParent = ''; subName = ''; askName = ''; reqDept = ''; reqTitle = ''; invEmail = ''; invRole: Role = 'member'; invDept = '';

  readonly activeMembers = computed(() => this.ws().members.filter(m => m.status === 'active'));
  readonly logDays = computed(() => {
    const days = new Map<string, { label: string; items: Activity[] }>(); const today = new Date().toDateString(), yest = new Date(Date.now() - 864e5).toDateString();
    for (const e of this.ws().log ?? []) { const d = new Date(e.at), k = d.toDateString();
      if (!days.has(k)) days.set(k, { label: k === today ? 'Aujourd’hui' : k === yest ? 'Hier' : d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }), items: [] });
      days.get(k)!.items.push(e); }
    return [...days.values()];
  });
  /** Task number as shown elsewhere (AN-12), from the journal's stored key. */
  keyOf(key?: number) { const c = this.company(); return c && key ? keyPrefixOf(c.name) + '-' + key : ''; }
  /** What the journal says is addressed to me and I have not marked as read. Read state is per person, kept in the browser. */
  private readonly seenAt = signal('');
  readonly unreadMine = computed(() => { const me = this.self(); if (!me) return []; const seen = this.seenAt();
    return (this.ws().log ?? []).filter(e => e.to?.includes(me.id) && e.note && e.at > seen); });
  private seenKey() { const c = this.company(), me = this.self(); return c && me ? `maat_cw_seen_${c.id}_${me.id}` : ''; }
  markSeen() { const k = this.seenKey(); const now = new Date().toISOString(); this.seenAt.set(now); try { if (k) localStorage.setItem(k, now); } catch { /* optional */ } }
  openNews(e: Activity) { if (e.tid) this.openTask(e.tid); }
  readonly persona = computed(() => this.ws().members.find(m => m.id === this.personaId()) ?? this.activeMembers()[0] ?? null);
  readonly role = computed<Role>(() => this.persona()?.role ?? 'reader');
  readonly canEdit = computed(() => this.allow('task.edit'));
  readonly canManage = computed(() => this.allow('member.manage'));
  readonly visibleDepts = computed<Department[]>(() => { const c = this.company(); if (!c) return []; const p = this.persona(); const all = orderedDepts(c.departments); return this.role() === 'admin' ? all : all.filter(d => p?.deptIds.includes(d.id) || (!!d.parentId && p?.deptIds.includes(d.parentId))); });
  readonly dept = computed(() => this.visibleDepts().find(d => d.id === this.deptId()) ?? this.visibleDepts()[0] ?? null);
  readonly tabs = computed<{ id: Tab; label: string }[]>(() => this.role() === 'admin'
    ? [{ id: 'direction', label: 'Direction' }, { id: 'services', label: 'Services' }, { id: 'day', label: 'Mon workflow' }, { id: 'team', label: 'Équipe' }, { id: 'activity', label: 'Activité' }, { id: 'access', label: 'Mes accès' }]
    : [{ id: 'day', label: 'Mon workflow' }, { id: 'services', label: 'Services' }, { id: 'team', label: 'Équipe' }, { id: 'access', label: 'Mes accès' }]);
  readonly licence = computed(() => { const c = this.company(); return c ? licenceOf(c) : { plan: 'Essai', seats: 0, start: '', end: '' }; });
  readonly lp = computed(() => licencePhase(this.licence().end));
  allow(p: Parameters<typeof can>[1]) { return canUnder(this.role(), p, this.lp().phase); }
  /** The space is closed to this person: locked for everyone, or past the read-only period and not an administrator. */
  readonly gated = computed(() => this.lp().phase === 'locked' || (this.lp().phase === 'admin-only' && this.role() !== 'admin'));
  readonly licBanner = computed(() => { const { phase, daysLeft, daysOver } = this.lp(); const s = (n: number) => n + ' jour' + (n > 1 ? 's' : '');
    if (phase === 'soon') return daysLeft === 0 ? 'Votre licence expire aujourd’hui.' : 'Votre licence expire dans ' + s(daysLeft) + '.';
    if (phase === 'readonly') return 'Licence expirée depuis ' + s(daysOver) + ' : l’espace est en lecture seule. Dans ' + s(15 - daysOver) + ', seul l’administrateur pourra y accéder.';
    if (phase === 'admin-only') return 'Licence expirée depuis ' + s(daysOver) + ' : lecture seule, accès réservé à l’administrateur. Verrouillage complet dans ' + s(31 - daysOver) + '.';
    return ''; });
  canSub(d: Department) { return this.allow('service.edit') && (this.role() === 'admin' || !!this.persona()?.deptIds.includes(d.id)); }
  subHere = '';
  addSubIn(d: Department) { this.subParent = d.id; this.subName = this.subHere; this.addSub(); this.subHere = ''; }
  readonly licStatus = computed(() => { const c = this.company(); return c ? licenceStatus(c) : 'Active'; });
  readonly seatsUsed = computed(() => this.ws().members.length);
  readonly seatsLeft = computed(() => Math.max(0, this.licence().seats - this.seatsUsed()));
  readonly seatsPct = computed(() => this.licence().seats ? Math.min(100, Math.round(this.seatsUsed() / this.licence().seats * 100)) : 0);
  asked(kind: 'service' | 'licence') { return (this.ws().requests ?? []).filter(r => r.kind === kind); }
  readonly kpi = computed(() => { const t = this.ws().tasks; const today = dayISO(); const open = t.filter(x => x.status !== 'done'); return { open: open.length, late: open.filter(x => x.due < today).length, done: t.length - open.length, requests: open.filter(x => x.fromDeptId).length }; });
  readonly watch = computed(() => this.ws().tasks.filter(t => t.status !== 'done' && t.due < dayISO()).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6));
  readonly dayGroups = computed(() => {
    const me = this.persona()?.id; const today = dayISO(); const week = dayISO(7);
    const mine = this.ws().tasks.filter(t => t.assigneeId === me && t.status !== 'done').sort((a, b) => a.due.localeCompare(b.due));
    return [{ label: 'En retard', late: true, tasks: mine.filter(t => t.due < today) }, { label: 'Aujourd’hui', late: false, tasks: mine.filter(t => t.due === today) }, { label: 'Cette semaine', late: false, tasks: mine.filter(t => t.due > today && t.due <= week) }, { label: 'Plus tard', late: false, tasks: mine.filter(t => t.due > week) }];
  });
  /** Mon workflow: my actions that are ready now, the ones that wait for someone, and what I finished. */
  readonly flowCols = computed(() => {
    const me = this.persona()?.id; const now: FlowItem[] = [], next: FlowItem[] = [], done: FlowItem[] = [];
    for (const task of this.ws().tasks) {
      const acts = actionsOf(task);
      if (acts.length) { for (const action of acts.filter(a => a.assigneeId === me)) (action.done ? done : isReady(task, action) ? now : next).push({ key: task.id + action.id, task, action }); }
      else if (task.assigneeId === me) (task.status === 'done' ? done : now).push({ key: task.id, task });
    }
    const byDue = (a: FlowItem, b: FlowItem) => a.task.due.localeCompare(b.task.due);
    return [{ id: 'now', label: 'À faire maintenant', empty: 'Rien à faire pour le moment.', items: now.sort(byDue) },
      { id: 'next', label: 'Ensuite', empty: 'Aucune action en attente.', items: next.sort(byDue) },
      { id: 'done', label: 'Terminées', empty: 'Rien de terminé récemment.', items: done.sort(byDue).reverse().slice(0, 5) }];
  });
  readonly poolCount = computed(() => new Set(this.visibleDepts().flatMap(d => this.pool(d.id).map(i => i.key))).size);
  readonly openId = signal('');
  readonly opened = computed(() => this.ws().tasks.find(t => t.id === this.openId()) ?? null);
  readonly dayCount = computed(() => this.dayGroups().reduce((n, g) => n + g.tasks.length, 0));

  constructor() {
    effect(() => { const k = this.seenKey(); if (k) { try { this.seenAt.set(localStorage.getItem(k) ?? ''); } catch { /* optional */ } } });
    effect(() => { this.wsSvc.actor = this.persona()?.name ?? ''; });
    effect(() => { const me = this.self(); if (me && this.personaId() !== me.id) { this.personaId.set(me.id); this.tab.set(me.role === 'admin' ? 'direction' : 'day'); } });
    effect(() => { const first = this.ws().members.find(m => m.role === 'admin' && m.status === 'active') ?? this.activeMembers()[0]; if (first && !this.ws().members.some(m => m.id === this.personaId())) this.personaId.set(first.id); });
    effect(() => { if (!this.tabs().some(t => t.id === this.tab())) this.tab.set(this.tabs()[0].id); });
    effect(() => { const c = this.company(); if (c && !this.invDept) this.invDept = c.departments[0]?.id ?? ''; });
  }
  async addSub() {
    const c = this.company(); const name = this.subName.trim(); if (!c || !this.subParent || !name) return;
    if (c.departments.some(d => d.parentId === this.subParent && d.name.toLowerCase() === name.toLowerCase())) { this.subName = ''; return; }
    try { await this.svc.update(c.id, { ...c, departments: [...c.departments, { id: this.svc.newId(), name, head: '', headEmail: '', parentId: this.subParent }] }); this.subName = ''; }
    catch (e) { this.companyError.set(e instanceof Error ? e.message : 'Enregistrement impossible.'); }
  }
  askService() { const t = this.askName.trim(); if (!t) return; this.wsSvc.request(this.c(), 'service', t); this.askName = ''; }
  askLicence() { this.wsSvc.request(this.c(), 'licence', 'Changement de licence'); }
  assigned(m: Member) { return this.ordered().filter(d => m.deptIds.includes(d.id)); }
  addMine() { const d = this.mineDept(); const title = this.newTitle.trim(); if (!d || !title) return; this.addTask(d); }
  mineDept() { const p = this.persona(); const all = this.ordered(); return all.find(d => p?.deptIds.includes(d.id)) ?? null; }
  tops() { return topLevel(this.company()?.departments ?? []); }
  subs(id: string) { return childrenOf(this.company()?.departments ?? [], id); }
  subCount() { const d = this.company()?.departments ?? []; return d.length - topLevel(d).length; }
  ordered() { return orderedDepts(this.company()?.departments ?? []); }
  fullName(d: Department) { return pathName(this.company()?.departments ?? [], d); }
  private ids(id: string) { return subtreeIds(this.company()?.departments ?? [], id); }
  initials(n: string) { return n.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join(''); }
  setPersona(id: string) { this.personaId.set(id); this.tab.set(this.role() === 'admin' ? 'direction' : 'services'); }
  openDept(id: string) { this.deptId.set(id); this.tab.set('services'); }
  deptName(id?: string) { const d = this.company()?.departments.find(x => x.id === id); return d ? this.fullName(d) : ''; }
  nameOf(id?: string) { return this.ws().members.find(m => m.id === id)?.name ?? 'Non assignée'; }
  leadOf(deptId: string) { const m = this.ws().members.find(x => x.role === 'lead' && x.deptIds.includes(deptId)); return m ? m.name : 'Pas de responsable'; }
  members(deptId: string) { const ids = this.ids(deptId); return this.ws().members.filter(m => m.status === 'active' && m.deptIds.some(i => ids.includes(i))); }
  otherDepts(id: string) { return (this.company()?.departments ?? []).filter(d => d.id !== id); }
  /** What nobody has taken yet in a service: ready actions without an assignee, and tasks without actions or owner. */
  pool(id: string): FlowItem[] {
    const ids = this.ids(id); const out: FlowItem[] = [];
    for (const task of this.ws().tasks.filter(t => ids.includes(t.deptId) && t.status !== 'done')) {
      const acts = actionsOf(task);
      if (acts.length) acts.filter(a => !a.assigneeId && isReady(task, a)).forEach(action => out.push({ key: task.id + action.id, task, action }));
      else if (!task.assigneeId) out.push({ key: task.id, task });
    }
    return out.sort((a, b) => a.task.due.localeCompare(b.task.due));
  }
  canGive() { return this.allow('task.assign'); }
  claim(i: FlowItem) { const me = this.persona()?.id; if (!me) return; i.action ? this.wsSvc.assignAction(this.c(), i.task.id, i.action.id, me) : this.wsSvc.assign(this.c(), i.task.id, me); }
  release(i: FlowItem) { i.action ? this.wsSvc.assignAction(this.c(), i.task.id, i.action.id, undefined) : this.wsSvc.assign(this.c(), i.task.id, undefined); }
  /** Checking an action (or a task without actions) takes it out of my workflow. */
  check(i: FlowItem) { i.action ? this.wsSvc.toggleAction(this.c(), i.task.id, i.action.id) : this.wsSvc.setStatus(this.c(), i.task.id, i.task.status === 'done' ? 'todo' : 'done'); }
  canCheck(i: FlowItem) { return (this.allow('task.check') && canCheckAction(this.role(), this.persona()?.id ?? '', i.action?.assigneeId ?? i.task.assigneeId)) && (!i.action || i.action.done || isReady(i.task, i.action)); }
  waitText(i: FlowItem) { return i.action ? waitingOn(i.task, i.action).map(a => a.title + (a.assigneeId ? ' (' + this.nameOf(a.assigneeId).split(' ')[0] + ')' : '')).join(', ') : ''; }
  hasActions(t: WTask) { return actionsOf(t).length > 0; }
  prog(t: WTask) { return progressOf(t); }
  /** The retained task view works on personal tasks: company tasks are shown through this translation. */
  private names() { return new Map(this.ws().members.map(m => [m.id, m.name] as const)); }
  private toTask(t: WTask, withSteps = true): Task {
    const names = this.names();
    const subs: SubTask[] = withSteps ? actionsOf(t).map(a => ({ id: a.id, title: a.title, completed: a.done, ...(a.description ? { description: a.description } : {}), ...(a.assigneeId ? { assignee: names.get(a.assigneeId) } : {}) })) : [];
    return { id: t.id, title: t.title, description: t.description ?? '', status: t.status === 'doing' ? 'in-progress' : t.status, priority: t.priority ?? 'medium', comments: t.comments, ...(t.attachments?.length ? { attachments: t.attachments } : {}), subTasks: subs, createdAt: new Date(), dueDate: new Date(t.due), userId: this.persona()?.id ?? '', projectId: t.deptId, key: t.key, keyPrefix: keyPrefixOf(this.company()?.name ?? ''), ...(t.assigneeId ? { assigneeId: t.assigneeId } : {}) };
  }
  readonly openedTask = computed<Task | null>(() => { const t = this.opened(); return t ? this.toTask(t) : null; });
  readonly adapter = computed<TaskDetailAdapter>(() => ({
    people: this.people(), projectName: this.opened() ? this.deptName(this.opened()!.deptId) : '', siblings: this.opened() ? this.ws().tasks.filter(t => t.deptId === this.opened()!.deptId).map(t => this.toTask(t, false)) : [], groups: this.groupHandles(), owner: this.opened() ? this.ownerName(this.opened()!) : '',
    assignTask: (id: string, name: string) => { const t = this.ws().tasks.find(x => x.id === id); if (t) this.assignTo(t, name); },
    updateTask: (t: Task) => this.writeBack(t),
    toggleSubTask: (taskId: string, subId: string) => {
      const task = this.ws().tasks.find(x => x.id === taskId), a = task && actionsOf(task).find(x => x.id === subId); if (!task || !a) return;
      if (!(this.allow('task.check') && canCheckAction(this.role(), this.persona()?.id ?? '', a.assigneeId))) throw new Error('Seule la personne assignée (ou un responsable) peut cocher cette action.');
      if (!a.done && !isReady(task, a)) throw new Error('Cette action attend : ' + waitingOn(task, a).map(w => w.title).join(', ') + '.');
      this.wsSvc.toggleAction(this.c(), taskId, subId);
    },
    updateTaskStatus: (taskId: string, s: Status) => { if (!this.canEdit()) throw new Error('Votre rôle est en lecture seule.'); this.wsSvc.setStatus(this.c(), taskId, s === 'in-progress' ? 'doing' : s); },
    archiveTask: () => { throw new Error('Une tâche d’entreprise ne s’archive pas ici.'); },
  }));
  // ---- Mon workflow: same views as the personal board, fed with what is mine ----
  readonly view = signal<'flow' | 'board'>('flow');
  setView(v: 'flow' | 'board') { this.view.set(v); }
  readonly columns: { status: Status; label: string }[] = [{ status: 'todo', label: 'À faire' }, { status: 'in-progress', label: 'En cours' }, { status: 'done', label: 'Terminé' }];
  readonly deptNameOf = (id?: string) => (id ? this.deptName(id) : '');
  /** My tasks, plus the actions assigned to me that are ready. An action waiting for someone stays out until its turn comes. */
  readonly myTasks = computed<Task[]>(() => {
    const me = this.persona()?.id; if (!me) return [];
    const out: Task[] = [];
    for (const t of this.ws().tasks) {
      if (t.assigneeId === me) { out.push(this.toTask(t)); continue; }
      for (const a of actionsOf(t)) if (a.assigneeId === me && (a.done || isReady(t, a)))
        out.push({ ...this.toTask(t, false), id: t.id + '~' + a.id, title: a.title, description: a.description ?? '', status: a.done ? 'done' : 'todo', tags: [t.title], assigneeId: me });
    }
    return out;
  });
  byStatus(s: Status) { return this.myTasks().filter(t => t.status === s); }
  readonly daySummary = computed(() => { const open = this.myTasks().filter(t => t.status !== 'done'); const late = open.filter(t => t.dueDate && dayISO(0) > new Date(t.dueDate).toISOString().slice(0, 10)).length; return open.length ? open.length + (open.length > 1 ? ' éléments à traiter' : ' élément à traiter') + (late ? ' · ' + late + ' en retard' : '') : 'Rien en attente. Profitez-en.'; });
  private split(id: string) { const [t, a] = id.split('~'); return { task: this.ws().tasks.find(x => x.id === t), actionId: a }; }
  openItem(item: Task) { this.openTask(item.id.split('~')[0]!); }
  toggleItem(item: Task) { const { task, actionId } = this.split(item.id); if (!task) return;
    if (actionId) { const a = actionsOf(task).find(x => x.id === actionId); if (a && (this.allow('task.check') && canCheckAction(this.role(), this.persona()?.id ?? '', a.assigneeId)) && (a.done || isReady(task, a))) this.wsSvc.toggleAction(this.c(), task.id, actionId); }
    else if (!this.hasActions(task) && this.canEdit()) this.wsSvc.setStatus(this.c(), task.id, task.status === 'done' ? 'todo' : 'done'); else this.openTask(task.id); }
  setItemStatus(item: Task, s: Status) { if ((item.status === 'done') !== (s === 'done')) { this.toggleItem(item); return; } const { task, actionId } = this.split(item.id); if (task && !actionId && !this.hasActions(task) && this.canEdit()) this.wsSvc.setStatus(this.c(), task.id, s === 'in-progress' ? 'doing' : s); }
  private dueFor(h: Horizon | QuickAdd['horizon']) { return h === 'today' ? dayISO(0) : h === 'week' ? dayISO(3) : dayISO(14); }
  moveItem(item: Task, h: Horizon) { const { task } = this.split(item.id); if (!task || !this.canEdit()) return; if (h === 'done') { this.toggleItem(item); return; } this.wsSvc.patchTask(this.c(), task.id, t => ({ ...t, due: this.dueFor(h) })); }
  /** A task you create is yours by default; double-click the name to give it to someone or to a service. */
  quickAdd(q: QuickAdd) { const d = this.mineDept(); if (!d || !this.allow('task.create')) return; this.wsSvc.newTask(this.c(), { title: q.title.replace(/(^|\s)[#!]\S*/g, ' ').replace(/\s+/g, ' ').trim() || q.title.trim(), deptId: d.id, status: 'todo', due: this.dueFor(q.horizon), assigneeId: this.persona()?.id }); }
  search = '';
  prefix() { return keyPrefixOf(this.company()?.name ?? ''); }
  filtered(id: string) { const q = this.search.trim().toLowerCase().replace(/^#/, ''); const all = this.deptTasks(id, true); if (!q) return all; return all.filter(t => t.title.toLowerCase().includes(q) || (t.key !== undefined && (this.prefix() + '-' + t.key).toLowerCase().includes(q))); }
  canCreate() { return this.allow('task.create'); }
  stepsDraft: string | null = null;
  stepsText(id: string) { return this.stepsDraft ?? this.wsSvc.stepsFor(this.c(), id).join('\n'); }
  saveSteps(id: string) { if (this.stepsDraft !== null) this.wsSvc.setSteps(this.c(), id, this.stepsDraft.split('\n')); this.stepsDraft = null; }
  /** Creating opens the task panel at once: description on the left, the service's actions on the right. */
  newTask(deptId: string, status: Status = 'todo') { if (!this.canCreate()) return; this.openId.set(this.wsSvc.createTask(this.c(), deptId, this.persona()?.id, status === 'in-progress' ? 'doing' : status)); }
  addIn(status: Status) { const d = this.mineDept(); if (d) this.newTask(d.id, status); }
  bulkItems(b: BulkAction) { const items = this.myTasks().filter(t => b.ids.includes(t.id)); for (const it of items) { if (b.action === 'done') { if (it.status !== 'done') this.toggleItem(it); } else if (b.action === 'today' || b.action === 'later') this.moveItem(it, b.action === 'today' ? 'today' : 'later'); } }
  // ---- Who: people, or a service through its role group ----
  readonly whoKey = signal('');
  private slug(x: string) { return x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  /** Handle of a service's role group, e.g. @achats-atelier-nord. */
  handleOf(d: Department) { return '@' + deptCode(this.company()?.name ?? '', d); }
  groupHandles() { return this.ordered().map(d => this.handleOf(d)); }
  assignees() { return [...this.activeMembers().map(m => m.name), ...this.groupHandles()]; }
  ownerName(t: WTask) { return t.assigneeId ? this.names().get(t.assigneeId) ?? '' : ''; }
  assignTo(t: WTask, value: string) {
    this.whoKey.set(''); if (!this.allow('task.assign')) return;
    if (!value) { this.wsSvc.assign(this.c(), t.id, undefined); return; }
    if (value.startsWith('@')) { const d = this.ordered().find(x => this.handleOf(x) === value); if (d) this.wsSvc.patchTask(this.c(), t.id, cur => ({ ...cur, assigneeId: undefined, ...(d.id !== cur.deptId ? { deptId: d.id, fromDeptId: cur.deptId } : {}) })); return; }
    const m = this.activeMembers().find(x => x.name === value); if (m) this.wsSvc.assign(this.c(), t.id, m.id);
  }
  people() { return this.activeMembers().map(m => m.name); }
  private writeBack(t: Task) {
    if (!this.canEdit()) throw new Error('Votre rôle est en lecture seule.');
    const byName = (n?: string) => n ? this.activeMembers().find(m => m.name.toLowerCase() === n.trim().toLowerCase())?.id : undefined;
    const unknown = t.subTasks.find(s => s.assignee && !byName(s.assignee)); if (unknown) throw new Error('« ' + unknown.assignee + ' » ne fait pas partie de cet espace.');
    this.wsSvc.patchTask(this.c(), t.id, cur => {
      const old = new Map(actionsOf(cur).map(a => [a.id, a]));
      const actions = t.subTasks.map((s, i) => { const o = old.get(s.id); return o ? { ...o, title: s.title, description: s.description, assigneeId: byName(s.assignee), done: s.completed } : { id: s.id, title: s.title, description: s.description, assigneeId: byName(s.assignee), done: s.completed, after: i > 0 ? [t.subTasks[i - 1]!.id] : [] }; });
      const ids = new Set(actions.map(a => a.id));
      return withActions({ ...cur, title: t.title.trim() || cur.title, description: t.description, attachments: t.attachments, comments: t.comments, priority: t.priority, due: t.dueDate ? new Date(t.dueDate).toISOString().slice(0, 10) : cur.due }, actions.map(a => ({ ...a, after: a.after.filter(i => ids.has(i)) })));
    });
  }
  openTask(id: string) {
    const me = this.persona(), t = this.ws().tasks.find(x => x.id === id); const parentOf = (d: string) => this.company()?.departments.find(x => x.id === d)?.parentId;
    if (!me || !t || !canSeeTask(me, { deptId: t.deptId, assigneeId: t.assigneeId, actions: actionsOf(t) }, parentOf)) return; this.openId.set(id); }
  switchTask(t: Task) { const id = t.id.split('~')[0]!; this.closeTask(); this.openTask(id); }
  closeTask() {
    const t = this.opened(); this.openId.set('');
    /** A task left blank is not kept. */
    if (t && t.title === 'Nouvelle tâche' && !t.description) this.wsSvc.removeTask(this.c(), t.id);
  }
  deptTasks(id: string, withoutPool = false) { const ids = this.ids(id); return this.ws().tasks.filter(t => ids.includes(t.deptId) && !(withoutPool && this.canEdit() && !t.assigneeId && !t.actions?.length && t.status !== 'done')).sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0) || a.due.localeCompare(b.due)); }
  count(id: string, k: 'open' | 'late') { const ids = this.ids(id); const t = this.ws().tasks.filter(x => ids.includes(x.deptId) && x.status !== 'done'); return k === 'open' ? t.length : t.filter(x => x.due < dayISO()).length; }
  pct(id: string) { const ids = this.ids(id); const t = this.ws().tasks.filter(x => ids.includes(x.deptId)); return t.length ? Math.round(t.filter(x => x.status === 'done').length / t.length * 100) : 0; }
  isLate(t: WTask) { return t.status !== 'done' && t.due < dayISO(); }
  dueLabel(t: WTask) {
    if (t.status === 'done') return 'Terminée'; const today = dayISO(); if (t.due === today) return 'Aujourd’hui';
    const diff = Math.round((new Date(t.due).getTime() - new Date(today).getTime()) / 864e5);
    return diff < 0 ? 'En retard · ' + -diff + ' j' : diff === 1 ? 'Demain' : new Date(t.due).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  }
  validEmail(v: string) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()); }
  private c() { return this.company()!; }
  cycle(t: WTask) { this.wsSvc.setStatus(this.c(), t.id, t.status === 'todo' ? 'doing' : t.status === 'doing' ? 'done' : 'todo'); }
  assign(t: WTask, id: string) { this.wsSvc.assign(this.c(), t.id, id || undefined); }
  addTask(d: Department) { const title = this.newTitle.trim(); if (!title) return; this.wsSvc.newTask(this.c(), { title, deptId: d.id, status: 'todo', due: dayISO(3), assigneeId: this.persona()?.id }); this.newTitle = ''; }
  sendRequest(d: Department) { const title = this.reqTitle.trim(); if (!title || !this.reqDept) return; this.wsSvc.newTask(this.c(), { title, deptId: this.reqDept, fromDeptId: d.id, status: 'todo', due: dayISO(2) }); this.reqTitle = ''; this.reqDept = ''; }
  invite() { if (!this.validEmail(this.invEmail)) return; this.wsSvc.invite(this.c(), this.invEmail.trim(), this.invRole, this.invDept ? [this.invDept] : []); this.invEmail = ''; }
  setRole(m: Member, r: Role) { this.wsSvc.setRole(this.c(), m.id, r); }
  toggleDept(m: Member, d: string) { this.wsSvc.toggleDept(this.c(), m.id, d); }
  token(m: Member) { return this.wsSvc.inviteToken(this.c(), m.id); }
  accept(m: Member) { this.wsSvc.accept(this.c(), m.id); }
  remove(m: Member) { this.wsSvc.removeMember(this.c(), m.id); }
}
