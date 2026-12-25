import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { TaskService } from '../services/task.service';
import { taskKey } from '../models/task-utils';

export const COMMENTS_STORE = 'maat_task_comments';
const INBOX_STORE = 'maat_collab_inbox_v2';
const GUESTS_STORE = 'maat_collab_guests_v2';
const NAME_STORE = 'maat_local_name';

export interface Member { id: string; name: string; first: string; role: string; simulated: boolean }
export interface Activity { id: string; kind: 'mention' | 'assign' | 'reply'; taskId: string; taskTitle: string; from: string; text: string; at: number; read: boolean }
export interface Segment { text: string; mention: boolean }

const TEAM: Member[] = [
  // Real team roster is loaded by the collaboration service; do not seed fictional members here.
];
const REPLIES = [
  'Bien reçu, je regarde ça cet après-midi.',
  'Noté, je m’en occupe.',
  'Merci pour l’info, je reviens vers vous demain.',
  'D’accord, je prépare le nécessaire.',
];
const ASKS = ['peux-tu confirmer la date prévue ?', 'le client a relancé, on fait le point ?', 'j’ai joint le bon de commande, tu peux valider ?'];

/** Collaboration simulée : membres, mentions, réponses et boîte d'activité, 100 % locales. */
@Injectable({ providedIn: 'root' })
export class CollabService {
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  /** Incrémenté quand un commentaire est ajouté en arrière-plan (réponse simulée). */
  readonly tick = signal(0);
  readonly localName = signal<string>(this.read<string>(NAME_STORE, ''));
  readonly guests = signal<Member[]>(this.read<Member[]>(GUESTS_STORE, []).filter(g => g && typeof g.id === 'string' && typeof g.name === 'string'));
  readonly me = computed<Member>(() => {
    const raw = this.auth.displayName(); const name = this.localName() || (raw && raw !== 'Espace local' ? raw : 'Moi');
    return { id: 'me', name, first: name.split(/\s+/)[0], role: 'Vous', simulated: false };
  });
  readonly members = computed<Member[]>(() => [this.me(), ...TEAM, ...this.guests()]);
  readonly activities = signal<Activity[]>(this.readInbox());
  readonly unread = computed(() => this.activities().filter(a => !a.read).length);

