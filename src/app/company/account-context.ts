import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { isSimAdmin, readSimSession } from '../core/auth/simulated-auth';
import { CompanyWorkspaceService } from './company-workspace.service';

/**
 * One account, one context. An account issued by a company opens that company's space and nothing
 * else; a personal account never sees a company. Switching means signing out and signing in again.
 */
export function companyHomeOf(workspaces: CompanyWorkspaceService, email: string | null | undefined): string | null {
  const company = workspaces.membershipsOf(email ?? '')[0];
  return company ? '/entreprise/' + company.id : null;
}

/** Keeps company accounts out of the personal pages (board, projects, calendar, teams). */
export const personalContextGuard: CanActivateFn = () => {
  const user = readSimSession();
  if (!user || isSimAdmin(user)) return true;
  const home = companyHomeOf(inject(CompanyWorkspaceService), user.email);
  return home ? inject(Router).parseUrl(home) : true;
};
