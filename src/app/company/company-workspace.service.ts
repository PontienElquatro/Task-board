import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../services/auth.service';
import { Attachment, TaskComment } from '../models';
import { Company, CompanyService, Department } from '../admin/company.service';

export type WStatus = 'todo' | 'doing' | 'done';
export type Role = 'admin' | 'lead' | 'member' | 'reader';
/** A step of a task. It reaches its assignee's workflow only once every action listed in `after` is done. */
export interface WAction { id: string; title: string; assigneeId?: string; done: boolean; after: string[]; description?: string; }
export interface WTask { id: string; title: string; deptId: string; assigneeId?: string; status: WStatus; due: string; fromDeptId?: string; actions?: WAction[]; description?: string; attachments?: Attachment[]; priority?: 'low' | 'medium' | 'high'; /** Numéro stable dans l'entreprise, pour retrouver et archiver. */ key?: number; }
export interface WTask { comments?: TaskComment[]; }
export const actionsOf = (t: WTask): WAction[] => t.actions ?? [];
/** Ready = not done, and everything it comes after is done. Several actions can be ready at once (parallel work). */
export const isReady = (t: WTask, a: WAction) => !a.done && a.after.every(id => !!actionsOf(t).find(x => x.id === id)?.done);
/** The actions a given action still waits for. */
export const waitingOn = (t: WTask, a: WAction) => a.after.map(id => actionsOf(t).find(x => x.id === id)).filter((x): x is WAction => !!x && !x.done);
export const progressOf = (t: WTask) => { const l = actionsOf(t); return { done: l.filter(a => a.done).length, total: l.length }; };
export const withActions = (t: WTask, actions: WAction[]): WTask => {
  const done = actions.filter(a => a.done).length;
  return { ...t, actions, status: !actions.length ? t.status : done === actions.length ? 'done' : done ? 'doing' : 'todo' };
};
export interface Member { id: string; name: string; email: string; role: Role; deptIds: string[]; status: 'active' | 'invited'; }
export interface MaatRequest { id: string; kind: 'service' | 'licence'; text: string; at: string; status?: 'pending' | 'accepted' | 'declined'; }
/** One line of the company journal: who did what, kept so an administrator can see how the space is used. */
export interface Activity { id: string; at: string; by: string; text: string; key?: number; /** Task concerned, to open it from a notification. */ tid?: string; /** Members who should be told about it, and the sentence addressed to them. */ to?: string[]; note?: string; }
export interface Workspace { tasks: WTask[]; members: Member[]; log?: Activity[]; requests?: MaatRequest[]; /** Default actions of a service, by department id: what a new task of that service starts with. */ templates?: Record<string, string[]>; }

export const ROLE_LABEL: Record<Role, string> = { admin: 'Administrateur', lead: 'Responsable de service', member: 'Membre', reader: 'Lecteur' };
export const ROLE_HELP: Record<Role, string> = { admin: 'Voit tout, gère les services et les membres', lead: 'Gère les tâches et invite dans son service', member: 'Travaille sur les tâches de son service', reader: 'Consulte sans modifier' };

