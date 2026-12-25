import { Component, signal, OnDestroy, HostListener } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { SwUpdate } from '@angular/service-worker';
import { AccountBarComponent } from './account-bar/account-bar.component';
import { Router, RouterOutlet, NavigationStart, NavigationEnd, NavigationCancel, NavigationError, NavigationSkipped } from '@angular/router';
import { LoaderComponent } from './shared/loader/loader.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { inject } from '@angular/core';
import { ThemeService } from './services/theme.service';
import { ToastComponent } from './shared/toast.component';
import { BRAND } from './core/brand';
import { WorkspaceNavComponent } from './shared/workspace-nav.component';
import { PublicHeaderComponent, PublicFooterComponent } from './shared/public-navigation.component';
import { CommandPaletteComponent } from './command/command-palette.component';
import { CommandPaletteService } from './command/command-palette.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommandPaletteComponent, PublicHeaderComponent, PublicFooterComponent, ToastComponent, RouterOutlet, CommonModule, AccountBarComponent, LoaderComponent, WorkspaceNavComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnDestroy {
  readonly palette = inject(CommandPaletteService);
  @HostListener('document:keydown', ['$event']) onShortcut(event: KeyboardEvent) {
    if (this.workspaceLayout() && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault(); this.palette.toggle();
    }
    if (event.key === 'Escape' && this.palette.isOpen()) this.palette.close();
  }
  readonly loading = signal(true);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  skipToContent(event: Event) {
    const main=this.document.getElementById('main-content');
    if(!main || this.loading())return;
    event.preventDefault();
    main.setAttribute('tabindex','-1');
    main.focus();
    main.scrollIntoView({block:'start',behavior:'instant'});
  }
  readonly workspaceLayout = signal(true);
  readonly authLayout = signal(false);
  readonly publicLayout = signal(false);
  private updateLayout(url:string) {
    const path=url.split(/[?#]/)[0];
    this.authLayout.set(path==='/login' || path.startsWith('/invitation/'));
    this.publicLayout.set(['/','/home','/presentation','/about','/contact','/privacy','/terms'].includes(path));
    this.workspaceLayout.set(['/board','/dashboard','/projects','/team-projects','/calendar','/team','/settings'].includes(path) || path.startsWith('/entreprise/'));
    if (!this.publicLayout() && (!this.authLayout() || path.startsWith('/invitation/'))) this.loadWorkspaceScreenStyles();
  }
  private loadWorkspaceScreenStyles() {
    if (this.document.getElementById('maat-workspace-screens')) return;
    const link = this.document.createElement('link');
    link.id = 'maat-workspace-screens'; link.rel = 'stylesheet'; link.href = '/maat-workspace-screens.css';
    this.document.head?.appendChild(link);
  }
  private readonly theme = inject(ThemeService);
  private readonly updates = inject(SwUpdate, { optional: true });
  readonly updateReady = signal(false);
  private readonly subscription = this.updates?.versionUpdates.subscribe(event => {
    if (event.type === 'VERSION_READY') this.updateReady.set(true);
  });
  constructor() {
    this.updateLayout(this.router.url);
    this.loading.set(!this.router.navigated);
    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationStart) { this.loading.set(true); const path=event.url.split(/[?#]/)[0]; if(!['/','/home','/presentation','/about','/contact','/privacy','/terms','/login'].includes(path)) this.loadWorkspaceScreenStyles(); }
      if (event instanceof NavigationEnd) this.updateLayout(event.urlAfterRedirects);
      if (event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError || event instanceof NavigationSkipped) this.loading.set(false);
    });
    if (this.updates?.isEnabled) this.updates.checkForUpdate().catch(() => { /* Offline: retain current app and local tasks. */ });
  }
  reload() { window.location.reload(); }
  ngOnDestroy() { this.subscription?.unsubscribe(); }
  title = BRAND.name;
}
