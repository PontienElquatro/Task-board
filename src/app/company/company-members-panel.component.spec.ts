import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CompanyAccessService } from './company-access.service';
import { CompanyMembersPanelComponent } from './company-members-panel.component';

describe('Company member access',()=>{
  const api={
    list:vi.fn(), invite:vi.fn(), deliver:vi.fn(), update:vi.fn(), remove:vi.fn()
  };
  beforeEach(()=>{
    vi.resetAllMocks();
    api.list.mockResolvedValue([]);
    api.invite.mockResolvedValue({id:'id',token:'a'.repeat(64)});
    api.deliver.mockResolvedValue(false);
    TestBed.configureTestingModule({imports:[CompanyMembersPanelComponent],providers:[{provide:CompanyAccessService,useValue:api}]});
  });
  it('keeps the secure link when delivery is not confirmed',async()=>{
    const f=TestBed.createComponent(CompanyMembersPanelComponent);
    f.componentRef.setInput('companyId','company'); f.detectChanges(); await f.whenStable();
    f.componentInstance.email='user@example.com'; f.componentInstance.selected=['dept'];
    f.componentInstance.invite();
    await vi.waitFor(()=>expect(f.componentInstance.message()).toContain('non confirmé'));
    expect(api.invite).toHaveBeenCalledWith('company','user@example.com','member',['dept']);
    expect(f.componentInstance.link()).toContain('/invitation/'+'a'.repeat(64));
  });
  it('reports rejected invitations without claiming delivery',async()=>{
    api.invite.mockRejectedValue(new Error('Accès refusé.'));
    const f=TestBed.createComponent(CompanyMembersPanelComponent);
    f.componentRef.setInput('companyId','company'); f.detectChanges(); await f.whenStable();
    f.componentInstance.email='user@example.com'; f.componentInstance.selected=['dept'];
    f.componentInstance.invite();
    await vi.waitFor(()=>expect(f.componentInstance.error()).toBe('Accès refusé.'));
    expect(api.deliver).not.toHaveBeenCalled(); expect(f.componentInstance.link()).toBe('');
  });
});
