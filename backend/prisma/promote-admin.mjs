import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();
try {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error('Usage: npm run db:promote-admin -- user@example.com');
  const user = await prisma.user.update({ where: { email }, data: { role: UserRole.ADMIN }, select: { email: true, role: true } });
  console.log(`Granted ${user.role} access to ${user.email}.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
