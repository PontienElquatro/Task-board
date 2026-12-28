import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MaatRequest, CompanyWorkspaceService, templateTitles } from '../company/company-workspace.service';
import { IconComponent } from '../shared/icon.component';
import { CompanyMembersPanelComponent } from '../company/company-members-panel.component';
import { LICENCE_PLANS, LicencePlan, licenceOf, licenceStatus, newLicence, Company, CompanyService, DEPARTMENT_PRESETS, Department, SECTORS, SIZES, childrenOf, deptCode, orderedDepts, slugify, topLevel } from './company.service';

type View = 'list' | 'form' | 'detail';

@Component({
  selector: 'app-admin-companies', standalone: true, imports: [CommonModule, FormsModule, IconComponent, RouterLink, CompanyMembersPanelComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<!-- LISTE -->
<section *ngIf="view()==='list'" class="adm-card co">
  <p class="co-local-note" role="note">Les entreprises sont enregistrées dans le répertoire Ma’at. Activez un espace avant d’inviter son premier administrateur.</p>
  <header class="co-head"><div><h2>Entreprises</h2><p class="adm-note">Chaque entreprise dispose de son espace Ma’at, organisé par services.</p></div>
    <button type="button" class="primary" (click)="startNew()"><app-icon name="plus" /> Nouvelle entreprise</button></header>
  <section class="co-req" *ngIf="pending().length" aria-label="Demandes des entreprises"><h3>Demandes à traiter <em>{{pending().length}}</em></h3>
    <ul><li *ngFor="let p of pending()"><span class="co-req-k" [attr.data-k]="p.request.kind">{{p.request.kind==='service' ? 'Nouveau service' : 'Licence'}}</span>
      <span class="co-req-t"><strong>{{p.company.name}}</strong><small>{{p.request.kind==='service' ? p.request.text : 'Demande de changement de licence · ' + licOf(p.company).plan + ', ' + licOf(p.company).seats + ' places'}} · {{p.request.at | date:'dd/MM'}}</small></span>
      <button type="button" class="adm-link quiet" (click)="decline(p)">Refuser</button><button type="button" class="secondary" (click)="accept(p)">{{p.request.kind==='service' ? 'Créer le service' : 'Ouvrir la licence'}}</button></li></ul></section>
  <ul *ngIf="service.companies().length; else empty" class="co-list">
    <li *ngFor="let c of service.companies()"><button type="button" class="co-row" (click)="open(c.id)">
      <span class="co-logo" aria-hidden="true">{{initials(c.name)}}</span>
      <span class="co-main"><strong>{{c.name}}</strong><small>{{c.sector}} · {{c.size}} · Licence {{licOf(c).plan}}</small></span>
      <span class="co-depts">{{tops(c.departments).length}} service{{tops(c.departments).length>1?'s':''}}</span>
      <span class="co-badge" [attr.data-s]="c.status">{{statusLabel(c.status)}}</span>
      <app-icon name="chevron" class="co-go" />
    </button></li>
  </ul>
  <ng-template #empty><div class="co-empty"><h3>Aucune entreprise pour le moment</h3><p>Créez le premier espace en renseignant l’entreprise et ses services.</p><button type="button" class="primary" (click)="startNew()">Créer une entreprise</button></div></ng-template>
</section>

<!-- FICHE (création / modification) -->
<section *ngIf="view()==='form'" class="adm-card co" aria-labelledby="co-form-h">
  <p class="co-local-note" role="note">Brouillon local uniquement. L’enregistrement ne transmet aucune donnée au serveur et n’envoie aucune invitation.</p>
  <header class="co-head"><div><button type="button" class="adm-link" (click)="back()">← Entreprises</button><h2 id="co-form-h">{{editingId() ? 'Modifier l’entreprise' : 'Nouvelle entreprise'}}</h2></div></header>
  <div class="co-form" role="group" aria-label="Fiche entreprise">
    <div class="co-col">
      <h3 class="co-h3"><span>1</span>Identité</h3>
      <label class="co-f"><span>Nom de l’entreprise <b>*</b></span><input [ngModel]="f.name" (ngModelChange)="f.name=$event;touch()" maxlength="100" placeholder="Ex. Atelier Nord" /></label>
      <p class="co-err" *ngIf="touched() && !f.name.trim()">Le nom est obligatoire.</p>
      <div class="co-2"><label class="co-f">Secteur<select [(ngModel)]="f.sector"><option *ngFor="let s of sectors" [value]="s">{{s}}</option></select></label>
      <label class="co-f">Taille<select [(ngModel)]="f.size"><option *ngFor="let s of sizes" [value]="s">{{s}}</option></select></label></div>
      <label class="co-f">Ville ou pays<input [(ngModel)]="f.city" maxlength="80" placeholder="Ex. Kinshasa" /></label>
      <h3 class="co-h3"><span>2</span>Contact principal</h3>
      <div class="co-2"><label class="co-f"><span>Nom <b>*</b></span><input [ngModel]="f.contactName" (ngModelChange)="f.contactName=$event;touch()" maxlength="80" placeholder="Prénom Nom" /></label>
      <label class="co-f"><span>E-mail <b>*</b></span><input type="email" [ngModel]="f.contactEmail" (ngModelChange)="f.contactEmail=$event;touch()" maxlength="120" placeholder="nom@entreprise.com" /></label></div>
      <p class="co-err" *ngIf="touched() && (!f.contactName.trim() || !validEmail(f.contactEmail))">Renseignez le nom et un e-mail valide du contact.</p>
      <p class="co-slug" *ngIf="f.name.trim()"><app-icon name="cloud" /> Espace : <code>maat.app/{{slug()}}</code></p>
      <h3 class="co-h3"><span>4</span>Licence</h3>
      <p class="adm-note">La licence cadre le nombre de comptes que l’entreprise peut ouvrir et sa durée.</p>
      <div class="co-2"><label class="co-f">Formule<select [ngModel]="f.plan" (ngModelChange)="setPlan($event)"><option *ngFor="let p of plans" [value]="p.plan">{{p.plan}} · {{p.help}}</option></select></label>
      <label class="co-f">Places<input type="number" min="1" max="100000" [(ngModel)]="f.seats" /></label></div>
      <label class="co-f">Valable jusqu’au<input type="date" [(ngModel)]="f.end" /></label>
    </div>
    <div class="co-col">
      <h3 class="co-h3"><span>3</span>Services de l’entreprise</h3>
      <p class="adm-note">Choisissez les services qui utiliseront Ma’at. Vous pourrez en ajouter plus tard.</p>
      <div class="co-chips" role="group" aria-label="Services proposés"><button type="button" *ngFor="let p of presets" [class.on]="has(p)" [attr.aria-pressed]="has(p)" (click)="togglePreset(p)">{{p}}</button></div>
      <div class="co-custom"><input [(ngModel)]="custom" (keydown.enter)="$event.preventDefault();addCustom()" maxlength="60" placeholder="Autre service (ex. Recherche et développement)" aria-label="Service personnalisé" /><button type="button" class="secondary" (click)="addCustom()" [disabled]="!custom.trim()">Ajouter</button></div>
      <p class="co-err" *ngIf="touched() && !f.departments.length">Ajoutez au moins un service.</p>
      <p class="adm-note" *ngIf="f.departments.length">Les modèles de tâches seront configurables lorsque les espaces entreprise seront synchronisés côté serveur.</p>
      <ul class="co-dl" *ngIf="f.departments.length"><li *ngFor="let d of tops(); trackBy: trackDept">
        <div class="co-dh"><strong>{{d.name}}</strong><small class="co-tpl" *ngIf="f.starterTasks">{{tplCount(d.name)}} tâches types</small><button type="button" class="co-x" (click)="removeDept(d.id)" [attr.aria-label]="'Retirer '+d.name"><app-icon name="close" /></button></div>
        <label class="co-f sm co-code">Code du groupe de rôles<span class="co-at"><b>@</b><input [ngModel]="d.code ?? defaultCode(d)" (ngModelChange)="setCode(d,$event)" maxlength="60" spellcheck="false" autocomplete="off" [attr.aria-label]="'Code de '+d.name" /></span><small *ngIf="codeTaken(d)" class="co-err">Ce code est déjà utilisé dans cette entreprise.</small><small *ngIf="!codeTaken(d)">Les autres services s’en servent pour vous confier une tâche.</small></label>
        <div class="co-2"><label class="co-f sm">Responsable<input [(ngModel)]="d.head" maxlength="80" placeholder="Nom (facultatif)" /></label><label class="co-f sm">E-mail<input type="email" [(ngModel)]="d.headEmail" maxlength="120" placeholder="(facultatif)" /></label></div>
        <div class="co-subs"><span class="co-subl">Sous-services</span>
          <div class="co-sub" *ngFor="let s of subsOf(d.id); trackBy: trackDept"><input [(ngModel)]="s.name" maxlength="60" aria-label="Nom du sous-service" /><input [(ngModel)]="s.head" maxlength="80" placeholder="Responsable (facultatif)" aria-label="Responsable du sous-service" /><button type="button" class="co-x" (click)="removeDept(s.id)" [attr.aria-label]="'Retirer '+s.name"><app-icon name="close" /></button></div>
          <div class="co-subadd"><input [(ngModel)]="subDraft[d.id]" (keydown.enter)="$event.preventDefault();addSub(d)" maxlength="60" placeholder="Ajouter un sous-service (ex. Support)" [attr.aria-label]="'Nouveau sous-service de '+d.name" /><button type="button" class="secondary" (click)="addSub(d)" [disabled]="!(subDraft[d.id]||'').trim()">Ajouter</button></div></div>
      </li></ul>
    </div>
  </div>
  <footer class="co-foot"><span class="adm-note">{{tops().length}} service{{tops().length>1?'s':''}}{{f.departments.length>tops().length ? ' · '+(f.departments.length-tops().length)+' sous-service'+(f.departments.length-tops().length>1?'s':'') : ''}}</span><button type="button" class="secondary" (click)="back()">Annuler</button><button type="button" class="primary" (click)="save()">{{editingId() ? 'Enregistrer' : 'Créer l’espace'}}</button></footer>
</section>

<!-- DETAIL -->
<section *ngIf="view()==='detail' && current() as c" class="adm-card co">
  <header class="co-head"><div><button type="button" class="adm-link" (click)="back()">← Entreprises</button>
    <div class="co-title"><span class="co-logo lg" aria-hidden="true">{{initials(c.name)}}</span><div><h2>{{c.name}}</h2><p class="adm-note">{{c.sector}} · {{c.size}}{{c.city ? ' · ' + c.city : ''}}</p></div></div></div>
    <div class="co-actions"><span class="co-badge" [attr.data-s]="c.status">{{statusLabel(c.status)}}</span><a class="secondary co-view" [routerLink]="['/entreprise', c.id]"><app-icon name="eye" /> Voir comme l’entreprise</a><button type="button" class="secondary" (click)="edit(c)">Modifier</button>
      <button *ngIf="c.status!=='active'" type="button" class="primary" (click)="setStatus(c,'active')">Activer l’espace</button>
      <button *ngIf="c.status==='active'" type="button" class="secondary" (click)="setStatus(c,'suspended')">Suspendre</button></div></header>
  <dl class="co-facts"><div><dt>Contact principal</dt><dd>{{c.contactName}}<small>{{c.contactEmail}}</small></dd></div><div><dt>Adresse de l’espace</dt><dd><code>maat.app/{{c.slug}}</code></dd></div><div><dt>Licence</dt><dd>{{licOf(c).plan}} · {{seatsOf(c)}} / {{licOf(c).seats}} places<small>{{licStatus(c)}} · jusqu’au {{licOf(c).end | date:'dd/MM/yyyy'}}</small></dd></div><div><dt>Créée le</dt><dd>{{c.createdAt | date:'dd/MM/yyyy'}}</dd></div></dl>
  <h3 class="co-h3 plain">Services ({{tops(c.departments).length}}{{c.departments.length>tops(c.departments).length ? ' · '+(c.departments.length-tops(c.departments).length)+' sous-services' : ''}})</h3>
  <table class="co-table"><caption class="sr-only">Services de l’entreprise</caption><thead><tr><th>Service</th><th>Responsable</th><th>E-mail</th></tr></thead>
    <tbody><tr *ngFor="let d of ordered(c.departments)" [class.co-subrow]="d.parentId"><td><strong>{{d.parentId ? '↳ ' : ''}}{{d.name}}</strong></td><td>{{d.head || '—'}}</td><td>{{d.headEmail || '—'}}</td></tr></tbody></table>
  <app-company-members-panel *ngIf="c.status==='active'" [companyId]="c.id" [departments]="c.departments" />
  <h3 class="co-h3 plain">Lancement de l’espace</h3>
  <ol class="co-steps"><li *ngFor="let st of launch(c)" [class.ok]="st.ok"><i aria-hidden="true">{{st.ok ? '✓' : ''}}</i><span>{{st.label}}<small *ngIf="st.hint">{{st.hint}}</small></span></li></ol>
  <footer class="co-foot"><span class="grow"></span>
    <span class="adm-note">La suspension conserve les données de l’entreprise.</span></footer>
</section>
<p *ngIf="service.loading()" class="adm-note" role="status">Chargement des entreprises…</p>
<p *ngIf="service.error()" class="co-err" role="alert">{{service.error()}}</p>
<p *ngIf="notice()" class="co-toast" role="status">{{notice()}}</p>`
})
export class AdminCompaniesComponent {
  readonly service = inject(CompanyService); private readonly cw = inject(CompanyWorkspaceService);
  launch(c: Company) { const st = this.cw.stats(c); return [
    { ok: true, label: 'Espace créé', hint: '' }, { ok: !!c.contactEmail, label: 'Contact principal renseigné', hint: c.contactName },
    { ok: c.departments.length > 0, label: 'Services configurés', hint: c.departments.length + ' services' },
    { ok: st.invited + st.active > 1, label: 'Membres invités', hint: st.members + ' personnes · ' + st.invited + ' invitations en attente' },
    { ok: st.active > 1, label: 'Premiers utilisateurs actifs', hint: st.active + ' actifs · ' + st.open + ' tâches ouvertes, ' + st.late + ' en retard' },
    { ok: c.status === 'active', label: 'Espace activé', hint: '' }]; }
  readonly view = signal<View>('list'); readonly selectedId = signal<string | null>(null); readonly editingId = signal<string | null>(null);
  readonly touched = signal(false); readonly confirmDelete = signal(false); readonly notice = signal('');
  readonly current = computed(() => { const id = this.selectedId(); return id ? this.service.companies().find(c => c.id === id) ?? null : null; });
  readonly plans = LICENCE_PLANS; licOf = licenceOf; licStatus = licenceStatus;
  defaultCode(d: Department) { return deptCode(this.f.name, d); }
  setCode(d: Department, v: string) { d.code = slugify(v); }
  codeTaken(d: Department) { const c = (d.code ?? this.defaultCode(d)); return this.f.departments.some(x => x.id !== d.id && !x.parentId && (x.code ?? this.defaultCode(x)) === c); }
  readonly pending = computed(() => this.cw.pendingRequests(this.service.companies()));
  async accept(p: { company: Company; request: MaatRequest }) {
    const c = p.company;
    if (p.request.kind === 'service') {
      const name = p.request.text.trim().slice(0, 80);
      if (name && !c.departments.some(d => !d.parentId && d.name.toLowerCase() === name.toLowerCase())) {
        try { await this.service.update(c.id, { ...c, departments: [...c.departments, { id: this.service.newId(), name, head: '', headEmail: '' }] }); this.cw.resync(this.service.get(c.id)!); }
        catch (e) { this.flashError(e); return; }
      }
      this.cw.answerRequest(c, p.request.id, true); this.flash('Service « ' + name + ' » créé pour ' + c.name + '.');
    } else { this.cw.answerRequest(c, p.request.id, true); this.selectedId.set(c.id); this.edit(c); }
  }
  decline(p: { company: Company; request: MaatRequest }) { this.cw.answerRequest(p.company, p.request.id, false); this.flash('Demande refusée.'); }
  seatsOf(c: Company) { return this.cw.seatsUsed(c); }
  setPlan(plan: LicencePlan) { const l = newLicence(plan); this.f.plan = plan; this.f.seats = l.seats; this.f.end = l.end; }
  readonly presets = DEPARTMENT_PRESETS; readonly sectors = SECTORS; readonly sizes = SIZES;
  custom = '';
  f = this.blank();
  private blank() { return { name: '', sector: SECTORS[0], size: SIZES[1], city: '', contactName: '', contactEmail: '', starterTasks: false, departments: [] as Department[], plan: 'Essai' as LicencePlan, seats: 15, end: newLicence().end }; }
  tplCount(n: string) { return templateTitles(n).length; }
  initials(n: string) { return n.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join(''); }
  statusLabel(s: Company['status']) { return s === 'active' ? 'Active' : s === 'suspended' ? 'Suspendue' : 'En préparation'; }
  slug() { return slugify(this.f.name); }
  validEmail(v: string) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()); }
  touch() { /* keeps validation messages live once the user has tried to save */ }
  trackDept = (_: number, d: Department) => d.id;
  subDraft: Record<string, string> = {};
  tops(list: Department[] = this.f.departments) { return topLevel(list); }
  subsOf(id: string) { return childrenOf(this.f.departments, id); }
  ordered(list: Department[]) { return orderedDepts(list); }
  addSub(parent: Department) { const n = (this.subDraft[parent.id] ?? '').trim(); if (!n || this.subsOf(parent.id).some(x => x.name.toLowerCase() === n.toLowerCase())) { this.subDraft[parent.id] = ''; return; } this.f.departments = [...this.f.departments, { id: this.service.newId(), name: n, head: '', headEmail: '', parentId: parent.id }]; this.subDraft[parent.id] = ''; }
  has(name: string) { return this.f.departments.some(d => d.name === name && !d.parentId); }
  togglePreset(name: string) { this.has(name) ? this.f.departments = this.f.departments.filter(d => !(d.name === name && !d.parentId) && d.parentId !== this.f.departments.find(x => x.name === name && !x.parentId)?.id) : this.f.departments = [...this.f.departments, { id: this.service.newId(), name, head: '', headEmail: '' }]; }
  addCustom() { const n = this.custom.trim(); if (!n || this.has(n)) { this.custom = ''; return; } this.f.departments = [...this.f.departments, { id: this.service.newId(), name: n, head: '', headEmail: '' }]; this.custom = ''; }
  removeDept(id: string) { this.f.departments = this.f.departments.filter(d => d.id !== id && d.parentId !== id); }
  startNew() { this.f = this.blank(); this.f.departments = [{ id: this.service.newId(), name: 'Direction générale', head: '', headEmail: '' }]; this.editingId.set(null); this.touched.set(false); this.view.set('form'); }
  edit(c: Company) { this.f = { name: c.name, sector: c.sector, size: c.size, city: c.city, contactName: c.contactName, contactEmail: c.contactEmail, starterTasks: c.starterTasks !== false, departments: c.departments.map(d => ({ ...d })), plan: licenceOf(c).plan, seats: licenceOf(c).seats, end: licenceOf(c).end }; this.editingId.set(c.id); this.touched.set(false); this.view.set('form'); }
  open(id: string) { this.selectedId.set(id); this.confirmDelete.set(false); this.view.set('detail'); }
  back() { this.view.set(this.editingId() && this.selectedId() && this.view() === 'form' ? 'detail' : 'list'); this.editingId.set(null); }
  async save() {
    this.touched.set(true);
    if (this.f.departments.some(d => !d.parentId && this.codeTaken(d))) return;
    if (!this.f.name.trim() || !this.f.contactName.trim() || !this.validEmail(this.f.contactEmail) || !this.f.departments.length) return;
    const { plan, seats, end, ...rest } = this.f;
    const prior = this.editingId() ? this.service.get(this.editingId()!) : undefined;
    const input = { ...rest, licence: { plan, seats: Math.max(1, Math.round(Number(seats)) || 1), start: prior ? licenceOf(prior).start : newLicence().start, end: end || newLicence(plan).end }, name: this.f.name.trim(), contactName: this.f.contactName.trim(), contactEmail: this.f.contactEmail.trim().toLowerCase(), city: this.f.city.trim() };
    const id = this.editingId();
    try {
      if (id) { await this.service.update(id, input); this.flash('Entreprise enregistrée.'); this.view.set('detail'); this.editingId.set(null); }
      else { const c = await this.service.create(input); this.selectedId.set(c.id); this.flash('Espace créé. Activez-le quand l’entreprise est prête.'); this.view.set('detail'); }
    } catch (e) { this.flashError(e); }
  }
  async setStatus(c: Company, s: Company['status']) {
    try { await this.service.setStatus(c.id, s); this.flash(s === 'active' ? 'Espace activé.' : 'Espace suspendu.'); }
    catch (e) { this.flashError(e); }
  }
  private flashError(e: unknown) { this.flash(e instanceof Error ? e.message : 'Enregistrement impossible.'); }
  private flash(m: string) { this.notice.set(m); setTimeout(() => this.notice.set(''), 3500); }
}
