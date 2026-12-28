import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../services/auth.service';

/** A department; `parentId` makes it a sub-service of another one (one level deep). */
export interface Department { id: string; name: string; head: string; headEmail: string; parentId?: string; /** Role-group code: how other services address this one (e.g. achats-atelier-nord). */ code?: string; }
export const topLevel = (ds: Department[]) => ds.filter(d => !d.parentId);
export const childrenOf = (ds: Department[], id: string) => ds.filter(d => d.parentId === id);
/** Services followed by their sub-services, in reading order. */
export const orderedDepts = (ds: Department[]) => topLevel(ds).flatMap(d => [d, ...childrenOf(ds, d.id)]);
/** The service itself and its sub-services: what a roll-up counts. */
export const subtreeIds = (ds: Department[], id: string) => [id, ...childrenOf(ds, id).map(c => c.id)];
export const pathName = (ds: Department[], d: Department) => d.parentId ? (ds.find(x => x.id === d.parentId)?.name ?? '') + ' › ' + d.name : d.name;
/** Licence granted by Ma'at: it frames how many accounts the company may open and for how long. */
export type LicencePlan = 'Essai' | 'Standard' | 'Entreprise';
export interface Licence { plan: LicencePlan; seats: number; start: string; end: string; }
export type LicenceStatus = 'Essai' | 'Active' | 'Suspendue' | 'Expirée';
export const LICENCE_PLANS: { plan: LicencePlan; seats: number; days: number; help: string }[] = [
  { plan: 'Essai', seats: 15, days: 30, help: '15 places pendant 30 jours' },
  { plan: 'Standard', seats: 50, days: 365, help: '50 places pendant un an' },
  { plan: 'Entreprise', seats: 200, days: 365, help: '200 places pendant un an' }];
const isoIn = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
export const newLicence = (plan: LicencePlan = 'Essai'): Licence => { const p = LICENCE_PLANS.find(x => x.plan === plan)!; return { plan, seats: p.seats, start: isoIn(0), end: isoIn(p.days) }; };
export interface Company {
  id: string; name: string; slug: string; sector: string; size: string; city: string;
  contactName: string; contactEmail: string; status: 'draft' | 'active' | 'suspended';
  createdAt: string; departments: Department[]; starterTasks?: boolean; licence?: Licence;
}
/** Licence of a company; older records without one get a trial. */
export const licenceOf = (c: Company): Licence => c.licence ?? { plan: 'Essai', seats: 15, start: c.createdAt.slice(0, 10), end: new Date(new Date(c.createdAt).getTime() + 30 * 864e5).toISOString().slice(0, 10) };
export const licenceStatus = (c: Company): LicenceStatus => { const l = licenceOf(c); if (c.status === 'suspended') return 'Suspendue'; if (l.end < new Date().toISOString().slice(0, 10)) return 'Expirée'; return l.plan === 'Essai' ? 'Essai' : 'Active'; };
export type CompanyInput = Omit<Company, 'id' | 'slug' | 'createdAt' | 'status'> & { status?: Company['status'] };

export const DEPARTMENT_PRESETS = ['Direction générale', 'Ressources humaines', 'Informatique', 'Finance et comptabilité', 'Achats', 'Ventes', 'Marketing', 'Logistique', 'Production', 'Support client', 'Juridique', 'Qualité'];
export const SECTORS = ['Commerce et distribution', 'Industrie et production', 'Services aux entreprises', 'Technologie', 'Santé', 'Éducation', 'Transport et logistique', 'Banque et assurance', 'Administration publique', 'Autre'];
export const SIZES = ['1 à 10 personnes', '11 à 50 personnes', '51 à 200 personnes', '201 à 1 000 personnes', 'Plus de 1 000 personnes'];

/** Code of a service's role group; the platform may set its own. */
export const deptCode = (companyName: string, d: Department): string => d.code?.trim() || (slugify(d.name) + '-' + slugify(companyName)).slice(0, 60);
const uid = () => Math.random().toString(36).slice(2, 10);
export const slugify = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** Platform company directory. Only the server can authorize access. */
@Injectable({ providedIn: 'root' })
export class CompanyService {
  private readonly auth = inject(AuthService);
  readonly companies = signal<Company[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  private revisions = new Map<string, number>();
  private generation = 0;
  constructor() {
    effect(() => {
      const user = this.auth.user()?.id; const allowed = this.auth.adminAccess();
      untracked(() => {
        const generation = ++this.generation;
        this.companies.set([]); this.revisions.clear(); this.error.set(''); this.loading.set(false);
        if (user && allowed) void this.load(generation);
      });
    });
  }
  private async load(generation: number) {
    this.loading.set(true);
    try {
      const { data, error } = await this.auth.client.rpc('maat_company_registry', { operation: 'list' });
      if (generation !== this.generation) return;
      if (error || !Array.isArray(data)) throw new Error('Répertoire des entreprises indisponible.');
      this.revisions = new Map(data.map((r: {company: Company; revision: number}) => [r.company.id, r.revision]));
      this.companies.set(data.map((r: {company: Company}) => r.company));
    } catch { if (generation === this.generation) this.error.set('Répertoire des entreprises indisponible. Vérifiez la migration et vos droits.'); }
    finally { if (generation === this.generation) this.loading.set(false); }
  }
  private async write(company: Company, revision: number | null) {
    const generation = this.generation;
    const { data, error } = await this.auth.client.rpc('maat_company_registry', { operation: 'save', company, expected_revision: revision });
    if (generation !== this.generation) throw new Error('Session modifiée.');
    if (error || !data?.company) throw new Error(error?.code === 'PT409' ? 'Cette entreprise a changé. Rechargez la page avant de réessayer.' : 'Enregistrement de l’entreprise impossible.');
    const saved = data.company as Company;
    this.revisions.set(saved.id, data.revision);
    this.companies.update(rows => [saved, ...rows.filter(c => c.id !== saved.id)]);
    return saved;
  }
  get(id: string) { return this.companies().find(c => c.id === id); }
  async create(input: CompanyInput): Promise<Company> {
    const base = slugify(input.name) || 'entreprise'; let slug = base; let n = 2;
    while (this.companies().some(c => c.slug === slug)) slug = base + '-' + n++;
    const company: Company = { ...input, licence: input.licence ?? newLicence(), id: crypto.randomUUID(), slug, status: input.status ?? 'draft', createdAt: new Date().toISOString() };
    return this.write(company, null);
  }
  async update(id: string, input: CompanyInput) {
    const current = this.get(id); const revision = this.revisions.get(id);
    if (!current || revision === undefined) throw new Error('Entreprise introuvable.');
    return this.write({ ...current, ...input, status: input.status ?? current.status }, revision);
  }
  async setStatus(id: string, status: Company['status']) {
    const current = this.get(id); if (!current) throw new Error('Entreprise introuvable.');
    return this.update(id, { ...current, status });
  }
  newId() { return uid(); }
}
