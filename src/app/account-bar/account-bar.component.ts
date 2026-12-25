import { Component, inject, signal, computed, afterNextRender, Injector, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, Router, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CloudStorageProvider } from '../providers/cloud-storage.provider';
import { SyncConflictComponent } from '../shared/sync-conflict/sync-conflict.component';
import { DeviceRestoreComponent } from '../shared/device-restore/device-restore.component';
import { BrandComponent } from '../shared/brand/brand.component';
import { IconComponent } from '../shared/icon.component';
import { cloudIndicator } from '../core/cloud-indicator';
import { NotificationsComponent } from '../shared/notifications.component';
import { DismissMenuDirective } from '../shared/dismiss-menu.directive';
import { AvatarComponent } from '../shared/avatar.component';
import { ThemeService } from '../services/theme.service';
import { PlatformSettingsService } from '../services/platform-settings.service';
import { CommandPaletteService } from '../command/command-palette.service';
import { CollabInboxComponent } from '../collab/collab-inbox.component';
@Component({selector:'app-account-bar',standalone:true,imports:[CollabInboxComponent,DismissMenuDirective,AvatarComponent,IconComponent,CommonModule,RouterLink,SyncConflictComponent,DeviceRestoreComponent,BrandComponent,NotificationsComponent],template: `
@if (cloud.conflict()) {
  @defer (on immediate) {
    <app-sync-conflict />
  } @loading (after 100ms) {
    <p role="status" class="rounded-xl bg-blue-50 p-4 text-blue-800 dark:bg-blue-950 dark:text-blue-200">Chargement de la résolution du conflit…</p>
  } @error {
    <div role="alert" class="rounded-xl bg-red-50 p-4 text-red-800 dark:bg-red-950 dark:text-red-200">La fenêtre de résolution est indisponible. Vos versions restent protégées. <button class="secondary min-h-11" (click)="cloud.exportDeviceCopies()">Exporter toutes les copies</button></div>
  }
}
<header class="sticky top-0 z-50 border-b border-gray-200 bg-white px-4 py-2 text-gray-900 transition-colors duration-200 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100 sm:px-6 motion-reduce:transition-none" aria-label="Compte et sauvegarde">
  <div class="mx-auto flex max-w-screen-2xl flex-nowrap items-center justify-between gap-2">
    <a [routerLink]="adminContext() ? '/admin' : '/board'" class="flex min-h-11 min-w-11 shrink-0 items-center gap-2 rounded-lg font-semibold" aria-label="Ma’at — Tableau"><app-brand [compact]="true" /><span class="hidden sm:inline">Ma’at</span></a>
    <div class="flex min-w-0 items-center gap-1 sm:gap-2">

  <div id="header-mobile-actions"
    [class.hidden]="!mobileMenuOpen()"
    class="absolute inset-x-4 top-full z-50 mt-2 flex flex-wrap items-center gap-3 rounded-2xl border border-blue-100 bg-white p-3 shadow-xl dark:border-indigo-900 dark:bg-gray-900 sm:static sm:mt-0 sm:flex sm:flex-nowrap sm:gap-2 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none dark:sm:bg-transparent"
    (keydown.escape)="mobileMenuOpen.set(false);mobileMenuButton.focus()">
    <span class="w-full text-xs font-semibold text-blue-700 dark:text-blue-300 sm:hidden">Actions du compte</span>
    <button type="button" class="group/search inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-50 px-3 text-blue-700 hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:bg-blue-950 dark:text-blue-200" (click)="palette.open()" aria-label="Rechercher ou lancer une commande (Ctrl+K)"><app-icon name="search" /><span class="hidden text-sm sm:inline">Rechercher</span><kbd class="hidden text-xs opacity-70 lg:inline">Ctrl K</kbd></button>
    <app-collab-inbox />
    <button type="button" class="group/theme inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 transition-colors duration-200 hover:bg-indigo-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:bg-indigo-950 dark:text-blue-200 dark:hover:bg-indigo-900 motion-reduce:transition-none" (click)="theme.toggleDarkMode()" [attr.aria-label]="theme.darkMode() ? 'Activer le thème clair' : 'Activer le thème sombre'" [title]="theme.darkMode() ? 'Activer le thème clair' : 'Activer le thème sombre'"><app-icon [name]="theme.darkMode() ? 'sun' : 'moon'" class="transition-transform duration-200 group-hover/theme:-rotate-12 motion-reduce:transform-none motion-reduce:transition-none" /></button>
    <app-notifications />
    <button *ngIf="cloud.auth.user()" class="group/logout inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-gray-500 transition-colors duration-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-400 dark:hover:bg-red-950 dark:hover:text-red-300 motion-reduce:transition-none" [title]="signingOut() ? 'Déconnexion…' : 'Se déconnecter'" [attr.aria-busy]="signingOut()" [disabled]="signingOut()" (click)="signOut()"><app-icon name="logout" class="transition-transform duration-200 group-hover/logout:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none" /><span class="sr-only">{{signingOut() ? 'Déconnexion…' : 'Déconnexion'}}</span></button>
  </div>
      <span class="flex min-h-11 min-w-11 items-center justify-center rounded-xl transition-colors duration-200 motion-reduce:transition-none" [ngClass]="saveState()==='saved' ? 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300' : saveState()==='error' ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300' : saveState()==='local' ? 'bg-gray-50 text-gray-500 dark:bg-gray-900 dark:text-gray-400' : 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'" role="status" aria-live="polite" [title]="saveLabel()"><app-icon [name]="saveState()==='saved' ? 'cloud-check' : saveState()==='error' ? 'cloud-error' : 'cloud'" /><span class="sr-only">{{saveLabel()}}</span></span>
      <details appDismissMenu class="group/account relative" #accountMenu>
        <summary class="flex min-h-11 min-w-11 max-w-48 cursor-pointer list-none items-center justify-center gap-2 rounded-xl border border-blue-100 bg-white px-2 text-sm transition-all duration-200 hover:border-blue-300 hover:bg-blue-50 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-blue-600 sm:px-3 dark:border-blue-900 dark:bg-gray-800 dark:hover:border-blue-600 dark:hover:bg-blue-950 motion-reduce:transition-none [&::-webkit-details-marker]:hidden"><app-avatar class="h-7 w-7" [name]="cloud.auth.displayName()" [url]="cloud.auth.avatarUrl()" /><span class="sr-only sm:not-sr-only sm:truncate">{{cloud.auth.displayName()}}</span><app-icon name="chevron" class="hidden rounded-md bg-indigo-50 p-1 text-indigo-700 transition-transform duration-200 group-open/account:rotate-180 sm:inline-flex dark:bg-indigo-950 dark:text-blue-300 motion-reduce:transform-none motion-reduce:transition-none" /></summary>
        <div class="fixed inset-x-4 top-20 z-50 max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain rounded-2xl border border-blue-100 bg-white p-2 shadow-xl lg:absolute lg:inset-x-auto lg:right-0 lg:top-full lg:mt-3 lg:w-80 dark:border-indigo-900 dark:bg-gray-900">
          <div class="flex justify-end"><button class="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-gray-500 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-300 dark:hover:bg-blue-950" aria-label="Fermer le menu du compte" (click)="accountMenu.open=false;accountMenu.querySelector('summary')?.focus()"><app-icon name="close" /></button></div>
          <div class="mb-2 rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 p-4 dark:from-blue-950 dark:to-indigo-950"><p class="text-xs font-medium text-blue-700 dark:text-blue-300">{{adminContext() ? 'Compte administrateur' : 'Mon espace Ma’at'}}</p><p class="mt-2 break-words text-sm font-semibold text-indigo-950 dark:text-gray-100">{{cloud.auth.displayName()}}</p><p *ngIf="cloud.auth.user()?.email" class="mt-1 break-words text-xs text-gray-500 dark:text-gray-400">{{cloud.auth.user()?.email}}</p></div>
          <nav class="grid gap-1" aria-label="Menu du compte">
          <a [routerLink]="cloud.auth.user() ? (adminContext() ? '/admin/settings' : '/settings') : '/login'" (click)="accountMenu.open=false" class="group/link flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-indigo-950 transition-colors duration-200 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-100 dark:hover:bg-indigo-950 motion-reduce:transition-none"><span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 transition-transform duration-200 group-hover/link:scale-105 dark:bg-indigo-950 dark:text-blue-300 motion-reduce:transform-none"><app-icon name="user" /></span>{{cloud.auth.user() ? 'Mon compte' : 'Connexion / Inscription'}}</a>
          <a [routerLink]="adminContext() ? '/admin/settings' : '/settings'" (click)="accountMenu.open=false" class="group/link flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-indigo-950 transition-colors duration-200 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-100 dark:hover:bg-indigo-950 motion-reduce:transition-none"><span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 transition-transform duration-200 group-hover/link:scale-105 dark:bg-indigo-950 dark:text-blue-300 motion-reduce:transform-none"><app-icon name="settings" /></span>Profil et paramètres</a>
          <a *ngIf="!adminContext()" routerLink="/projects" (click)="accountMenu.open=false" class="group/link flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-indigo-950 transition-colors duration-200 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-100 dark:hover:bg-indigo-950 motion-reduce:transition-none"><span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 transition-transform duration-200 group-hover/link:scale-105 dark:bg-indigo-950 dark:text-blue-300 motion-reduce:transform-none"><app-icon name="folder" /></span>Mes projets</a>
          <a *ngIf="!adminContext()" routerLink="/calendar" (click)="accountMenu.open=false" class="group/link flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-indigo-950 transition-colors duration-200 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-100 dark:hover:bg-indigo-950 motion-reduce:transition-none"><span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 transition-transform duration-200 group-hover/link:scale-105 dark:bg-indigo-950 dark:text-blue-300 motion-reduce:transform-none"><app-icon name="calendar" /></span>Calendrier</a>
          <a *ngIf="!adminContext()" routerLink="/team" (click)="accountMenu.open=false" class="group/link flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-indigo-950 transition-colors duration-200 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-100 dark:hover:bg-indigo-950 motion-reduce:transition-none"><span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 transition-transform duration-200 group-hover/link:scale-105 dark:bg-indigo-950 dark:text-blue-300 motion-reduce:transform-none"><app-icon name="team" /></span>Équipe</a>
          <a *ngIf="!adminContext()" routerLink="/help" (click)="accountMenu.open=false" class="group/link flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-indigo-950 transition-colors duration-200 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-100 dark:hover:bg-indigo-950 motion-reduce:transition-none"><span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 transition-transform duration-200 group-hover/link:scale-105 dark:bg-indigo-950 dark:text-blue-300 motion-reduce:transform-none"><app-icon name="help" /></span>Aide et démarrage</a>
          <a *ngIf="!adminContext()" routerLink="/presentation" (click)="accountMenu.open=false" class="group/link flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-indigo-950 transition-colors duration-200 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-100 dark:hover:bg-indigo-950 motion-reduce:transition-none"><span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 transition-transform duration-200 group-hover/link:scale-105 dark:bg-indigo-950 dark:text-blue-300 motion-reduce:transform-none"><app-brand [compact]="true" /></span>Découvrir Ma’at</a>
          <a *ngIf="cloud.auth.adminAccess()" routerLink="/admin" (click)="accountMenu.open=false" class="group/link flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-indigo-950 transition-colors duration-200 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-100 dark:hover:bg-indigo-950 motion-reduce:transition-none"><span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 transition-transform duration-200 group-hover/link:scale-105 dark:bg-indigo-950 dark:text-blue-300 motion-reduce:transform-none"><app-icon name="shield" /></span>Administration</a>
          <a *ngIf="adminContext()" routerLink="/board"
    (click)="accountMenu.open=false"
    class="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-blue-300 dark:hover:bg-blue-950">
    <app-icon name="board" /> Passer à mon espace personnel
  </a>
  </nav>
          <details *ngIf="!adminContext()" class="group/backup mt-2 border-t border-blue-100 pt-2 dark:border-indigo-900"><summary class="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-indigo-950 hover:bg-blue-50 dark:text-gray-100 dark:hover:bg-indigo-950 [&::-webkit-details-marker]:hidden"><span class="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"><app-icon name="cloud" /></span><span class="flex-1">Sauvegardes</span><app-icon name="chevron" class="text-blue-600 transition-transform duration-200 group-open/backup:rotate-180 motion-reduce:transition-none" /></summary><div class="grid gap-2 pt-2">
            <p class="text-xs text-gray-600 dark:text-gray-300">{{cloud.localBackupStatus()}}</p>
            <button *ngIf="cloud.auth.user()" class="secondary" (click)="cloud.sync()">Réessayer la synchronisation</button>
            <button *ngIf="cloud.conflict()" class="secondary" (click)="cloud.reloadCloud()">Recharger en conservant une copie</button>
            <button *ngIf="cloud.auth.user()" class="secondary" (click)="cloud.exportRecoveryBackup()">Sauvegarde de secours</button>
            <button class="secondary" (click)="cloud.exportDeviceCopies()">Exporter les copies de cet appareil</button>
            <button class="secondary" [attr.aria-expanded]="restoreOpen" (click)="restoreOpen=!restoreOpen; accountMenu.open=false">Récupérer une copie</button>
          </div></details>
        </div>
      </details>
      <button #mobileMenuButton type="button"
        class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:bg-blue-950 dark:text-blue-200 sm:hidden"
        aria-label="Ouvrir ou fermer les actions du compte" aria-controls="header-mobile-actions"
        [attr.aria-expanded]="mobileMenuOpen()" (keydown.escape)="mobileMenuOpen.set(false)"
        (click)="toggleMobileMenu()">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
    </div>
  </div>
  <p *ngIf="cloud.auth.sessionError() || logoutError()" role="alert" class="mx-auto mt-2 max-w-screen-2xl rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{cloud.auth.sessionError() || logoutError()}}</p>
  <div *ngIf="syncNeedsAttention()" role="alert" class="mx-auto mt-2 flex max-w-screen-2xl flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-950 dark:text-blue-200"><span>{{cloud.status()}}</span><button *ngIf="!cloud.conflict()" class="secondary min-h-11" (click)="cloud.sync()">Réessayer</button><button *ngIf="cloud.conflict()" class="secondary min-h-11" (click)="cloud.exportDeviceCopies()">Exporter toutes les copies</button></div>
  <div *ngIf="cloud.exportDownload() as download" role="status" class="mx-auto mt-2 flex max-w-screen-2xl flex-wrap items-center gap-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-950 dark:text-blue-200"><span>Votre export est prêt.</span><a class="min-h-11 inline-flex items-center underline" [href]="download.url" [download]="download.filename">Télécharger le fichier JSON</a></div>
  <div *ngIf="platform.settings() as info" class="mx-auto max-w-screen-2xl text-sm"><p *ngIf="info.announcement" role="status" class="mt-2 rounded-xl bg-blue-50 p-3 dark:bg-blue-950">{{info.announcement}}</p><a *ngIf="info.support_email" class="mt-2 inline-flex min-h-11 items-center text-blue-700 dark:text-blue-300" [href]="'mailto:'+info.support_email">Contacter l’assistance</a></div>
</header>
@if (restoreOpen) {
  @defer (on immediate) {
    <app-device-restore />
  } @loading (after 100ms) {
    <p role="status" class="rounded-xl bg-blue-50 p-4 text-blue-800 dark:bg-blue-950 dark:text-blue-200">Chargement de la récupération…</p>
  } @error {
    <div role="alert" class="rounded-xl bg-red-50 p-4 text-red-800 dark:bg-red-950 dark:text-red-200">La fenêtre de récupération est indisponible. Aucune donnée n’a été modifiée. <button class="secondary min-h-11" (click)="restoreOpen=false">Fermer</button></div>
  }
}`})
export class AccountBarComponent {
  readonly palette = inject(CommandPaletteService);
  readonly router = inject(Router);
  private readonly injector = inject(Injector);
  @ViewChild('mobileMenuButton') private mobileButton?:ElementRef<HTMLButtonElement>;
  toggleMobileMenu() {
    if(this.mobileMenuOpen()){this.mobileMenuOpen.set(false);this.mobileButton?.nativeElement.focus();return;}
    this.mobileMenuOpen.set(true);
    afterNextRender(()=>{
      const first=this.mobileButton?.nativeElement.parentElement?.querySelector<HTMLButtonElement>('#header-mobile-actions button');
      if(this.mobileMenuOpen() && first?.getClientRects().length)first.focus();
    },{injector:this.injector});
  }
  readonly mobileMenuOpen = signal(false);
  readonly adminContext = signal(
    this.router.url.split(/[?#]/)[0].startsWith('/admin')
  );

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationEnd) {
        this.adminContext.set(
          event.urlAfterRedirects.split(/[?#]/)[0].startsWith('/admin')
        );
        this.mobileMenuOpen.set(false);
      }
    });
  }