  member(id: string | undefined | null): Member | undefined { return id ? this.members().find(m => m.id === id) : undefined; }
  initials(name: string) { return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]!.toUpperCase()).join(''); }

  /** Découpe un texte en segments pour surligner les @mentions de membres connus. */
  segments(text: string): Segment[] {
    const firsts = new Set(this.members().map(m => m.first.toLocaleLowerCase('fr')));
    const out: Segment[] = []; let last = 0;
    for (const m of text.matchAll(/@([\p{L}-]+)/gu)) {
      if (!firsts.has(m[1]!.toLocaleLowerCase('fr'))) continue;
      if (m.index! > last) out.push({ text: text.slice(last, m.index), mention: false });
      out.push({ text: m[0], mention: true }); last = m.index! + m[0].length;
    }
    if (last < text.length) out.push({ text: text.slice(last), mention: false });
    return out;
  }
  mentioned(text: string): Member[] {
    return this.segments(text).filter(s => s.mention).map(s => this.members().find(m => m.first.toLocaleLowerCase('fr') === s.text.slice(1).toLocaleLowerCase('fr'))!).filter((m, i, a) => m && m.id !== 'me' && a.indexOf(m) === i);
  }

  /** Appelé après un commentaire : les membres simulés mentionnés répondent. */
  afterComment(task: { id: string; title: string; key?: number }, text: string) {
    for (const m of this.mentioned(text)) this.reply(task, m, REPLIES[(text.length + m.first.length) % REPLIES.length]!, 2200);
  }
  afterAssign(task: { id: string; title: string; key?: number }, memberId: string | undefined) {
    const m = this.member(memberId);
    if (!m || m.id === 'me') return;
    this.toast.success(`Tâche assignée à ${m.first}.`);
    setTimeout(() => this.log({ kind: 'assign', taskId: task.id, taskTitle: task.title, from: m.name, text: 'a pris la tâche en charge.' }, `${m.first} a pris en charge ${taskKey(task) || 'la tâche'}.`), 1800);
  }
  /** Fait arriver une mention entrante pour tester l'interface. */
  simulateIncoming() {
    if (!TEAM.length) return;
    const t = this.injector.get(TaskService).activeTasks().find(x => x.status !== 'done');
    if (!t) { this.toast.success('Créez une tâche pour simuler une activité.'); return; }
    const m = TEAM[this.activities().length % TEAM.length]!;
    this.reply(t, m, `@${this.me().first} ${ASKS[this.activities().length % ASKS.length]}`, 0);
  }
  setLocalName(name: string) { const v = name.trim().slice(0, 60); this.localName.set(v); this.write(NAME_STORE, v); }
  /** Invite un membre simulé (aucun email n'est envoyé). */
  invite(name: string, role: string) {
    const n = name.trim().slice(0, 60); if (!n) return false;
    if (this.members().some(m => m.name.toLocaleLowerCase('fr') === n.toLocaleLowerCase('fr'))) return false;
    const g: Member = { id: 'g-' + crypto.randomUUID().slice(0, 8), name: n, first: n.split(/\s+/)[0]!, role: role.trim().slice(0, 60) || 'Membre', simulated: true };
    this.guests.set([...this.guests(), g]); this.write(GUESTS_STORE, this.guests());
    this.toast.success(`${g.first} a rejoint l’équipe.`); return true;
  }
  removeGuest(id: string) { this.guests.set(this.guests().filter(g => g.id !== id)); this.write(GUESTS_STORE, this.guests()); }
  markAllRead() { this.save(this.activities().map(a => ({ ...a, read: true }))); }
  markRead(id: string) { this.save(this.activities().map(a => a.id === id ? { ...a, read: true } : a)); }

  private reply(task: { id: string; title: string; key?: number }, m: Member, body: string, delay: number) {
    setTimeout(() => {
      const comment = { id: crypto.randomUUID(), author: m.name, text: body.startsWith('@') ? body : `@${this.me().first} ${body}`, at: Date.now(), reactions: [] as string[] };
      try { const all = JSON.parse(localStorage.getItem(COMMENTS_STORE) ?? '{}') as Record<string, unknown[]>; all[task.id] = [comment, ...(all[task.id] ?? [])]; localStorage.setItem(COMMENTS_STORE, JSON.stringify(all)); } catch { /* stockage indisponible */ }
      this.tick.update(n => n + 1);
      this.log({ kind: body.startsWith('@') ? 'mention' : 'reply', taskId: task.id, taskTitle: task.title, from: m.name, text: comment.text }, `${m.first} vous a répondu sur ${taskKey(task) || 'une tâche'}.`);
    }, delay);
  }
  private log(a: Omit<Activity, 'id' | 'at' | 'read'>, message: string) {
    this.save([{ ...a, id: crypto.randomUUID(), at: Date.now(), read: false }, ...this.activities()].slice(0, 50));
    this.toast.success(message);
  }
  private save(list: Activity[]) { this.activities.set(list); try { localStorage.setItem(INBOX_STORE, JSON.stringify(list)); } catch { /* ignoré */ } }
  private read<T>(key: string, fallback: T): T { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v) as T; } catch { return fallback; } }
  private write(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignoré */ } }
  private readInbox(): Activity[] {
    try { const v = JSON.parse(localStorage.getItem(INBOX_STORE) ?? '[]'); return Array.isArray(v) ? v.filter(a => a && typeof a.id === 'string' && typeof a.taskId === 'string') : []; } catch { return []; }
  }
}
