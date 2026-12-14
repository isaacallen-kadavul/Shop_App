import { OrderStatus, PaymentStatus, UserRole } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/database';

const sumFor = (rows: { paymentStatus: PaymentStatus; _sum: { totalMinor: number | null } }[], status: PaymentStatus) =>
  rows.find((row) => row.paymentStatus === status)?._sum.totalMinor ?? 0;

export async function getDashboard() {
  const [totalProducts, activeProducts, totalCategories, activeCategories, totalCustomers, totalOrders, pendingOrders, revenueByPayment, lowStockProducts, outOfStockProducts, recentOrders] = await Promise.all([
    prisma.product.count(),
    prisma.product.count({ where: { active: true } }),
    prisma.category.count(),
    prisma.category.count({ where: { active: true } }),
    prisma.user.count({ where: { role: UserRole.USER } }),
    prisma.order.count(),
    prisma.order.count({ where: { status: OrderStatus.PLACED } }),
    prisma.order.groupBy({ by: ['paymentStatus'], _sum: { totalMinor: true } }),
    prisma.branchInventory.count({ where: { active: true, stockQuantity: { gt: 0, lte: env.LOW_STOCK_THRESHOLD }, product: { active: true } } }),
    prisma.branchInventory.count({ where: { active: true, stockQuantity: 0, product: { active: true } } }),
    prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      take: 8,
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
  ]);

  const paidSalesMinor = sumFor(revenueByPayment, PaymentStatus.PAID);
  const refundsMinor = sumFor(revenueByPayment, PaymentStatus.REFUNDED);
  return {
    totalProducts,
    activeProducts,
    totalCategories,
    activeCategories,
    totalCustomers,
    totalOrders,
    pendingOrders,
    lowStockThreshold: env.LOW_STOCK_THRESHOLD,
    lowStockProducts,
    outOfStockProducts,
    grossSalesMinor: paidSalesMinor + refundsMinor,
    refundsMinor,
    netRevenueMinor: paidSalesMinor,
    currency: 'INR',
    recentOrders: recentOrders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      customer: order.user,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      totalMinor: order.totalMinor,
      currency: order.currency,
      createdAt: order.createdAt.toISOString(),
    })),
  };
}

export async function getBranchDashboard(storeId: string) {
  const [totalOrders, pendingOrders, revenueByPayment, totalInventoryRows, lowStockProducts, outOfStockProducts, recentOrders] = await Promise.all([
    prisma.order.count({ where: { storeId } }),
    prisma.order.count({ where: { storeId, status: OrderStatus.PLACED } }),
    prisma.order.groupBy({ by: ['paymentStatus'], where: { storeId }, _sum: { totalMinor: true } }),
    prisma.branchInventory.count({ where: { storeId, active: true } }),
    prisma.branchInventory.count({ where: { storeId, active: true, stockQuantity: { gt: 0, lte: env.LOW_STOCK_THRESHOLD }, product: { active: true } } }),
    prisma.branchInventory.count({ where: { storeId, active: true, stockQuantity: 0, product: { active: true } } }),
    prisma.order.findMany({ where: { storeId }, orderBy: { createdAt: 'desc' }, take: 8, include: { user: { select: { id: true, name: true, email: true } } } }),
  ]);
  const paidSalesMinor = sumFor(revenueByPayment, PaymentStatus.PAID);
  const refundsMinor = sumFor(revenueByPayment, PaymentStatus.REFUNDED);
  return {
    totalOrders, pendingOrders, totalInventoryRows, lowStockProducts, outOfStockProducts,
    lowStockThreshold: env.LOW_STOCK_THRESHOLD,
    grossSalesMinor: paidSalesMinor + refundsMinor, refundsMinor, netRevenueMinor: paidSalesMinor, currency: 'INR',
    recentOrders: recentOrders.map((order) => ({
      id: order.id, orderNumber: order.orderNumber, customer: order.user, status: order.status,
      paymentMethod: order.paymentMethod, paymentStatus: order.paymentStatus,
      totalMinor: order.totalMinor, currency: order.currency, createdAt: order.createdAt.toISOString(),
    })),
  };
}
