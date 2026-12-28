import { Component, DestroyRef, PLATFORM_ID, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { AuthService } from '../services/auth.service';

interface Preferences { assignments: boolean; completions: boolean; email_assignments: boolean; }
const defaults = (): Preferences => ({ assignments: true, completions: true, email_assignments: false });
const columns = 'assignments,completions,email_assignments';
function confirmedPreferences(data: unknown): Preferences {
  const value = data as Partial<Preferences> | null;
  if (!value || typeof value.assignments !== 'boolean' || typeof value.completions !== 'boolean' || typeof value.email_assignments !== 'boolean') throw new Error('Invalid preferences');
  return { assignments: value.assignments, completions: value.completions, email_assignments: value.email_assignments };
}

@Component({ standalone: true, selector: 'app-notification-preferences', imports: [CommonModule], template: `
<section class="sx-card" [attr.aria-busy]="loading() || saving()">
  <header class="sx-head"><h2>Notifications</h2><p>Choisissez ce qui apparaît dans la cloche. Vos choix suivent votre compte sur tous vos appareils.</p></header>
  <p *ngIf="!auth.user()" class="sx-body sx-note">Connectez-vous pour gérer vos préférences.</p>
  <p *ngIf="loading()" role="status" class="sx-body sx-note">Chargement des préférences…</p>
  <p *ngIf="error()" role="alert" class="sx-body sx-err">{{error()}}</p>
  <div *ngIf="auth.user() && !loaded() && !loading()" class="sx-body"><button type="button" class="secondary" (click)="load()">Réessayer</button></div>
  <fieldset class="sx-fs" [disabled]="!loaded() || loading() || saving() || !auth.user()">
    <legend class="sr-only">Notifications de collaboration</legend>
    <label class="sx-row sx-tog"><span class="sx-row-t"><b>Assignations reçues</b><span>Quand une tâche ou une sous-tâche vous est attribuée.</span></span>
      <input type="checkbox" role="switch" class="sx-sw" [checked]="draft().assignments" (change)="change('assignments', $event)" /></label>
    <label class="sx-row sx-tog"><span class="sx-row-t"><b>Travail terminé</b><span>Quand un membre termine un travail que vous lui avez confié.</span></span>
      <input type="checkbox" role="switch" class="sx-sw" [checked]="draft().completions" (change)="change('completions', $event)" /></label>
  </fieldset>
  <footer class="sx-foot" [class.is-dirty]="dirty()">
    <span class="sx-note" *ngIf="dirty(); else clean">Modifications non enregistrées</span>
    <ng-template #clean><span class="sx-note">Les e-mails d’invitation et de sécurité ne changent pas.</span></ng-template>
    <span class="sx-spacer"></span>
    <button type="button" class="quiet" *ngIf="dirty()" [disabled]="!loaded() || saving()" (click)="cancel()">Annuler</button>
    <button type="button" class="primary" [disabled]="!loaded() || saving() || !dirty()" (click)="save()">{{saving() ? 'Enregistrement…' : 'Enregistrer'}}</button>
  </footer>
  <p *ngIf="success()" role="status" class="sx-body sx-ok">{{success()}}</p>
</section>` })
export class NotificationPreferencesComponent {
  readonly auth = inject(AuthService);
  readonly draft = signal<Preferences>(defaults());
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly loaded = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  private saved = defaults();
  private epoch = 0;
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  constructor() {
    inject(DestroyRef).onDestroy(() => { this.epoch++; });
    effect(() => {
      const id = this.auth.user()?.id;
      untracked(() => {
        this.epoch++;
        this.loaded.set(false); this.loading.set(false); this.saving.set(false);
        this.error.set(''); this.success.set(''); this.saved = defaults(); this.draft.set(defaults());
        if (id && this.browser) void this.load();
      });
    });
  }
  dirty() { return this.draft().assignments !== this.saved.assignments || this.draft().completions !== this.saved.completions || this.draft().email_assignments !== this.saved.email_assignments; }
  change(key: keyof Preferences, event: Event) {
    this.draft.update(value => ({ ...value, [key]: (event.target as HTMLInputElement).checked }));
    this.success.set('');
  }
  cancel() { this.draft.set({ ...this.saved }); this.success.set(''); this.error.set(''); }
  async load() {
    const id = this.auth.user()?.id;
    if (!id || this.loading() || this.saving()) return;
    const epoch = ++this.epoch;
    this.loading.set(true); this.loaded.set(false); this.error.set('');
    try {
      const { data, error } = await this.auth.client.from('taskboard_notification_preferences').select(columns).eq('user_id', id).maybeSingle();
      if (error) throw error;
      if (epoch !== this.epoch || id !== this.auth.user()?.id) return;
      this.saved = data ? confirmedPreferences(data) : defaults();
      this.draft.set({ ...this.saved }); this.loaded.set(true);
    } catch {
      if (epoch === this.epoch && id === this.auth.user()?.id) this.error.set('Préférences indisponibles. Réessayez avant de modifier vos choix.');
    } finally { if (epoch === this.epoch) this.loading.set(false); }
  }
  async save() {
    const id = this.auth.user()?.id;
    if (!id || !this.loaded() || this.saving() || !this.dirty()) return;
    const epoch = this.epoch, snapshot = { ...this.draft() };
    this.saving.set(true); this.error.set(''); this.success.set('');
    try {
      const { data, error } = await this.auth.client.from('taskboard_notification_preferences').upsert({ user_id: id, ...snapshot }, { onConflict: 'user_id' }).select(columns).single();
      if (error || !data) throw error ?? new Error('Missing saved row');
      if (epoch !== this.epoch || id !== this.auth.user()?.id) return;
      this.saved = confirmedPreferences(data);
      this.draft.set({ ...this.saved }); this.success.set('Préférences enregistrées pour votre compte.');
    } catch {
      if (epoch === this.epoch && id === this.auth.user()?.id) this.error.set('Enregistrement impossible. Vos changements ne sont pas confirmés ; vous pouvez réessayer.');
    } finally { if (epoch === this.epoch) this.saving.set(false); }
  }
}
