import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/providers/auth_provider.dart';
import 'package:flutter_application_1/screens/admin/admin_categories_screen.dart';
import 'package:flutter_application_1/screens/admin/admin_inventory_screen.dart';
import 'package:flutter_application_1/screens/admin/admin_products_screen.dart';
import 'package:flutter_application_1/screens/admin/admin_service_areas_screen.dart';
import 'package:flutter_application_1/screens/admin/admin_staff_screen.dart';
import 'package:flutter_application_1/screens/admin/admin_widgets.dart';
import 'package:flutter_application_1/screens/commerce/commerce_screens.dart';
import 'package:flutter_application_1/services/api_client.dart';

class AdminPanelScreen extends StatefulWidget {
  const AdminPanelScreen({super.key});

  @override
  State<AdminPanelScreen> createState() => _AdminPanelScreenState();
}

class _AdminPanelScreenState extends State<AdminPanelScreen> {
  Map<String, dynamic>? _dashboard;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final role = context.read<AuthProvider>().user?.role.toString();
      final endpoint =
          role == 'BRANCH_1_STAFF' ||
              role == 'BRANCH_2_STAFF' ||
              role == 'BRANCH_ADMIN'
          ? '/admin/branch/dashboard'
          : '/admin/dashboard';
      _dashboard = adminMap(
        await context.read<ApiClient>().request('GET', endpoint),
      );
    } on ApiException catch (e) {
      _error = e.message;
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _open(Widget screen) async {
    await Navigator.push(
      context,
      MaterialPageRoute<void>(builder: (_) => screen),
    );
    if (mounted) _load();
  }

  @override
  Widget build(BuildContext context) {
    final role = context.watch<AuthProvider>().user?.role.toString();
    final branchStaff =
        role == 'BRANCH_1_STAFF' ||
        role == 'BRANCH_2_STAFF' ||
        role == 'BRANCH_ADMIN';
    if (!branchStaff && role != 'ADMIN' && role != 'SUPER_ADMIN') {
      return Scaffold(
        appBar: AppBar(title: const Text('Admin Panel')),
        body: const Center(child: Text('Administrator access is required.')),
      );
    }
    return Scaffold(
      appBar: AppBar(title: const Text('Admin Panel')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
          ? AdminErrorState(message: _error!, onRetry: _load)
          : RefreshIndicator(
              onRefresh: _load,
              child: branchStaff
                  ? _branchContent(_dashboard!)
                  : _content(_dashboard!),
            ),
    );
  }

  Widget _branchContent(Map<String, dynamic> data) {
    final metrics = <(String, String, IconData)>[
      ('Orders', '${data['totalOrders']}', Icons.receipt_long_outlined),
      (
        'Pending orders',
        '${data['pendingOrders']}',
        Icons.pending_actions_outlined,
      ),
      (
        'Inventory rows',
        '${data['totalInventoryRows']}',
        Icons.inventory_2_outlined,
      ),
      ('Low stock', '${data['lowStockProducts']}', Icons.warning_amber_rounded),
      (
        'Gross sales',
        formatMinorAsRupees(data['grossSalesMinor']),
        Icons.payments_outlined,
      ),
      (
        'Refunds',
        formatMinorAsRupees(data['refundsMinor']),
        Icons.currency_exchange,
      ),
      (
        'Net revenue',
        formatMinorAsRupees(data['netRevenueMinor']),
        Icons.trending_up,
      ),
    ];
    final recentOrders = (data['recentOrders'] as List).map(adminMap).toList();
    final width = MediaQuery.sizeOf(context).width;
    final columns = width >= 760 ? 3 : 2;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text('Branch dashboard', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 12),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: metrics.length,
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: columns,
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            childAspectRatio: 1.5,
          ),
          itemBuilder: (context, index) => _MetricCard(
            label: metrics[index].$1,
            value: metrics[index].$2,
            icon: metrics[index].$3,
          ),
        ),
        const SizedBox(height: 12),
        _ManageTile(
          icon: Icons.receipt_long_outlined,
          title: 'Branch orders',
          subtitle: 'View and update orders assigned to this branch',
          onTap: () => _open(const OrdersScreen(adminMode: true)),
        ),
        const SizedBox(height: 12),
        Text('Recent orders', style: Theme.of(context).textTheme.titleLarge),
        ...recentOrders.map((order) {
          final customer = order['customer'] as Map?;
          return Card(
            child: ListTile(
              title: Text('Order ${order['orderNumber']}'),
              subtitle: Text(
                '${customer?['name'] ?? 'Customer'} · ${order['status']} · ${order['paymentStatus']}',
              ),
              trailing: Text(formatMinorAsRupees(order['totalMinor'])),
              onTap: () => _open(
                OrderDetailScreen(
                  orderId: order['id'] as String,
                  adminMode: true,
                  initialOrder: order,
                ),
              ),
            ),
          );
        }),
      ],
    );
  }

  Widget _content(Map<String, dynamic> data) {
    final width = MediaQuery.sizeOf(context).width;
    final columns = width >= 760 ? 4 : 2;
    final metrics = <(String, String, IconData)>[
      ('Products', '${data['totalProducts']}', Icons.inventory_2_outlined),
      ('Categories', '${data['totalCategories']}', Icons.category_outlined),
      ('Customers', '${data['totalCustomers']}', Icons.people_outline),
      ('Orders', '${data['totalOrders']}', Icons.receipt_long_outlined),
      (
        'Pending orders',
        '${data['pendingOrders']}',
        Icons.pending_actions_outlined,
      ),
      (
        'Gross sales',
        formatMinorAsRupees(data['grossSalesMinor']),
        Icons.payments_outlined,
      ),
      (
        'Refunds',
        formatMinorAsRupees(data['refundsMinor']),
        Icons.currency_exchange,
      ),
      (
        'Net revenue',
        formatMinorAsRupees(data['netRevenueMinor']),
        Icons.trending_up,
      ),
    ];
    final recentOrders = (data['recentOrders'] as List).map(adminMap).toList();
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(16),
      children: [
        Text('Store overview', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 12),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: metrics.length,
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: columns,
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            childAspectRatio: width >= 760 ? 1.7 : 1.35,
          ),
          itemBuilder: (context, index) => _MetricCard(
            label: metrics[index].$1,
            value: metrics[index].$2,
            icon: metrics[index].$3,
          ),
        ),
        const SizedBox(height: 18),
        Card(
          child: ListTile(
            leading: const Icon(
              Icons.warning_amber_rounded,
              color: Colors.deepOrange,
            ),
            title: Text('${data['lowStockProducts']} low-stock products'),
            subtitle: Text(
              'Low stock is ${data['lowStockThreshold']} units or fewer; ${data['outOfStockProducts']} are out of stock.',
            ),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => _open(const AdminServiceAreasScreen()),
          ),
        ),
        const SizedBox(height: 18),
        Text('Manage store', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 8),
        _ManageTile(
          icon: Icons.inventory_2_outlined,
          title: 'Products',
          subtitle: 'Create, search, edit, and deactivate products',
          onTap: () => _open(const AdminProductsScreen()),
        ),
        _ManageTile(
          icon: Icons.badge_outlined,
          title: 'Branch staff access',
          subtitle: 'Assign existing users to a branch role',
          onTap: () => _open(const AdminStaffScreen()),
        ),
        _ManageTile(
          icon: Icons.category_outlined,
          title: 'Categories',
          subtitle: 'Create, edit, reorder, and deactivate categories',
          onTap: () => _open(const AdminCategoriesScreen()),
        ),
        _ManageTile(
          icon: Icons.warehouse_outlined,
          title: 'Master inventory',
          subtitle: 'Product master stock values',
          onTap: () => _open(const AdminInventoryScreen()),
        ),
        _ManageTile(
          icon: Icons.receipt_long_outlined,
          title: 'Orders',
          subtitle: 'Review orders, payment status, and delivery details',
          onTap: () => _open(const OrdersScreen(adminMode: true)),
        ),
        _ManageTile(
          icon: Icons.location_on_outlined,
          title: 'Stores, service areas & branch inventory',
          subtitle:
              'Configure approved delivery boundaries and store-specific stock and prices',
          onTap: () => _open(const AdminServiceAreasScreen()),
        ),
        const SizedBox(height: 18),
        Text('Recent orders', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 8),
        if (recentOrders.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(18),
              child: Text('No orders yet.'),
            ),
          )
        else
          ...recentOrders.map((order) {
            final customer = order['customer'] as Map?;
            return Card(
              child: ListTile(
                title: Text('Order ${order['orderNumber']}'),
                subtitle: Text(
                  '${customer?['name'] ?? 'Guest'} · ${order['status']} · ${order['paymentStatus']}',
                ),
                trailing: Text(formatMinorAsRupees(order['totalMinor'])),
                onTap: () => _open(
                  OrderDetailScreen(
                    orderId: order['id'] as String,
                    adminMode: true,
                    initialOrder: order,
                  ),
                ),
              ),
            );
          }),
      ],
    );
  }
}

class _MetricCard extends StatelessWidget {
  const _MetricCard({
    required this.label,
    required this.value,
    required this.icon,
  });
  final String label;
  final String value;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: Theme.of(context).colorScheme.primary),
          const Spacer(),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: Theme.of(
              context,
            ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
          ),
          Text(
            label,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ),
    ),
  );
}

class _ManageTile extends StatelessWidget {
  const _ManageTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Card(
    child: ListTile(
      leading: Icon(icon, color: Theme.of(context).colorScheme.primary),
      title: Text(title),
      subtitle: Text(subtitle),
      trailing: const Icon(Icons.chevron_right),
      onTap: onTap,
    ),
  );
}
