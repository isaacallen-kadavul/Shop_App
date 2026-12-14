import { app } from './app';
import { env } from './config/env';
import { prisma } from './config/database';
import { expireAbandonedOnlinePayments, processPendingRazorpayRefunds } from './services/commerce';

const server = app.listen(env.PORT, '0.0.0.0', () => console.log(`FreshCart API listening on port ${env.PORT}`));
let maintenanceRunning = false;
const maintenanceTimer = setInterval(async () => {
  if (maintenanceRunning) return;
  maintenanceRunning = true;
  try {
    await expireAbandonedOnlinePayments();
    await processPendingRazorpayRefunds();
  } catch (error) {
    console.error('Payment maintenance run failed', error instanceof Error ? error.message : 'unknown error');
  } finally {
    maintenanceRunning = false;
  }
}, 60_000);
maintenanceTimer.unref();
const shutdown = async () => {
  clearInterval(maintenanceTimer);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
