import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../services/auth.service';

interface DeletionState {enabled:boolean;status:'pending'|'cancelled'|'processing'|null;deleteAfter:string|null;requestedAt:string|null;}
@Component({standalone:true,selector:'app-account-deletion',imports:[CommonModule,FormsModule],template:`
<section class="sx-card sx-danger" [attr.aria-busy]="busy()">
 <header class="sx-head"><h2>Supprimer le compte</h2><p>Vous disposez de 30 jours pour annuler une demande. Votre compte reste accessible pendant ce délai.</p></header>
 <p *ngIf="!auth.user()" class="sx-body sx-note">Connectez-vous pour gérer votre compte.</p>
 <p *ngIf="loading()" role="status" class="sx-body sx-note">Vérification de l’état du compte…</p>
 <p *ngIf="error()" role="alert" class="sx-body sx-err">{{error()}}</p>
 <div *ngIf="auth.user() && !state() && !loading()" class="sx-body"><button type="button" class="secondary" (click)="load()">Réessayer</button></div>
 <ng-container *ngIf="state() as current">
  <div *ngIf="current.status==='pending'" class="sx-row sx-pending"><div class="sx-row-t"><b>Suppression demandée</b><span>Vous pouvez annuler avant le {{current.deleteAfter | date:'dd/MM/yyyy à HH:mm'}} (heure locale). Le traitement définitif intervient après cette échéance.</span></div>
   <div class="sx-actions"><button class="secondary" type="button" [disabled]="busy()" (click)="perform('cancel')">{{busy() ? 'Traitement…' : 'Annuler la suppression'}}</button></div></div>
  <p *ngIf="current.status==='processing'" role="status" class="sx-body sx-note">La suppression est en traitement ; elle ne peut plus être annulée ici.</p>
  <ng-container *ngIf="current.status!=='pending' && current.status!=='processing'">
   <p *ngIf="!current.enabled" class="sx-body sx-note">La suppression différée n’est pas encore disponible. Aucune suppression n’est programmée.</p>
   <div class="sx-row"><div class="sx-row-t"><b>Demander la suppression</b><span>Votre compte, votre espace personnel et votre photo seront supprimés définitivement après le délai.</span></div>
    <div class="sx-actions"><button type="button" class="sx-btn-danger-o" [disabled]="!current.enabled || busy()" (click)="confirm.set(true)">Supprimer le compte</button></div></div>
  </ng-container>
 </ng-container>
 <div *ngIf="confirm()" class="sx-confirm sx-confirm-col" role="group" aria-label="Confirmation de demande de suppression">
  <p>Vos équipes doivent être transférées avant la demande, et les comptes administrateurs sont protégés. Exportez vos données dans Sauvegardes avant de continuer.</p>
  <label class="sx-check"><input type="checkbox" [(ngModel)]="acknowledged" [disabled]="busy()" /><span>Je comprends les conséquences et j’ai conservé les données dont j’ai besoin.</span></label>
  <div class="sx-field"><label for="del-confirm">Saisissez SUPPRIMER pour confirmer</label><input id="del-confirm" [(ngModel)]="confirmationText" [disabled]="busy()" autocomplete="off" /></div>
  <div class="sx-actions"><button type="button" class="quiet" [disabled]="busy()" (click)="closeConfirmation()">Annuler</button><button type="button" class="sx-btn-danger" [disabled]="busy() || !acknowledged || confirmationText!=='SUPPRIMER'" (click)="perform('request')">{{busy() ? 'Traitement…' : 'Confirmer la demande'}}</button></div>
 </div>
 <p *ngIf="success()" role="status" class="sx-body sx-ok">{{success()}}</p>
</section>`})
export class AccountDeletionComponent {
 readonly auth=inject(AuthService);readonly state=signal<DeletionState|null>(null);
 readonly loading=signal(false);readonly busy=signal(false);readonly confirm=signal(false);readonly error=signal('');readonly success=signal('');
 acknowledged=false;confirmationText='';private epoch=0;private accountId:string|undefined;
 constructor(){inject(DestroyRef).onDestroy(()=>{this.epoch++;});effect(()=>{const id=this.auth.user()?.id;if(id===this.accountId)return;this.accountId=id;untracked(()=>{this.epoch++;this.state.set(null);this.loading.set(false);this.busy.set(false);this.error.set('');this.success.set('');this.closeConfirmation();if(id)void this.load();});});}
 closeConfirmation(){this.confirm.set(false);this.acknowledged=false;this.confirmationText='';}
 async load(){
  const id=this.auth.user()?.id;if(!id||this.loading()||this.busy())return;
  const epoch=this.epoch;this.loading.set(true);this.error.set('');
  try{const {data,error}=await this.auth.client.rpc('taskboard_manage_account_deletion',{operation:'status'});if(error||!data)throw error;
   if(epoch===this.epoch&&this.auth.user()?.id===id)this.state.set(data as DeletionState);
  }catch{if(epoch===this.epoch)this.error.set('État du compte indisponible. Réessayez.');}
  finally{if(epoch===this.epoch)this.loading.set(false);}
 }
 async perform(operation:'request'|'cancel'){
  const id=this.auth.user()?.id;if(!id||this.busy()||!this.state())return;
  if(operation==='request'&&(!this.state()!.enabled||!this.confirm()||!this.acknowledged||this.confirmationText!=='SUPPRIMER'))return;
  if(operation==='cancel'&&this.state()!.status!=='pending')return;
  const epoch=this.epoch;this.busy.set(true);this.error.set('');this.success.set('');
  try{
   const identity=await this.auth.client.auth.getUser();
   if(epoch!==this.epoch||this.auth.user()?.id!==id)return;
   if(identity.error||identity.data.user?.id!==id)throw new Error('Identité non confirmée');
   const {data,error}=await this.auth.client.rpc('taskboard_manage_account_deletion',{operation});if(error||!data)throw error;
   if(epoch!==this.epoch||this.auth.user()?.id!==id)return;
   this.state.set(data as DeletionState);this.closeConfirmation();
   this.success.set(operation==='cancel'?'Suppression annulée. Votre compte est conservé.':'Demande enregistrée. Vous disposez de 30 jours pour annuler.');
  }catch{if(epoch===this.epoch)this.error.set('Action non confirmée. Vérifiez que vos équipes sont transférées et que le délai d’annulation n’est pas expiré, puis réessayez.');}
  finally{if(epoch===this.epoch)this.busy.set(false);}
 }
}