const TEMPLATES: [RegExp, string[]][] = [
  [/direction/i, ['Valider le budget du trimestre', 'Préparer le comité de direction', 'Revoir les objectifs annuels', 'Répondre au rapport d’audit']],
  [/ressources|rh/i, ['Finaliser l’intégration d’un nouvel employé', 'Planifier les entretiens annuels', 'Mettre à jour le planning des congés', 'Publier l’offre de recrutement']],
  [/informatique|it\b/i, ['Renouveler les licences logicielles', 'Corriger l’accès VPN des commerciaux', 'Sauvegarder les serveurs', 'Installer les postes de travail']],
  [/finance|compta/i, ['Clôturer les comptes du mois', 'Relancer les factures impayées', 'Préparer la déclaration de TVA', 'Rapprocher les paiements fournisseurs']],
  [/achats/i, ['Comparer trois devis fournisseurs', 'Renégocier le contrat de livraison', 'Passer la commande de fournitures', 'Évaluer les fournisseurs']],
  [/ventes|commercial/i, ['Relancer les prospects du mois', 'Préparer l’offre pour un grand compte', 'Mettre à jour le suivi des ventes', 'Organiser la démo client']],
  [/marketing/i, ['Préparer la newsletter', 'Planifier les publications du mois', 'Analyser les résultats de la campagne']],
  [/logisti/i, ['Organiser la livraison de la semaine', 'Vérifier l’état du stock', 'Planifier les tournées']],
  [/production/i, ['Planifier la production de la semaine', 'Contrôler la qualité du lot 24', 'Entretenir la ligne 2']],
  [/support/i, ['Répondre aux demandes en attente', 'Mettre à jour la base d’aide', 'Analyser les retours clients']],
  [/juridique/i, ['Relire le contrat client', 'Mettre à jour les conditions générales', 'Suivre le dossier de conformité']],
  [/qualit/i, ['Préparer l’audit interne', 'Mettre à jour les procédures', 'Suivre les actions correctives']],
];
export const templateTitles = (name: string): string[] => TEMPLATES.find(([re]) => re.test(name))?.[1] ?? GENERIC;
const GENERIC = ['Définir les priorités du service', 'Organiser la réunion d’équipe', 'Documenter les procédures'];
const PATTERN: { s: WStatus; d: number }[] = [{ s: 'doing', d: -2 }, { s: 'todo', d: 0 }, { s: 'done', d: -5 }, { s: 'todo', d: 4 }];

/** What a new task starts with when its service has not defined its own steps. */
export const DEFAULT_STEPS: Record<string, string[]> = {
  achats: ['Vérifier la commande', 'Transmettre la commande', 'Valider'],
  'direction générale': ['Préparer', 'Décider', 'Communiquer'],
  production: ['Préparer', 'Réaliser', 'Contrôler', 'Livrer'],
  'contrôle qualité': ['Inspecter', 'Documenter', 'Valider']
};
export const GENERIC_STEPS = ['À traiter', 'Contrôler', 'Valider'];
/** Every task gets the next free number; existing numbers never change. */
export const withKeys = (ts: WTask[]): WTask[] => { let n = Math.max(0, ...ts.map(t => t.key ?? 0)); return ts.every(t => t.key) ? ts : [...ts].reverse().map(t => t.key ? t : { ...t, key: ++n }).reverse(); };
/** Prefix of a company's task numbers: its initials (Atelier Nord → AN). */
export const keyPrefixOf = (name: string): string => { const w = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean); return (w.length > 1 ? w.slice(0, 3).map(x => x[0]).join('') : (w[0] ?? 'T').slice(0, 3)).toUpperCase(); };
export const dayISO = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); };
const uid = () => Math.random().toString(36).slice(2, 9);

/** Platform-only company preview, stored with a server revision. */
@Injectable({ providedIn: 'root' })
export class CompanyWorkspaceService {
  private readonly companies = inject(CompanyService);
  private readonly auth = inject(AuthService);
  private readonly cache = new Map<string, ReturnType<typeof signal<Workspace>>>();
  private readonly revisions = new Map<string, number>();
  private readonly queues = new Map<string, Promise<void>>();
  readonly error = signal('');
  private generation = 0;
  constructor() {
    effect(() => {
      this.auth.user()?.id; this.auth.adminAccess();
      untracked(() => { this.generation++; this.cache.clear(); this.revisions.clear(); this.queues.clear(); this.error.set(''); });
    });
  }

