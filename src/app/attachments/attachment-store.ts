import { Injectable } from '@angular/core';

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

/** Fichiers joints, stockés sur cet appareil (IndexedDB). Les métadonnées vivent dans la tâche. */
@Injectable({ providedIn: 'root' })
export class AttachmentStore {
  private db?: Promise<IDBDatabase>;
  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise<IDBDatabase>((resolve, reject) => {
      if (!globalThis.indexedDB) { reject(new Error('Stockage de fichiers indisponible sur ce navigateur.')); return; }
      const req = indexedDB.open('maat-attachments', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('files');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch(e => { this.db = undefined; throw e; });
    return this.db;
  }
  private async run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction('files', mode); const req = fn(tx.objectStore('files'));
      tx.oncomplete = () => resolve(req.result); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  }
  put(id: string, blob: Blob) { return this.run('readwrite', s => s.put(blob, id)).then(() => undefined); }
  get(id: string) { return this.run<Blob | undefined>('readonly', s => s.get(id)); }
  remove(id: string) { return this.run('readwrite', s => s.delete(id)).then(() => undefined); }
}

export type FileKind = 'pdf' | 'video' | 'image' | 'excel' | 'word' | 'outlook' | 'other';
export function kindOf(name: string, type: string): FileKind {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (type.startsWith('video/') || ['mp4', 'mov', 'webm', 'm4v'].includes(ext)) return 'video';
  if (type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return 'image';
  if (['xls', 'xlsx', 'xlsm', 'csv'].includes(ext)) return 'excel';
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return 'word';
  if (['msg', 'eml', 'pst'].includes(ext)) return 'outlook';
  return 'other';
}
export const KIND_LABEL: Record<FileKind, string> = { pdf: 'PDF', video: 'Vidéo', image: 'Image', excel: 'Excel', word: 'Word', outlook: 'Outlook', other: 'Fichier' };
export function sizeText(n: number) { return n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo'; }

export type PreviewMode = 'pdf' | 'video' | 'image' | 'sheet' | 'docx' | 'eml' | 'text';
/** Ce que l'application sait afficher elle-même ; null = téléchargement seulement (.xls, .doc, .msg…). */
export function previewMode(name: string): PreviewMode | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'pdf') return 'pdf';
  if (['mp4', 'mov', 'webm', 'm4v'].includes(ext)) return 'video';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return 'image';
  if (['xlsx', 'xlsm', 'csv'].includes(ext)) return 'sheet';
  if (ext === 'docx') return 'docx';
  if (ext === 'eml') return 'eml';
  if (['txt', 'md', 'log'].includes(ext)) return 'text';
  return null;
}
