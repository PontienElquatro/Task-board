import { ChangeDetectionStrategy, Component, Input, OnChanges, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Department, orderedDepts, pathName } from '../admin/company.service';
import { CompanyAccessMember, CompanyAccessService } from './company-access.service';
import { ROLE_LABEL, Role } from './company-workspace.service';

@Component({
  selector: 'app-company-members-panel', standalone: true, imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="cw-invite" aria-label="Accès réels à l’entreprise">
      <h2 class="cw-h2">Accès à l’entreprise</h2>
      <p>Les invitations donnent accès aux services sélectionnés après confirmation de l’adresse email.</p>
      <div class="cw-irow">
        <input type="email" [(ngModel)]="email" placeholder="prenom@entreprise.com" aria-label="Adresse email à inviter" />
        <select [(ngModel)]="role" aria-label="Rôle"><option *ngFor="let r of roles" [value]="r">{{labels[r]}}</option></select>
      </div>
      <fieldset><legend>Services autorisés</legend>
        <label *ngFor="let d of ordered()"><input type="checkbox" [checked]="selected.includes(d.id)" (change)="toggle(d.id)" /> {{name(d)}}</label>
      </fieldset>
      <button type="button" class="primary" [disabled]="busy() || !emailOk() || (!selected.length && role!=='admin')" (click)="invite()">Créer et envoyer l’invitation</button>
      <p role="status" *ngIf="message()">{{message()}}</p><p role="alert" *ngIf="error()">{{error()}}</p>
      <label *ngIf="link()">Lien sécurisé à transmettre <input readonly [value]="link()" (focus)="$any($event.target).select()" /></label>
      <button *ngIf="link()" type="button" class="secondary" (click)="copy()">Copier le lien</button>
    </section>
    <h2 class="cw-h2">Membres et invitations</h2>
    <p *ngIf="!members().length && !busy()">Aucun accès réel pour le moment.</p>
    <ul class="cw-list rows"><li *ngFor="let m of members()">
      <span><strong>{{m.email}}</strong> · {{m.status==='active' ? 'Actif' : 'En attente'}}</span>
      <select [ngModel]="m.role" (ngModelChange)="changeRole(m,$event)" [disabled]="busy()" [attr.aria-label]="'Rôle de '+m.email">
        <option *ngFor="let r of roles" [value]="r">{{labels[r]}}</option></select>
      <details><summary>Services</summary><label *ngFor="let d of ordered()">
        <input type="checkbox" [checked]="m.deptIds.includes(d.id)" [disabled]="busy()" (change)="changeDept(m,d.id)" /> {{name(d)}}</label></details>
      <button type="button" class="secondary" [disabled]="busy()" (click)="remove(m)">Retirer l’accès</button>
    </li></ul>
  `
})
export class CompanyMembersPanelComponent implements OnChanges {
  @Input({required:true}) companyId = '';
  @Input() departments: Department[] = [];
  private readonly api = inject(CompanyAccessService);
  readonly members = signal<CompanyAccessMember[]>([]);
  readonly busy = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  readonly link = signal('');
  readonly roles: Role[] = ['admin','lead','member','reader'];
  readonly labels = ROLE_LABEL;
  email = ''; role: Role = 'member'; selected: string[] = [];
  ordered() { return orderedDepts(this.departments); }
  name(d: Department) { return pathName(this.departments,d); }
  emailOk() { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email.trim()); }
  toggle(id: string) { this.selected = this.selected.includes(id) ? this.selected.filter(x=>x!==id) : [...this.selected,id]; }
  ngOnChanges() { if (this.companyId) void this.run(()=>this.reload()); }
  private async reload() { this.members.set(await this.api.list(this.companyId)); }
  private async run(fn: ()=>Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    try { await fn(); } catch(e) { this.error.set(e instanceof Error ? e.message : 'Opération impossible.'); }
    finally { this.busy.set(false); }
  }
  invite() { void this.run(async()=>{
    this.link.set('');
    const invite = await this.api.invite(this.companyId,this.email.trim(),this.role,this.selected);
    this.link.set(location.origin+'/invitation/'+invite.token);
    this.email=''; this.selected=[];
    let sent=false;
    try { sent=await this.api.deliver(this.companyId,invite.id,invite.token); } catch { /* link remains available */ }
    this.message.set(sent ? 'Invitation envoyée.' : 'Invitation créée. Envoi email non confirmé, transmettez le lien sécurisé à la personne invitée.');
    await this.reload();
  }); }
  changeRole(m: CompanyAccessMember, role: Role) { void this.run(async()=>{ await this.api.update(this.companyId,{...m,role}); await this.reload(); }); }
  changeDept(m: CompanyAccessMember,id:string) { const deptIds=m.deptIds.includes(id)?m.deptIds.filter(x=>x!==id):[...m.deptIds,id]; void this.run(async()=>{await this.api.update(this.companyId,{...m,deptIds}); await this.reload();}); }
  remove(m: CompanyAccessMember) { if (confirm('Retirer l’accès de '+m.email+' ?')) void this.run(async()=>{ await this.api.remove(this.companyId,m.id); await this.reload(); this.message.set('Accès retiré.'); }); }
  async copy() { try { await navigator.clipboard.writeText(this.link()); this.message.set('Lien copié.'); } catch { this.error.set('Sélectionnez et copiez le lien affiché.'); } }
}