  workspace(company: Company) {
    let ws = this.cache.get(company.id);
    if (!ws) {
      ws = signal<Workspace>({ tasks: [], members: [], log: [], requests: [], templates: {} });
      this.cache.set(company.id, ws); void this.load(company, ws, this.generation);
    }
    return ws;
  }
  private async load(company: Company, target: ReturnType<typeof signal<Workspace>>, generation: number) {
    try {
      const { data, error } = await this.auth.client.rpc('maat_company_preview', { operation: 'read', company_id: company.id });
      if (generation !== this.generation) return;
      if (error || !data) throw new Error('Chargement de l’espace entreprise impossible.');
      this.revisions.set(company.id, data.revision);
      if (data.workspace) {
        const w = data.workspace as Workspace;
        target.set({ ...this.sync(company, w), tasks: withKeys(w.tasks) });
      }
    } catch { if (generation === this.generation) this.error.set('Chargement de l’espace entreprise impossible.'); }
  }
  private key(id: string) { return 'maat_company_workspace_v1_' + id; }
  private read(company: Company): Workspace {
    try { const raw = localStorage.getItem(this.key(company.id)); if (raw) { const parsed = JSON.parse(raw) as Partial<Workspace>; const w = this.sync(company, { tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [], members: Array.isArray(parsed.members) ? parsed.members : [], log: Array.isArray(parsed.log) ? parsed.log : [], requests: Array.isArray(parsed.requests) ? parsed.requests : [], templates: parsed.templates && typeof parsed.templates === 'object' ? parsed.templates : {} }); return { ...w, tasks: withKeys(w.tasks) }; } } catch { /* invalid local drafts are ignored */ }
    return { tasks: [], members: [], log: [], requests: [], templates: {} };
  }
  /** Keeps the workspace in line when services are added or removed in the admin fiche. */
  private sync(company: Company, ws: Workspace): Workspace {
    // A service removed from the directory must never silently erase its workspace data.
    return { ...ws, tasks: ws.tasks ?? [], members: ws.members ?? [] };
  }
  private tasksFor(d: Department, idx: number, members: Member[]): WTask[] {
    const titles = templateTitles(d.name);
    const people = members.filter(m => m.status === 'active' && m.deptIds.includes(d.id));
    return titles.map((title, i) => {
      const base: WTask = { id: uid(), title, deptId: d.id, status: PATTERN[i % 4].s, due: dayISO(PATTERN[i % 4].d + (idx % 3)), assigneeId: people.length && i % 4 !== 3 ? people[i % people.length].id : undefined };
      return people.length >= 2 && i < 2 ? withActions(base, this.chain(i, people)) : base;
    });
  }
  /** Demo chains: a sequence (write, review, approve) and two parallel actions that meet in a synthesis. */
  private chain(i: number, people: Member[]): WAction[] {
    const [a, b] = people; const x = uid(), y = uid(), z = uid();
    return i === 0
      ? [{ id: x, title: 'Rassembler les chiffres', assigneeId: a.id, done: true, after: [] }, { id: y, title: 'Recueillir les avis', assigneeId: b.id, done: false, after: [] }, { id: z, title: 'Rédiger la synthèse', assigneeId: a.id, done: false, after: [x, y] }]
      : [{ id: x, title: 'Rédiger la première version', assigneeId: a.id, done: false, after: [] }, { id: y, title: 'Relire et corriger', assigneeId: b.id, done: false, after: [x] }, { id: z, title: 'Valider', assigneeId: undefined, done: false, after: [y] }];
  }
  private save(id: string, ws: Workspace) {
    if (!this.revisions.has(id)) throw new Error('Attendez le chargement de l’espace entreprise.');
    const generation = this.generation;
    const previous = this.queues.get(id) ?? Promise.resolve();
    const next = previous.then(async () => {
      if (generation !== this.generation) return;
      const revision = this.revisions.get(id);
      if (revision === undefined) return;
      const { data, error } = await this.auth.client.rpc('maat_company_preview', { operation: 'save', company_id: id, workspace: ws, expected_revision: revision });
      if (generation !== this.generation) return;
      if (error || !data) {
        this.revisions.delete(id);
        this.error.set('Enregistrement non confirmé. Rechargez l’espace pour récupérer la version du serveur.');
        return;
      }
      this.revisions.set(id, data.revision);
    }).catch(() => {
      if (generation === this.generation) {
        this.revisions.delete(id); this.error.set('Enregistrement non confirmé. Rechargez l’espace.');
      }
    });
    this.queues.set(id, next);
  }
  /** Name of the person acting, set by the company space so changes are attributed in the journal. */
  actor = '';
  update(company: Company, fn: (w: Workspace) => Workspace) {
    const s = this.workspace(company); const prev = s(); const n0 = fn(prev); const tasks = withKeys(n0.tasks);
    const entries = this.diff(prev, { ...n0, tasks });
    const next = { ...n0, tasks, log: entries.length ? [...entries, ...(n0.log ?? [])].slice(0, 300) : n0.log };
    this.save(company.id, next); s.set(next);
  }
  /** Turns the difference between two states into journal lines, so every operation is recorded without each one having to say so. */
  private diff(a: Workspace, b: Workspace): Activity[] {
    const out: Activity[] = []; const at = new Date().toISOString(); const by = this.actor || 'Quelqu’un';
    let cur = ''; const add = (text: string, key?: number, extra: { to?: (string | undefined)[]; note?: string } = {}) => { const to = (extra.to ?? []).filter((x): x is string => !!x && who(x) !== by); out.push({ id: uid(), at, by, text, key, tid: cur || undefined, ...(to.length ? { to, note: extra.note } : {}) }); };
    const who = (id?: string) => id ? (b.members.find(m => m.id === id) ?? a.members.find(m => m.id === id))?.name ?? 'un ancien membre' : 'personne';
    const draft = (t: string) => !t.trim() || t === 'Nouvelle tâche';
    const before = new Map(a.tasks.map(t => [t.id, t]));
    for (const t of b.tasks) {
      const o = before.get(t.id), q = `« ${t.title} »`; cur = t.id;
      if (!o) { if (!draft(t.title)) add(`a créé la tâche ${q}`, t.key); continue; }
      if (o.title !== t.title) { if (draft(o.title)) add(`a créé la tâche ${q}`, t.key); else add(`a renommé « ${o.title} » en ${q}`, t.key); }
      if (o.status !== t.status && !draft(t.title)) add(`a passé ${q} à « ${t.status === 'done' ? 'Terminée' : t.status === 'doing' ? 'En cours' : 'À faire'} »`, t.key);
      if (o.assigneeId !== t.assigneeId && !draft(t.title)) add(t.assigneeId ? `a confié ${q} à ${who(t.assigneeId)}` : `a retiré le responsable de ${q}`, t.key, { to: [t.assigneeId], note: `${by} vous a confié ${q}` });
      const oa = new Map(actionsOf(o).map(x => [x.id, x]));
      for (const x of actionsOf(t)) {
        const y = oa.get(x.id);
        if (!y) { if (!draft(t.title)) add(`a ajouté l’action « ${x.title} » à ${q}`, t.key, { to: [x.assigneeId], note: `${by} vous a confié l’action « ${x.title} » de ${q}` }); }
        else if (y.done !== x.done) add(x.done ? `a terminé l’action « ${x.title} » de ${q}` : `a rouvert l’action « ${x.title} » de ${q}`, t.key);
        else if (y.assigneeId !== x.assigneeId) add(`a confié l’action « ${x.title} » à ${who(x.assigneeId)}`, t.key, { to: [x.assigneeId], note: `${by} vous a confié l’action « ${x.title} » de ${q}` });
        if (isReady(t, x) && !isReady(o, x) && y && !y.done) add(`a débloqué l’action « ${x.title} » de ${q}`, t.key, { to: [x.assigneeId], note: `L’action « ${x.title} » de ${q} est prête: c’est à vous` });
      }
      const na = (t.attachments ?? []).length, oa2 = (o.attachments ?? []).length;
      if (na > oa2) add(`a ajouté ${na - oa2 > 1 ? na - oa2 + ' documents' : 'un document'} à ${q}`, t.key);
      else if (na < oa2) add(`a retiré ${oa2 - na > 1 ? oa2 - na + ' documents' : 'un document'} de ${q}`, t.key);
    }
    cur = ''; const now = new Set(b.tasks.map(t => t.id));
    for (const o of a.tasks) if (!now.has(o.id) && !draft(o.title)) add(`a supprimé la tâche « ${o.title} »`, o.key);
    const mb = new Map(a.members.map(m => [m.id, m]));
    for (const m of b.members) { const o = mb.get(m.id); if (!o) add(`a invité ${m.name || m.email}`); else if (o.role !== m.role) add(`a changé le rôle de ${m.name} en « ${ROLE_LABEL[m.role]} »`); else if (o.status !== m.status && m.status === 'active') add(`${m.name} a rejoint l’espace`); }
    const mn = new Set(b.members.map(m => m.id)); for (const o of a.members) if (!mn.has(o.id)) add(`a retiré ${o.name} de l’espace`);
    if ((b.requests?.length ?? 0) > (a.requests?.length ?? 0)) add('a envoyé une demande à Ma’at');
    return out;
  }

