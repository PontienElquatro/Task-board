import { Component, computed, inject, signal } from '@angular/core';
import { NgFor } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PlatformSettingsService } from '../services/platform-settings.service';

export const APPROVED_PUBLIC_CONTACT = 'pontienmisenga93@gmail.com';
export function contactMailto(value: string): string | null {
  const email = value.trim();
  return /^[a-zA-Z0-9._+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/.test(email)
    ? 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent('Contact Ma’at') : null;
}
@Component({standalone:true, imports:[RouterLink, FormsModule, NgFor], styleUrls:['./public-pages.component.css','./public-refinements.css'], template:`
  <main id="main-content" class="public-page public-contact"><section class="public-section">
    <p class="public-eyebrow">Pour les entreprises</p><h1>Parlons de votre entreprise.</h1>
    <p class="public-intro">Ma’at s’adapte aux entreprises : un espace propre à la vôtre, où les tâches de tous vos départements sont centralisées. Décrivez-nous votre contexte, nous construisons la suite avec vous.</p>

    <div class="ct-grid">
      <div class="ct-brief" role="group" aria-labelledby="ct-title">
        <h2 id="ct-title">Présentez votre entreprise</h2>
        <div class="ct-row"><div><label for="ct-company">Entreprise</label><input id="ct-company" name="company" [ngModel]="company()" (ngModelChange)="company.set($event)" maxlength="120" autocomplete="organization" placeholder="Nom de l’entreprise" /></div>
          <div><label for="ct-name">Votre nom</label><input id="ct-name" name="name" [ngModel]="name()" (ngModelChange)="name.set($event)" maxlength="120" autocomplete="name" placeholder="Prénom Nom" /></div></div>
        <div class="ct-row"><div><label for="ct-size">Taille de l’entreprise</label><select id="ct-size" name="size" [ngModel]="size()" (ngModelChange)="size.set($event)"><option *ngFor="let o of sizes" [value]="o">{{o}}</option></select></div>
          <div><label for="ct-role">Votre fonction</label><input id="ct-role" name="role" [ngModel]="role()" (ngModelChange)="role.set($event)" maxlength="80" placeholder="Ex. Directrice des opérations" /></div></div>
        <fieldset><legend>Départements concernés</legend><div class="ct-chips"><label *ngFor="let d of departments" class="ct-chip" [class.on]="picked().includes(d)"><input type="checkbox" [checked]="picked().includes(d)" (change)="toggle(d)" />{{d}}</label></div></fieldset>
        <div><label for="ct-need">Ce que vous voulez centraliser ou améliorer</label><textarea id="ct-need" name="need" rows="4" [ngModel]="need()" (ngModelChange)="need.set($event)" maxlength="2000" placeholder="Ex. Suivi des commandes clients entre ventes, logistique et support, avec une vue d’ensemble pour la direction."></textarea></div>
        <div class="ct-actions">@if (brief(); as href) {<a class="primary" [href]="href">Préparer l’email</a>}<span>Ouvre votre messagerie avec le message prêt à envoyer. Rien n’est transmis automatiquement.</span></div>
      </div>

      <aside class="ct-side">
        <h2>Comment ça se passe</h2>
        <ol><li><b>Vous nous écrivez.</b> Quelques lignes sur votre entreprise et vos départements.</li><li><b>Nous échangeons.</b> Sur vos processus et vos priorités.</li><li><b>Votre espace Ma’at.</b> Configuré avec vous, utilisé en interne par vos équipes.</li></ol>
        <h2 class="mt-8">Une autre question ?</h2>
        <p>Pour une suggestion ou un problème, écrivez à <b>{{email()}}</b>.</p>
        @if (mailto(); as href) {<a class="secondary" [href]="href">Écrire un email</a>}
        <p class="ct-note">Ne transmettez jamais votre mot de passe, un code de connexion ou un lien de récupération.</p>
        <div class="public-actions"><a class="secondary" routerLink="/help">Consulter l’aide</a><a class="secondary" routerLink="/privacy">Confidentialité</a></div>
      </aside>
    </div>
  </section></main>`})
export class PublicContactComponent {
  private readonly platform = inject(PlatformSettingsService);
  readonly email = computed(() => {
    const configured = this.platform.settings()?.support_email ?? '';
    return contactMailto(configured) ? configured.trim() : APPROVED_PUBLIC_CONTACT;
  });
  readonly mailto = computed(() => contactMailto(this.email()));
  readonly sizes = ['1 à 10 personnes', '11 à 50 personnes', '51 à 200 personnes', 'Plus de 200 personnes'];
  readonly departments = ['Achats', 'Ventes', 'Logistique', 'Support client', 'Finance', 'Ressources humaines', 'Production', 'Direction'];
  readonly company = signal(''); readonly name = signal(''); readonly role = signal(''); readonly size = signal('11 à 50 personnes'); readonly need = signal('');
  readonly picked = signal<string[]>([]);
  toggle(d: string) { this.picked.set(this.picked().includes(d) ? this.picked().filter(x => x !== d) : [...this.picked(), d]); }
  readonly brief = computed(() => {
    const line = (v: string) => v.replace(/[\r\n]+/g, ' ').trim();
    const company = line(this.company());
    const body = ['Bonjour,', '', 'Je souhaite discuter de Ma’at pour mon entreprise.', '',
      'Entreprise : ' + (company || '—'), 'Contact : ' + (line(this.name()) || '—') + (line(this.role()) ? ' (' + line(this.role()) + ')' : ''),
      'Taille : ' + this.size(), 'Départements : ' + (this.picked().join(', ') || '—'), '', 'Besoin :', this.need().trim() || '—'].join('\n');
    const subject = 'Ma’at pour entreprise' + (company ? ' — ' + company : '');
    const href = contactMailto(this.email());
    return href ? 'mailto:' + encodeURIComponent(this.email()) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body) : null;
  });
}
