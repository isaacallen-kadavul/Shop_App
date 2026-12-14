import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/screens/admin/admin_widgets.dart';
import 'package:flutter_application_1/services/api_client.dart';

class AdminInventoryScreen extends StatefulWidget {
  const AdminInventoryScreen({super.key, this.initialFilter = 'all'});
  final String initialFilter;

  @override
  State<AdminInventoryScreen> createState() => _AdminInventoryScreenState();
}

class _AdminInventoryScreenState extends State<AdminInventoryScreen> {
  List<Map<String, dynamic>> _items = [];
  String _filter = 'all';
  int _threshold = 10;
  String? _error;
  bool _loading = true;

  @override
  void initState() { super.initState(); _filter = widget.initialFilter; _load(); }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final response = adminMap(await context.read<ApiClient>().request('GET', '/catalog/admin/inventory', query: {'page': '1', 'limit': '100', 'stock': _filter}));
      _items = (response['items'] as List).map(adminMap).toList();
      _threshold = (response['lowStockThreshold'] as num?)?.toInt() ?? 10;
    } on ApiException catch (e) { _error = e.message; }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _adjust(Map<String, dynamic> product) async {
    final adjustment = await showDialog<_StockAdjustment>(context: context, builder: (_) => _StockAdjustmentDialog(initialQuantity: (product['stockQuantity'] as num).toInt()));
    if (adjustment == null || !mounted) return;
    try {
      await context.read<ApiClient>().request('PATCH', '/catalog/admin/products/${product['id']}/inventory', body: {'quantity': adjustment.quantity, 'reason': adjustment.reason});
      await _load();
    } on ApiException catch (e) { if (mounted) showAdminMessage(context, e.message); }
  }

  Future<void> _showHistory(Map<String, dynamic> product) async {
    await showDialog<void>(context: context, builder: (dialogContext) => AlertDialog(
      title: Text('${product['name']} · stock history'),
      content: SizedBox(width: 480, child: FutureBuilder<dynamic>(
        future: context.read<ApiClient>().request('GET', '/catalog/admin/products/${product['id']}/inventory-adjustments', query: {'page': '1', 'limit': '25'}),
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) return const SizedBox(height: 120, child: Center(child: CircularProgressIndicator()));
          if (snapshot.hasError) return const Text('Stock history could not be loaded.');
          final values = (adminMap(snapshot.data)['items'] as List).map(adminMap).toList();
          if (values.isEmpty) return const Text('No manual stock adjustments recorded yet.');
          return SizedBox(height: 320, child: ListView.separated(
            shrinkWrap: true,
            itemCount: values.length,
            separatorBuilder: (_, _) => const Divider(),
            itemBuilder: (context, index) {
              final row = values[index];
              final admin = row['admin'] as Map?;
              final change = (row['change'] as num).toInt();
              return ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('${row['previousStock']} → ${row['newStock']} units (${change > 0 ? '+' : ''}$change)'),
                subtitle: Text('${row['reason']} · ${admin?['name'] ?? 'Former administrator'}'),
                dense: true,
              );
            },
          ));
        },
      )),
      actions: [TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Close'))],
    ));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Inventory')),
    body: Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Low-stock threshold: $_threshold units', style: Theme.of(context).textTheme.bodyMedium),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            value: _filter,
            decoration: const InputDecoration(labelText: 'Show stock'),
            items: const [DropdownMenuItem(value: 'all', child: Text('All active products')), DropdownMenuItem(value: 'in_stock', child: Text('In stock')), DropdownMenuItem(value: 'low_stock', child: Text('Low stock')), DropdownMenuItem(value: 'out_of_stock', child: Text('Out of stock'))],
            onChanged: (value) { if (value != null) setState(() => _filter = value); _load(); },
          ),
        ]),
      ),
      Expanded(child: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? AdminErrorState(message: _error!, onRetry: _load)
              : _items.isEmpty
                  ? const Center(child: Text('No products match this stock filter.'))
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.separated(
                        padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                        itemCount: _items.length,
                        separatorBuilder: (_, _) => const SizedBox(height: 8),
                        itemBuilder: (context, index) {
                          final product = _items[index];
                          final category = adminMap(product['category']);
                          final stock = (product['stockQuantity'] as num).toInt();
                          final outOfStock = stock == 0;
                          final lowStock = stock > 0 && stock <= _threshold;
                          return Card(child: ListTile(
                            leading: CircleAvatar(child: Icon(outOfStock ? Icons.remove_shopping_cart_outlined : lowStock ? Icons.warning_amber_rounded : Icons.inventory_2_outlined)),
                            title: Text(product['name'] as String),
                            subtitle: Text('${category['name']} · ${outOfStock ? 'Out of stock' : lowStock ? 'Low stock' : 'In stock'}'),
                            trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                              Text('$stock units', style: const TextStyle(fontWeight: FontWeight.bold)),
                              TextButton(onPressed: () => _adjust(product), child: const Text('Adjust')),
                            ]),
                            onLongPress: () => _showHistory(product),
                            onTap: () => _showHistory(product),
                          ));
                        },
                      ),
                    )),
    ]),
  );
}

class _StockAdjustment {
  const _StockAdjustment(this.quantity, this.reason);
  final int quantity;
  final String reason;
}

class _StockAdjustmentDialog extends StatefulWidget {
  const _StockAdjustmentDialog({required this.initialQuantity});
  final int initialQuantity;
  @override
  State<_StockAdjustmentDialog> createState() => _StockAdjustmentDialogState();
}

class _StockAdjustmentDialogState extends State<_StockAdjustmentDialog> {
  late final TextEditingController _quantity = TextEditingController(text: '${widget.initialQuantity}');
  final _reason = TextEditingController();
  String? _error;

  @override
  void dispose() { _quantity.dispose(); _reason.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('Adjust stock'),
    content: Column(mainAxisSize: MainAxisSize.min, children: [
      TextField(controller: _quantity, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'New stock quantity')),
      TextField(controller: _reason, maxLength: 300, decoration: const InputDecoration(labelText: 'Reason')),
      if (_error != null) Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
    ]),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
      FilledButton(onPressed: () {
        final quantity = int.tryParse(_quantity.text.trim());
        final reason = _reason.text.trim();
        if (quantity == null || quantity < 0 || quantity > 1000000 || reason.isEmpty) {
          setState(() => _error = 'Enter a valid non-negative quantity and a reason.');
          return;
        }
        Navigator.pop(context, _StockAdjustment(quantity, reason));
      }, child: const Text('Save')),
    ],
  );
}