  stats(company: Company) {
    const w = this.workspace(company)(); const today = dayISO();
    const open = w.tasks.filter(t => t.status !== 'done');
    return { members: w.members.length, active: w.members.filter(m => m.status === 'active').length, invited: w.members.filter(m => m.status === 'invited').length, tasks: w.tasks.length, open: open.length, late: open.filter(t => t.due < today).length };
  }
  newTask(company: Company, t: Omit<WTask, 'id'>) { this.update(company, w => ({ ...w, tasks: [{ ...t, id: uid() }, ...w.tasks] })); }
  /** The service's own steps if it set some, else the common ones for its name, else three generic ones. */
  stepsFor(company: Company, deptId: string): string[] {
    const own = this.workspace(company)().templates?.[deptId]; if (own?.length) return own;
    const name = company.departments.find(d => d.id === deptId)?.name.toLowerCase() ?? ''; return DEFAULT_STEPS[name] ?? GENERIC_STEPS;
  }
  setSteps(company: Company, deptId: string, steps: string[]) { this.update(company, w => ({ ...w, templates: { ...(w.templates ?? {}), [deptId]: steps.map(x => x.trim()).filter(Boolean).slice(0, 12) } })); }
  /** A new task is owned by whoever creates it and comes with the steps of its service, one after the other. */
  createTask(company: Company, deptId: string, ownerId: string | undefined, status: WStatus = 'todo'): string {
    const id = uid(); const ids = this.stepsFor(company, deptId).map(() => uid()); const steps = this.stepsFor(company, deptId);
    const actions: WAction[] = steps.map((title, i) => ({ id: ids[i]!, title, assigneeId: ownerId, done: false, after: i ? [ids[i - 1]!] : [] }));
    this.update(company, w => ({ ...w, tasks: [withActions({ id, title: 'Nouvelle tâche', deptId, assigneeId: ownerId, status, due: dayISO(3), description: '' }, actions), ...w.tasks] }));
    return id;
  }
  removeTask(company: Company, id: string) { this.update(company, w => ({ ...w, tasks: w.tasks.filter(t => t.id !== id) })); }
  patchTask(company: Company, id: string, fn: (t: WTask) => WTask) { this.update(company, w => ({ ...w, tasks: w.tasks.map(t => t.id === id ? fn(t) : t) })); }
  addAction(company: Company, taskId: string, a: { title: string; assigneeId?: string; after?: string[] }) {
    this.patchTask(company, taskId, t => withActions(t, [...actionsOf(t), { id: uid(), title: a.title, assigneeId: a.assigneeId, done: false, after: a.after ?? [] }]));
  }
  /** Checking an action takes it out of its assignee's workflow and makes the next ones ready. */
  toggleAction(company: Company, taskId: string, actionId: string) {
    this.patchTask(company, taskId, t => withActions(t, actionsOf(t).map(a => a.id === actionId ? { ...a, done: !a.done } : a)));
  }
  assignAction(company: Company, taskId: string, actionId: string, assigneeId: string | undefined) {
    this.patchTask(company, taskId, t => withActions(t, actionsOf(t).map(a => a.id === actionId ? { ...a, assigneeId } : a)));
  }
  removeAction(company: Company, taskId: string, actionId: string) {
    this.patchTask(company, taskId, t => withActions(t, actionsOf(t).filter(a => a.id !== actionId).map(a => ({ ...a, after: a.after.filter(i => i !== actionId) }))));
  }
  setStatus(company: Company, id: string, status: WStatus) { this.update(company, w => ({ ...w, tasks: w.tasks.map(t => t.id === id ? { ...t, status } : t) })); }
  assign(company: Company, id: string, assigneeId: string | undefined) { this.update(company, w => ({ ...w, tasks: w.tasks.map(t => t.id === id ? { ...t, assigneeId } : t) })); }
  invite(company: Company, email: string, role: Role, deptIds: string[]) {
    const name = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    this.update(company, w => ({ ...w, members: [...w.members, { id: uid(), name, email: email.toLowerCase(), role, deptIds, status: 'invited' }] }));
  }
  setRole(company: Company, id: string, role: Role) { this.update(company, w => ({ ...w, members: w.members.map(m => m.id === id ? { ...m, role } : m) })); }
  toggleDept(company: Company, id: string, deptId: string) { this.update(company, w => ({ ...w, members: w.members.map(m => m.id !== id ? m : { ...m, deptIds: m.deptIds.includes(deptId) ? m.deptIds.filter(x => x !== deptId) : [...m.deptIds, deptId] }) })); }
  accept(company: Company, id: string) { this.update(company, w => ({ ...w, members: w.members.map(m => m.id === id ? { ...m, status: 'active' } : m) })); }
  /** Companies where this e-mail is an active member: such an account only ever sees its company. */
  membershipsOf(email: string): Company[] {
    const e = email.trim().toLowerCase(); if (!e) return [];
    return this.companies.companies().filter(c => this.workspace(c)().members.some(m => m.status === 'active' && m.email.toLowerCase() === e));
  }
  /** Seats in use: every member counts, including pending invitations. */
  seatsUsed(company: Company) { return this.workspace(company)().members.length; }
  /** Sends a request to Ma'at (a new service, a licence change). Simulated: it stays in this browser. */
  request(company: Company, kind: MaatRequest['kind'], text: string) { this.update(company, w => ({ ...w, requests: [{ id: uid(), kind, text, at: new Date().toISOString() }, ...(w.requests ?? [])] })); }
  /** Requests waiting for Ma'at, across every company (platform console). */
  pendingRequests(companies: Company[]) { return companies.flatMap(c => (this.workspace(c)().requests ?? []).filter(r => (r.status ?? 'pending') === 'pending').map(r => ({ company: c, request: r }))).sort((a, b) => b.request.at.localeCompare(a.request.at)); }
  answerRequest(company: Company, id: string, accept: boolean) { this.update(company, w => ({ ...w, requests: (w.requests ?? []).map(r => r.id === id ? { ...r, status: accept ? 'accepted' : 'declined' } : r) })); }
  /** Picks up services added or removed from the platform console while a space is open. */
  resync(company: Company) { const s = this.workspace(company); const next = this.sync(company, s()); this.save(company.id, next); s.set(next); }
  /** Link sent to an invited person; the token only encodes the company and the member (simulation). */
  inviteToken(company: Company, memberId: string) { return company.id + '.' + memberId; }
  /** Finds the company and the member behind an invitation link, or null when it is unknown. */
  resolveInvite(token: string): { company: Company; member: Member } | null {
    const [cid, mid] = token.split('.');
    const company = this.companies.companies().find(c => c.id === cid);
    if (!company || !mid) return null;
    const member = this.workspace(company)().members.find(m => m.id === mid);
    return member ? { company, member } : null;
  }
  /** The invited person creates their access: the invitation becomes an active membership. */
  join(company: Company, id: string, name: string) {
    this.update(company, w => {
      const me = w.members.find(m => m.id === id); const deptId = me?.deptIds[0];
      const welcome: WTask[] = me && deptId ? [{ id: uid(), title: 'Prendre en main votre espace', deptId, assigneeId: id, status: 'todo', due: dayISO() }] : [];
      return { ...w, tasks: [...welcome, ...w.tasks], members: w.members.map(m => m.id === id ? { ...m, name: name.trim() || m.name, status: 'active' } : m) };
    });
  }
  removeMember(company: Company, id: string) { this.update(company, w => ({ ...w, tasks: w.tasks.map(t => t.assigneeId === id ? { ...t, assigneeId: undefined } : t), members: w.members.filter(m => m.id !== id) })); }
}
