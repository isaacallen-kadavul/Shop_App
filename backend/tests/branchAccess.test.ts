import { describe, expect, it } from 'vitest';
import { UserRole } from '@prisma/client';
import { canAccessStore, isBranchStaff, isSuperAdmin } from '../src/security/branchAccess';

const branch1 = { id: 'store-1', key: 'branch-1' };
const branch2 = { id: 'store-2', key: 'branch-2' };

describe('branch access policy', () => {
  it('allows Super Admin access to both stores', () => {
    const actor = { role: UserRole.SUPER_ADMIN, branchId: null, branchKey: null };
    expect(canAccessStore(actor, branch1)).toBe(true);
    expect(canAccessStore(actor, branch2)).toBe(true);
    expect(isSuperAdmin(actor.role)).toBe(true);
  });

  it('allows branch staff only for their assigned and role-matching branch', () => {
    const actor = { role: UserRole.BRANCH_1_STAFF, branchId: branch1.id, branchKey: branch1.key };
    expect(isBranchStaff(actor)).toBe(true);
    expect(canAccessStore(actor, branch1)).toBe(true);
    expect(canAccessStore(actor, branch2)).toBe(false);
    expect(canAccessStore({ ...actor, branchId: branch2.id }, branch2)).toBe(false);
    expect(canAccessStore({ ...actor, branchKey: branch2.key }, branch1)).toBe(false);
  });

  it('denies normal customers access to either store admin scope', () => {
    const actor = { role: UserRole.USER, branchId: null, branchKey: null };
    expect(isBranchStaff(actor)).toBe(false);
    expect(canAccessStore(actor, branch1)).toBe(false);
    expect(canAccessStore(actor, branch2)).toBe(false);
  });

  it('keeps legacy branch administrators scoped to their assigned branch', () => {
    const actor = { role: UserRole.BRANCH_ADMIN, branchId: branch2.id, branchKey: branch2.key };
    expect(isBranchStaff(actor)).toBe(true);
    expect(canAccessStore(actor, branch2)).toBe(true);
    expect(canAccessStore(actor, branch1)).toBe(false);
  });
});
