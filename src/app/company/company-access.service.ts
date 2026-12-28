import { inject, Injectable } from '@angular/core';
import { AuthService } from '../services/auth.service';
import { Department } from '../admin/company.service';
import { Role, WTask } from './company-workspace.service';

export interface CompanyAccessMember { id: string; email: string; role: Role; deptIds: string[]; status: 'active' | 'invited'; expiresAt?: string; }
export interface CompanyAccess { id: string; name: string; }
export interface CompanySpace { name: string; role: Role; memberId: string; canWrite: boolean; tasks: WTask[]; departments: Department[]; }

@Injectable({ providedIn: 'root' })
export class CompanyAccessService {
  private readonly auth = inject(AuthService);
  private async rpc<T>(operation: string, companyId: string | null = null, payload: object = {}): Promise<T> {
    const { data, error } = await this.auth.client.rpc('maat_company_members', { operation, company_id: companyId, payload });
    if (error) throw new Error(error.code === '23505' ? 'Cette adresse est déjà invitée ou membre.' : error.code === '42501' ? 'Accès refusé.' : 'Opération impossible. Vérifiez les droits, la licence et les données.');
    return data as T;
  }
  mine() { return this.rpc<CompanyAccess[]>('mine'); }
  list(id: string) { return this.rpc<CompanyAccessMember[]>('list', id); }
  invite(id: string, email: string, role: Role, deptIds: string[]) {
    return this.rpc<{ id: string; token: string }>('invite', id, { email, role, deptIds });
  }
  update(id: string, member: CompanyAccessMember) { return this.rpc('update', id, member); }
  remove(id: string, memberId: string) { return this.rpc('remove', id, { id: memberId }); }
  accept(token: string) { return this.rpc<{ companyId: string }>('accept', null, { token }); }
  async deliver(companyId: string, id: string, token: string) {
    const { data, error } = await this.auth.client.functions.invoke('send-company-invitation', { body: { companyId, id, token, origin: location.origin } });
    return !error && data?.sent === true;
  }
  async space(companyId: string): Promise<CompanySpace> {
    const { data, error } = await this.auth.client.rpc('maat_company_space', { company_id: companyId });
    if (error || !data) throw new Error('Espace inaccessible. Vérifiez votre invitation et la licence.');
    return data as CompanySpace;
  }
  async status(companyId: string, taskId: string, status: string) {
    const { error } = await this.auth.client.rpc('maat_company_task_status', { company_id: companyId, task_id: taskId, new_status: status });
    if (error) throw new Error('Modification refusée. Vérifiez votre rôle et la licence.');
  }
  async createTask(companyId: string, deptId: string, title: string, due: string) {
    const { error } = await this.auth.client.rpc('maat_company_create_task', { company_id: companyId, dept_id: deptId, title, due_date: due });
    if (error) throw new Error('Création refusée. Vérifiez votre service et la licence.');
  }
}
