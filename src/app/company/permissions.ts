import { Role } from './company-workspace.service';

/**
 * Least privilege: nothing is allowed unless a role group grants it.
 * Every screen asks `can()`, so changing who may do what happens here only.
 */
export type Permission =
  | 'task.read' | 'task.create' | 'task.edit' | 'task.check' | 'task.claim' | 'task.assign' | 'task.check.any'
  | 'member.invite' | 'member.manage' | 'service.edit' | 'service.request' | 'licence.read';

export const PERMISSION_LABEL: Record<Permission, string> = {
  'task.read': 'Voir les tâches de son périmètre',
  'task.create': 'Créer des tâches',
  'task.edit': 'Modifier les tâches et leurs actions',
  'task.check': 'Cocher ses propres actions',
  'task.claim': 'Prendre une tâche non assignée',
  'task.assign': 'Donner une tâche ou une action à quelqu’un',
  'task.check.any': 'Cocher les actions des autres',
  'member.invite': 'Inviter dans son service',
  'member.manage': 'Gérer les membres et leurs rôles',
  'service.edit': 'Créer des sous-services (dans son périmètre)',
  'service.request': 'Demander un service ou une licence à Ma’at',
  'licence.read': 'Voir la licence'
};

export const PERMISSIONS = Object.keys(PERMISSION_LABEL) as Permission[];

/** Role groups. Perimeter: admin = whole company, others = their services only. */
export const ROLE_GROUPS: Record<Role, readonly Permission[]> = {
  admin: PERMISSIONS,
  lead: ['task.read', 'task.create', 'task.edit', 'task.check', 'task.claim', 'task.assign', 'task.check.any', 'member.invite', 'service.edit'],
  member: ['task.read', 'task.create', 'task.edit', 'task.check', 'task.claim', 'task.assign'],
  reader: ['task.read']
};

export const can = (role: Role | null | undefined, p: Permission): boolean => !!role && ROLE_GROUPS[role].includes(p);

/** An action may be checked by its assignee, or by anyone allowed to assign (lead, admin). */
export const canCheckAction = (role: Role | null | undefined, meId: string, assigneeId?: string): boolean =>
  can(role, 'task.check') && (!assigneeId || assigneeId === meId || can(role, 'task.check.any'));

export const PERMISSION_GROUPS: { label: string; items: Permission[] }[] = [
  { label: 'Tâches', items: ['task.read', 'task.create', 'task.edit', 'task.check', 'task.claim', 'task.assign', 'task.check.any'] },
  { label: 'Équipe et services', items: ['member.invite', 'member.manage', 'service.edit'] },
  { label: 'Entreprise', items: ['service.request', 'licence.read'] }
];
/** Security floor set by Ma'at for every company: a company may tighten these, never loosen them. */
export const MAAT_GUARDRAILS: { title: string; text: string }[] = [
  { title: 'Moindre privilège', text: 'Chaque personne n’a accès qu’aux services où elle travaille. Aucun droit n’existe sans groupe de rôles.' },
  { title: 'Les tâches appartiennent à l’entreprise', text: 'Tout ce qui est créé dans cet espace reste dans l’entreprise, même après le départ de son auteur.' },
  { title: 'Ma’at ne lit pas votre contenu', text: 'L’équipe Ma’at gère la licence et les services, sans consulter les tâches ni les descriptions.' },
  { title: 'Journal des actions sensibles', text: 'Invitations, changements de rôle et suppressions sont tracés et visibles de l’administrateur.' }
];

/** What a person may see: their services (and sub-services), plus any task where they are named. Nothing else. */
export const canSeeTask = (m: { id: string; role: Role; deptIds: string[] }, t: { deptId: string; assigneeId?: string; actions?: { assigneeId?: string }[] }, parentOf: (deptId: string) => string | undefined): boolean =>
  m.role === 'admin' || m.deptIds.includes(t.deptId) || m.deptIds.includes(parentOf(t.deptId) ?? '') || t.assigneeId === m.id || !!t.actions?.some(a => a.assigneeId === m.id);

/**
 * When a licence ends, access closes in steps instead of all at once:
 * 30 days before: a warning · 0–14 days after: read-only for everyone ·
 * 15–30 days after: read-only and only the administrator can enter · after 30 days: locked (data kept).
 */
export type LicencePhase = 'ok' | 'soon' | 'readonly' | 'admin-only' | 'locked';
export const LICENCE_WARN_DAYS = 30, LICENCE_READONLY_DAYS = 14, LICENCE_ADMIN_ONLY_DAYS = 30;
export const licencePhase = (end: string, today: Date = new Date()): { phase: LicencePhase; daysLeft: number; daysOver: number } => {
  const t0 = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()); const [y, m, d] = end.split('-').map(Number); const diff = Math.round((Date.UTC(y!, m! - 1, d!) - t0) / 864e5);
  if (diff >= 0) return { phase: diff <= LICENCE_WARN_DAYS ? 'soon' : 'ok', daysLeft: diff, daysOver: 0 };
  const over = -diff;
  return { phase: over <= LICENCE_READONLY_DAYS ? 'readonly' : over <= LICENCE_ADMIN_ONLY_DAYS ? 'admin-only' : 'locked', daysLeft: 0, daysOver: over };
};
const WHEN_FROZEN: readonly Permission[] = ['task.read', 'licence.read', 'service.request'];
/** `can`, but nothing that changes data once the licence has ended. */
export const canUnder = (role: Role | null | undefined, p: Permission, phase: LicencePhase): boolean => can(role, p) && (phase === 'ok' || phase === 'soon' || WHEN_FROZEN.includes(p));
