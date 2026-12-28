import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { BrandComponent } from '../shared/brand/brand.component';
import { AuthService } from '../services/auth.service';
import { CompanyAccessService } from './company-access.service';

@Component({
  selector: 'app-invitation', standalone: true, imports: [CommonModule, RouterLink, BrandComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
  <main id="main-content" class="iv"><header class="iv-top"><app-brand /></header>
    <section class="iv-card"><p class="iv-kicker">Invitation entreprise</p><h1>Rejoindre un espace</h1>
      <p class="iv-lead">Connectez-vous avec l’adresse email à laquelle cette invitation a été envoyée. Votre adresse doit être confirmée.</p>
      <p *ngIf="!valid()" role="alert">Ce lien est invalide ou correspond à un ancien aperçu.</p>
      <ng-container *ngIf="valid()">
        <p *ngIf="auth.initializing()">Vérification de la session…</p>
        <ng-container *ngIf="!auth.initializing()">
          <a *ngIf="!auth.user()" class="primary iv-btn" routerLink="/login" [queryParams]="{invite:token()}">Se connecter ou créer un compte</a>
          <ng-container *ngIf="auth.user() as user">
            <p>Compte connecté · {{user.email}}</p>
            <button type="button" class="primary iv-btn" [disabled]="busy()" (click)="accept()">Accepter l’invitation</button>
            <button type="button" class="secondary" [disabled]="busy()" (click)="signOut()">Changer de compte</button>
          </ng-container>
        </ng-container>
      </ng-container>
      <p role="alert" *ngIf="error()">{{error()}}</p>
    </section>
  </main>`
})
export class InvitationComponent {
  readonly auth = inject(AuthService);
  private readonly api = inject(CompanyAccessService);
  private readonly router = inject(Router);
  readonly token = toSignal(inject(ActivatedRoute).paramMap.pipe(map(p=>p.get('token') ?? '')), {initialValue:''});
  readonly valid = computed(()=>/^[0-9a-f]{64}$/.test(this.token()));
  readonly busy = signal(false);
  readonly error = signal('');
  async accept() {
    if (!this.valid() || this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { const result=await this.api.accept(this.token()); await this.router.navigate(['/espace-entreprise',result.companyId],{replaceUrl:true}); }
    catch { this.error.set('Invitation invalide, expirée ou destinée à une autre adresse email.'); }
    finally { this.busy.set(false); }
  }
  async signOut() {
    try { await this.auth.signOut(); } catch { this.error.set('Déconnexion impossible.'); }
  }
}
