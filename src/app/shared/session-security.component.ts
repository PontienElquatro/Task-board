import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../services/auth.service';

@Component({standalone:true,selector:'app-session-security',imports:[CommonModule],template:`
<section class="sx-card" [attr.aria-busy]="busy()">
 <header class="sx-head"><h2>Sessions</h2><p>Gérez les connexions à votre compte sans toucher à vos projets ni à vos tâches.</p></header>
 <div *ngIf="auth.user(); else disconnected" class="sx-row"><div class="sx-row-t"><b>Cet onglet <em class="sx-badge">Actif</em></b><span>{{auth.user()?.email}}</span></div></div>
 <ng-template #disconnected><p class="sx-body sx-note">Connectez-vous pour gérer les sessions de votre compte.</p></ng-template>
 <div class="sx-row"><div class="sx-row-t"><b>Autres sessions</b><span>Déconnecte les autres appareils et navigateurs de ce compte. Les accès déjà délivrés peuvent rester valables jusqu’à leur expiration.</span></div>
  <div class="sx-actions"><button type="button" class="secondary" [disabled]="!auth.user() || busy()" (click)="confirm.set(true); success.set('')">Déconnecter</button></div></div>
 <div *ngIf="confirm()" class="sx-confirm" role="group" aria-label="Confirmation de déconnexion des autres sessions">
  <div><b>Conserver uniquement cette session ?</b><span>Les autres connexions devront se reconnecter. Les modifications non synchronisées dans ces sessions risquent d’être perdues.</span></div>
  <div class="sx-actions"><button type="button" class="quiet" [disabled]="busy()" (click)="confirm.set(false)">Annuler</button><button type="button" class="primary" [disabled]="busy()" (click)="revokeOthers()">{{busy() ? 'Déconnexion…' : 'Confirmer'}}</button></div>
 </div>
 <p *ngIf="error()" role="alert" class="sx-body sx-err">{{error()}}</p>
 <p *ngIf="success()" role="status" class="sx-body sx-ok">{{success()}}</p>
</section>`})
export class SessionSecurityComponent {
 readonly auth=inject(AuthService);
 readonly busy=signal(false);readonly confirm=signal(false);readonly error=signal('');readonly success=signal('');
 private epoch=0;private accountId:string|undefined;
 constructor(){inject(DestroyRef).onDestroy(()=>{this.epoch++;});effect(()=>{const id=this.auth.user()?.id;if(id===this.accountId)return;this.accountId=id;untracked(()=>{this.epoch++;this.busy.set(false);this.confirm.set(false);this.error.set('');this.success.set('');});});}
 async revokeOthers(){
  const id=this.auth.user()?.id;
  if(!id||!this.confirm()||this.busy())return;
  const epoch=this.epoch;this.busy.set(true);this.error.set('');this.success.set('');
  try{
   const {data,error}=await this.auth.client.auth.getUser();
   if(error||data.user?.id!==id)throw new Error('invalid session');
   if(epoch!==this.epoch||this.auth.user()?.id!==id)return;
   const result=await this.auth.client.auth.signOut({scope:'others'});
   if(result.error)throw result.error;
   if(epoch!==this.epoch||this.auth.user()?.id!==id)return;
   this.confirm.set(false);
   this.success.set('Renouvellement des autres sessions révoqué. Cette session est conservée ; les autres accès cesseront au plus tard à l’expiration de leurs jetons.');
  }catch{if(epoch===this.epoch&&this.auth.user()?.id===id)this.error.set('Déconnexion des autres sessions non confirmée. Vérifiez votre connexion et réessayez.');}
  finally{if(epoch===this.epoch)this.busy.set(false);}
 }
}
