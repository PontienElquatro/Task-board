import { Component, DestroyRef, Injector, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { IconComponent } from '../shared/icon.component';
import { AvatarComponent } from '../shared/avatar.component';
import { A11yModule } from '@angular/cdk/a11y';
import { UiFieldDirective } from '../shared/ui-field.directive';
import { ModalScrollLockDirective } from '../shared/modal-scroll-lock.directive';
import { AdminAccess, AdminAccessComponent } from './admin-access.component';
import { AdminPlatformSettingsComponent } from './admin-platform-settings.component';
import { AdminCompaniesComponent } from './admin-companies.component';

interface AdminUser { id:string; email:string; createdAt:string; lastSignIn:string|null; confirmed:boolean; admin:boolean; updatedAt:string|null; suspended?:boolean; }
interface AuditEvent { id:number; action:string; created_at:string; actor_id:string; target_id?:string|null;reason?:string|null;auth_sync?:string|null; }
interface AdminTeam {id:string;name:string;owner_id:string;created_at:string;owner_email?:string;}
interface TeamDetail {team:AdminTeam;members:number;projects:number;accepted:number;pending:number;expired:number;}
interface PremiumRequest {id:string;userId:string;email:string;requestedTariff:string;paymentReference:string|null;note:string|null;status:string;createdAt:string;}
interface AdminSnapshot { access?:AdminAccess; users:AdminUser[]; total:number; page:number; workspaces:number; events:AuditEvent[]; auditPage?:number;auditTotal?:number;generatedAt?:string; metrics?:{teams:number;sharedProjects:number;pendingInvitations:number;expiredInvitations:number;acceptedInvitations:number}; }

@Component({selector:'app-admin',standalone:true,imports:[AdminCompaniesComponent,AdminPlatformSettingsComponent,AdminAccessComponent,UiFieldDirective,ModalScrollLockDirective,CommonModule,FormsModule,RouterLink,IconComponent,AvatarComponent,A11yModule],templateUrl:'./admin.component.html',styleUrl:'./admin.component.css'})
export class AdminComponent {
  readonly auth=inject(AuthService);
  readonly snapshot=signal<AdminSnapshot|null>(null);
  readonly loading=signal(false);
  readonly error=signal('');
  readonly auditExport=signal('');
  readonly auditExportUrl=signal('');
  search='';
  readonly teamDirectory=signal<{teams:AdminTeam[];total:number;page:number}|null>(null);
  readonly teamDetail=signal<TeamDetail|null>(null);
  readonly teamLoading=signal(false);readonly teamError=signal('');teamSearch='';
  readonly premiumRequests=signal<PremiumRequest[]>([]);readonly premiumLoading=signal(false);readonly premiumError=signal('');readonly premiumBusy=signal(false);premiumValidity:Record<string,number>={};premiumReason:Record<string,string>={};
  private teamRequest=0;
  private teamOpener:HTMLElement|null=null;
  private readonly injector=inject(Injector);
  closeTeamDetail(){this.teamDetail.set(null);afterNextRender(()=>this.teamOpener?.focus(),{injector:this.injector});}
  statusFilter='';auditAction='';auditTarget='';
  userPage=1;
  pendingAccount:AdminUser|null=null;
  actionReason='';
  readonly actionBusy=signal(false);
  readonly actionError=signal('');
  section='overview';
  roleFilter='';confirmationFilter='';syncFilter='';auditSearch='';sort='recent';selectedUser:AdminUser|null=null;notice='';
  readonly sections=[{id:'overview',label:'Vue d’ensemble',icon:'chart'},{id:'users',label:'Utilisateurs',icon:'user'},{id:'companies',label:'Entreprises',icon:'building'},{id:'collaboration',label:'Collaboration',icon:'team'},{id:'premium',label:'Accès Premium',icon:'shield'},{id:'audit',label:'Journal',icon:'shield'},{id:'settings',label:'Paramètres',icon:'settings'},{id:'access',label:'Rôles et accès',icon:'shield'}];
  private generation=0;
  allowedSections(){const access=this.snapshot()?.access;if(!access)return this.sections.filter(s=>s.id!=='access'&&s.id!=='premium'&&s.id!=='companies');const scope:Record<string,string>={overview:'overview',users:'users_read',collaboration:'teams_read',premium:'users_manage',audit:'audit_read',settings:'settings_read'};return this.sections.filter(s=>s.id==='companies'?access.isPrincipal:s.id==='access'?true:access.isPrincipal||access.permissions.includes(scope[s.id]));}
  selectSection(id:string){if(!this.allowedSections().some(s=>s.id===id))return;this.section=id;this.selectedUser=null;if(id==='collaboration'&&!this.teamDirectory())void this.loadTeams(1);if(id==='premium')void this.loadPremiumRequests();}
  constructor() {
    inject(DestroyRef).onDestroy(()=>this.clearAuditExport());
    const accountId=computed(()=>this.auth.user()?.id??null);
    effect(() => {
      const user=accountId();
      const initializing=this.auth.initializing();
      untracked(() => {
        this.generation++; this.snapshot.set(null); this.error.set(''); this.resetFilters();this.auditSearch='';this.auditAction='';this.auditTarget='';this.selectedUser=null;this.notice='';this.clearAuditExport(); this.loading.set(false);this.pendingAccount=null;this.actionReason='';this.actionError.set('');
        this.teamRequest++;this.teamDirectory.set(null);this.teamDetail.set(null);this.teamLoading.set(false);this.teamError.set('');this.teamSearch='';this.premiumRequests.set([]);this.premiumLoading.set(false);this.premiumError.set('');this.premiumBusy.set(false);this.premiumValidity={};this.premiumReason={};
        if (!initializing && user) void this.load(1);
      });
    });
  }
  matchingUsers() {
    const query=this.search.trim().toLocaleLowerCase();
    return (this.snapshot()?.users??[]).filter(u=>(u.email.toLocaleLowerCase().includes(query)||u.id.includes(query))&&(!this.statusFilter||(this.statusFilter==='suspended'?!!u.suspended:!u.suspended))&&(!this.roleFilter||(this.roleFilter==='admin'?u.admin:!u.admin))&&(!this.confirmationFilter||(this.confirmationFilter==='confirmed'?u.confirmed:!u.confirmed))&&(!this.syncFilter||(this.syncFilter==='cloud'?!!u.updatedAt:!u.updatedAt))).sort((a,b)=>this.sort==='email'?a.email.localeCompare(b.email):this.sort==='activity'?(b.lastSignIn??'').localeCompare(a.lastSignIn??''):b.createdAt.localeCompare(a.createdAt));
  }
  visibleTeams(){return this.teamDirectory()?.teams??[];}
  teamSearchChanged(){this.teamDirectory.set(null);void this.loadTeams(1);}
  async loadTeams(page=1,teamId?:string,event?:Event){
    if(teamId&&event?.currentTarget instanceof HTMLElement)this.teamOpener=event.currentTarget;
    const actor=this.auth.user()?.id;if(!actor)return;
    const request=++this.teamRequest;this.teamLoading.set(true);this.teamError.set('');this.teamDetail.set(null);
    try{
      const {data,error}=await this.auth.client.functions.invoke('taskboard-admin',{body:teamId?{action:'team_detail',teamId}:{action:'collaboration',page,teamSearch:this.teamSearch.trim()}});
      if(request!==this.teamRequest||actor!==this.auth.user()?.id)return;
      if(error||!data||data.error)throw new Error('Supervision indisponible. Réessayez.');
      if(teamId)this.teamDetail.set(data);else this.teamDirectory.set(data);
    }catch(error){if(request===this.teamRequest)this.teamError.set(error instanceof Error?error.message:'Supervision indisponible.');}
    finally{if(request===this.teamRequest)this.teamLoading.set(false);}
  }
  async loadPremiumRequests(){
    const actor=this.auth.user()?.id;if(!actor)return;this.premiumLoading.set(true);this.premiumError.set('');
    try{const result=await this.auth.client.functions.invoke('taskboard-admin',{body:{action:'premium_requests'}});if(actor!==this.auth.user()?.id)return;if(result.error||result.data?.error||!Array.isArray(result.data?.requests))throw new Error('Demandes Premium indisponibles.');const requests=result.data.requests as PremiumRequest[];this.premiumRequests.set(requests);this.premiumValidity={...this.premiumValidity,...Object.fromEntries(requests.map(request=>[request.id,this.premiumValidity[request.id]||30]))};}
    catch{if(actor===this.auth.user()?.id)this.premiumError.set('Impossible de charger les demandes Premium. Actualisez puis réessayez.');}
    finally{if(actor===this.auth.user()?.id)this.premiumLoading.set(false);}
  }
  async reviewPremiumRequest(request:PremiumRequest,operation:'premium_approve'|'premium_reject'){
    if(this.premiumBusy()||this.premiumReason[request.id]?.trim().length<10)return;
    const approval=operation==='premium_approve';
    const confirmation=approval
      ?`Confirmer l’accès ${this.premiumValidity[request.id]||30} jours pour ${request.email} ? Vérifie d’abord que le paiement Mobile Money a réellement été reçu hors Ma’at.`
      :`Refuser la demande Premium de ${request.email} ?`;
    if(!window.confirm(confirmation))return;
    this.premiumBusy.set(true);this.premiumError.set('');
    try{const result=await this.auth.client.functions.invoke('taskboard-admin',{body:{action:operation,requestId:request.id,reason:this.premiumReason[request.id].trim(),...(approval?{validityDays:this.premiumValidity[request.id]||30}:{})}});if(result.error||result.data?.error)throw new Error();delete this.premiumReason[request.id];await this.loadPremiumRequests();}
    catch{this.premiumError.set('La décision n’a pas été enregistrée. Vérifie les droits, la session récente et l’état de la demande.');}
    finally{this.premiumBusy.set(false);}
  }
  filteredUsers(){return this.matchingUsers().slice((this.userPage-1)*50,this.userPage*50);}
  pageCount(){return Math.max(1,Math.ceil(this.matchingUsers().length/50));}
  auditPageCount(){return Math.max(1,Math.ceil((this.snapshot()?.auditTotal??0)/30));}
  filtersChanged(){this.userPage=1;this.selectedUser=null;}
  confirmedCount(){return this.snapshot()?.users.filter(u=>u.confirmed).length??0;}
  suspendedCount(){return this.snapshot()?.users.filter(u=>u.suspended).length??0;}
  accountHistory(id:string){this.selectedUser=null;this.auditTarget=id;this.auditAction='';this.auditSearch='';this.section='audit';void this.load(1,1);}
  auditFiltersChanged(){this.auditSearch='';const current=this.snapshot();if(current)this.snapshot.set({...current,events:[],auditTotal:0,auditPage:1});void this.load(1,1);}
  clearAuditTarget(){this.auditTarget='';this.auditFiltersChanged();}
  activeCount(){const cutoff=Date.now()-30*86400000;return this.snapshot()?.users.filter(u=>u.lastSignIn&&new Date(u.lastSignIn).getTime()>=cutoff).length??0;}
  auditEvents(){const q=this.auditSearch.trim().toLowerCase();return this.snapshot()?.events.filter(e=>(!this.auditAction||e.action===this.auditAction)&&(!this.auditTarget||e.target_id===this.auditTarget)&&(e.actor_id+' '+this.actorLabel(e.actor_id)+' '+e.action+' '+(e.target_id?this.actorLabel(e.target_id):'')+' '+(e.reason??'')).toLowerCase().includes(q))??[];}
  actorLabel(id:string){return this.snapshot()?.users.find(u=>u.id===id)?.email??id;}
  resetFilters(){this.search='';this.statusFilter='';this.roleFilter='';this.confirmationFilter='';this.syncFilter='';this.filtersChanged();}
  async copyId(id:string){try{await navigator.clipboard.writeText(id);this.notice='Identifiant copié.';}catch{this.notice='Copie indisponible. Sélectionnez l’identifiant dans la fiche.';}}
  requestAccountAction(user:AdminUser){
    if(user.admin||user.id===this.auth.user()?.id)return;
    this.pendingAccount=user;this.actionReason='';this.actionError.set('');
  }
  async confirmAccountAction(){
    const target=this.pendingAccount;
    if(!target||this.actionBusy()||this.actionReason.trim().length<10||this.actionReason.trim().length>500)return;
    const actor=this.auth.user()?.id;if(!actor)return;
    const generation=this.generation;
    this.actionBusy.set(true);this.actionError.set('');
    try{
      const {data,error}=await this.auth.client.functions.invoke('taskboard-admin',{body:{
        action:target.suspended?'reactivate':'suspend',targetId:target.id,
        expectedSuspended:!!target.suspended,reason:this.actionReason.trim()
      }});
      if(this.auth.user()?.id!==actor||generation!==this.generation)return;
      if(error||!data||data.error)throw new Error('Action refusée ou service indisponible. Actualisez avant de réessayer.');
      this.notice=data.warning||(data.suspended?'Compte suspendu. Données conservées.':'Compte réactivé.');
      this.pendingAccount=null;this.actionReason='';await this.load(1,1);
    }catch(error){if(this.auth.user()?.id===actor&&generation===this.generation)this.actionError.set(error instanceof Error?error.message:'Action impossible.');}
    finally{this.actionBusy.set(false);}
  }
  exportAudit(){
    const rows=[['Date UTC','Action','Administrateur','Compte concerné','Motif','Synchronisation Auth'],...this.auditEvents().map(e=>[e.created_at,e.action,this.actorLabel(e.actor_id),e.target_id?this.actorLabel(e.target_id):'',e.reason??'',e.auth_sync??''])];
    const csv=rows.map(row=>row.map(value=>'"'+value.replace(/"/g,'""').replace(/^[\s\u0000-\u001f]*[=+@-]/,prefix=>"'"+prefix)+'"').join(';')).join('\r\n');
    this.clearAuditExport();this.auditExport.set('\uFEFF'+csv);
    const url=URL.createObjectURL(new Blob([this.auditExport()],{type:'text/csv;charset=utf-8'}));
    this.auditExportUrl.set(url);
    const link=document.createElement('a');link.href=url;link.download='maat-journal-admin.csv';link.hidden=true;
    document.body.appendChild(link);link.click();link.remove();
    this.notice='CSV préparé. Si le téléchargement ne démarre pas, utilisez le lien Télécharger ou Copier le CSV dans le journal.';
  }
  clearAuditExport(){const url=this.auditExportUrl();if(url)URL.revokeObjectURL(url);this.auditExportUrl.set('');this.auditExport.set('');}
  async copyAuditExport(){try{await navigator.clipboard.writeText(this.auditExport());this.notice='CSV copié. Vous pouvez le coller dans un fichier .csv ou un tableur.';}catch{this.notice='Copie automatique indisponible. Sélectionnez le texte CSV affiché pour le copier.';}}
  async load(page=1,auditPage=this.snapshot()?.auditPage??1) {
    if (!this.auth.user()) return;
    this.clearAuditExport();
    const generation=++this.generation;
    this.loading.set(true); this.error.set('');
    try {
      const {data,error}=await this.auth.client.functions.invoke('taskboard-admin',{body:{page,auditPage,...(this.auditTarget?{auditTarget:this.auditTarget}:{}),...(this.auditAction?{auditAction:this.auditAction}:{})}});
      if (generation!==this.generation) return;
      if (error || !data || data.error) throw new Error('Accès réservé aux administrateurs confirmés. Si vous êtes autorisé, vérifiez votre connexion puis réessayez.');
      this.snapshot.set(data);
      if(!this.allowedSections().some(s=>s.id===this.section))this.section=this.allowedSections()[0]?.id??'';
      this.userPage=Math.min(this.userPage,this.pageCount());
      this.auth.adminAccess.set(true);
    } catch (error) {
      if (generation===this.generation) { this.snapshot.set(null); this.error.set(error instanceof Error ? error.message : 'Service indisponible.'); }
    } finally { if (generation===this.generation) this.loading.set(false); }
  }
}
