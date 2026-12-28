import { Task } from './index';

export function dayKey(value: Date): string {
  return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-');
}
export function isOverdue(task: Task, today = new Date()): boolean {
  return task.status !== 'done' && !!task.dueDate && dayKey(task.dueDate) < dayKey(today);
}
export function taskKey(task: Pick<Task, 'key' | 'keyPrefix'>): string { return task.key ? `${task.keyPrefix || 'MAAT'}-${task.key}` : ''; }
export function normalizeTasks(value: unknown): Task[] {
  if (!Array.isArray(value) || value.length > 10000) throw new Error('Maximum 10 000 tâches par sauvegarde.');
  const ids = new Set<string>();
  return value.map((t: any, index) => {
    if (!t || typeof t.id !== 'string' || !t.id || ids.has(t.id)) throw new Error('Identifiant manquant ou dupliqué.');
    ids.add(t.id);
    if (typeof t.title !== 'string' || !t.title.trim() || t.title.length > 200) throw new Error('Titre invalide (1 à 200 caractères).');
    if (!['todo', 'in-progress', 'done'].includes(t.status)) throw new Error('Statut invalide.');
    const date = (raw: unknown): Date | undefined => {
      if (raw == null || raw === '') return undefined;
      if (!(typeof raw === 'string' || raw instanceof Date)) throw new Error('Date invalide.');
      const result = new Date(raw);
      if (!Number.isFinite(result.getTime())) throw new Error('Date invalide.');
      return result;
    };
    if (t.subTasks !== undefined && !Array.isArray(t.subTasks)) throw new Error('Sous-tâches invalides.');
    if (t.tags !== undefined && (!Array.isArray(t.tags) || !t.tags.every((tag: unknown) => typeof tag === 'string'))) throw new Error('Tags invalides.');
    return {
      id: t.id, title: t.title.trim(), description: typeof t.description === 'string' ? t.description.slice(0, 10000) : '',
      status: t.status, priority: ['low', 'medium', 'high'].includes(t.priority) ? t.priority : 'medium',
      createdAt: date(t.createdAt) ?? new Date(), dueDate: date(t.dueDate), startDate: date(t.startDate),
      userId: typeof t.userId === 'string' ? t.userId : 'default',
      goalId: typeof t.goalId === 'string' ? t.goalId : undefined,
      projectId: typeof t.projectId === 'string' ? t.projectId : undefined,
      order: Number.isFinite(t.order) ? t.order : index, archived: t.archived === true,
      attachments: Array.isArray(t.attachments) ? t.attachments.filter((a: any) => a && typeof a.id === 'string' && typeof a.name === 'string' && Number.isFinite(a.size) && a.size >= 0 && typeof a.type === 'string').slice(0, 100).map((a: any) => ({ id: a.id.slice(0, 100), name: a.name.slice(0, 255), size: a.size, type: a.type.slice(0, 120), addedAt: Number.isFinite(a.addedAt) ? a.addedAt : Date.now() })) : undefined,
        comments: Array.isArray(t.comments) ? t.comments.filter((c: any) => c && typeof c.id === 'string' && typeof c.text === 'string' && typeof c.author === 'string').slice(0, 500).map((c: any) => ({
          id: c.id.slice(0, 100), authorId: typeof c.authorId === 'string' ? c.authorId.slice(0, 100) : '',
          author: c.author.slice(0, 120), text: c.text.slice(0, 4000), at: Number.isFinite(c.at) ? c.at : 0,
          reactions: Object.fromEntries(Object.entries(c.reactions && typeof c.reactions === 'object' ? c.reactions : {}).filter(([k, v]) => ['👍','✅','🎉','👀'].includes(k) && Array.isArray(v)).map(([k,v]) => [k,(v as unknown[]).filter(x => typeof x === 'string').slice(0, 1000)]))
        })) : undefined,
      key: Number.isSafeInteger(t.key) && t.key > 0 ? t.key : undefined,
      keyPrefix: typeof t.keyPrefix === 'string' ? t.keyPrefix.slice(0, 20) : undefined,
      assigneeId: typeof t.assigneeId === 'string' ? t.assigneeId.slice(0, 100) : undefined,
      tags: [...new Set<string>((t.tags ?? []).map((tag: string) => tag.trim().slice(0, 30)).filter(Boolean))].slice(0, 10),
      subTasks: (t.subTasks ?? []).map((sub: any) => {
        if (!sub || typeof sub.id !== 'string' || typeof sub.title !== 'string' || !sub.title.trim()) throw new Error('Sous-tâche invalide.');
        return { id: sub.id, title: sub.title.trim().slice(0, 200), completed: sub.completed === true, description: typeof sub.description === 'string' ? sub.description.slice(0, 2000) : undefined, assignee: typeof sub.assignee === 'string' ? sub.assignee.slice(0, 120) : undefined, parentId: typeof sub.parentId === 'string' ? sub.parentId.slice(0, 100) : undefined };
      })
    };
  });
}
export function moveTask(tasks: Task[], id: string, status: Task['status'], index: number): Task[] {
  const moved = tasks.find(t => t.id === id);
  if (!moved || moved.archived) return tasks;
  const column = tasks.filter(t => t.id !== id && t.status === status && !t.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  column.splice(Math.max(0, Math.min(index, column.length)), 0, { ...moved, status });
  return [...tasks.filter(t => t.id !== id && (t.status !== status || t.archived)), ...column.map((t, order) => ({ ...t, order }))];
}