  readonly platform=inject(PlatformSettingsService);
  readonly theme=inject(ThemeService);
  readonly cloud=inject(CloudStorageProvider); restoreOpen=false;
  readonly syncNeedsAttention=computed(()=>this.cloud.conflict() || /indisponible|réessayer|différée|illisible/i.test(this.cloud.status()));
  readonly saveState=computed(()=>cloudIndicator(this.cloud.status(),this.cloud.auth.initializing(),!!this.cloud.auth.user(),!!this.cloud.conflict(),this.cloud.auth.sessionError()));
  readonly saveLabel=computed(()=>this.cloud.auth.initializing() ? 'Vérification de la sauvegarde…' : this.cloud.auth.sessionError() || (this.saveState()==='saved' ? 'Sauvegarde cloud confirmée' : this.saveState()==='local' ? 'Mode local — aucune sauvegarde cloud' : this.cloud.status()));
  readonly signingOut=signal(false); readonly logoutError=signal('');
  async signOut() {
    if(this.signingOut()) return;
    if(!this.cloud.ready() || this.cloud.conflict()) {
      this.logoutError.set('Attendez le chargement ou résolvez le conflit avant de vous déconnecter.'); return;
    }
    this.signingOut.set(true); this.logoutError.set('');
    try {
      await this.cloud.sync();
      if(this.cloud.status() !== 'Synchronisé avec votre compte') {
        this.logoutError.set('La sauvegarde cloud n’est pas confirmée. Exportez une copie avant de quitter votre compte.'); return;
      }
      await this.cloud.auth.signOut();
    } catch(error) {this.logoutError.set(error instanceof Error ? error.message : 'Déconnexion impossible.');}
    finally {this.signingOut.set(false);}
  }
}
