import { UserRole } from '@prisma/client';

export type BranchActor = {
  role: UserRole;
  branchId: string | null;
  branchKey: string | null;
};

export function isSuperAdmin(role: UserRole) {
  return role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN;
}

export function expectedBranchKey(role: UserRole) {
  if (role === UserRole.BRANCH_1_STAFF) return 'branch-1';
  if (role === UserRole.BRANCH_2_STAFF) return 'branch-2';
  return null;
}

export function canAccessStore(actor: BranchActor, target: { id: string; key: string }) {
  if (isSuperAdmin(actor.role)) return true;
  const expected = expectedBranchKey(actor.role)
    ?? (actor.role === UserRole.BRANCH_ADMIN && ['branch-1', 'branch-2'].includes(actor.branchKey ?? '') ? actor.branchKey : null);
  return expected !== null && actor.branchId === target.id && actor.branchKey === target.key && target.key === expected;
}

export function isBranchStaff(actor: BranchActor) {
  const expected = expectedBranchKey(actor.role)
    ?? (actor.role === UserRole.BRANCH_ADMIN && ['branch-1', 'branch-2'].includes(actor.branchKey ?? '') ? actor.branchKey : null);
  return expected !== null && actor.branchId !== null && actor.branchKey === expected;
}
