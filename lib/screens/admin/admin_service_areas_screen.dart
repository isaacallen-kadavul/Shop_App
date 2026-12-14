import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/services/api_client.dart';
import 'package:flutter_application_1/screens/admin/admin_widgets.dart';
import 'package:flutter_application_1/screens/admin/admin_zone_map_editor_screen.dart';

class AdminServiceAreasScreen extends StatefulWidget {
  const AdminServiceAreasScreen({super.key});
  @override
  State<AdminServiceAreasScreen> createState() =>
      _AdminServiceAreasScreenState();
}

class _AdminServiceAreasScreenState extends State<AdminServiceAreasScreen> {
  List<Map<String, dynamic>> _stores = [];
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
      final values =
          await context.read<ApiClient>().request('GET', '/admin/service-areas')
              as List;
      _stores = values
          .map((value) => Map<String, dynamic>.from(value as Map))
          .toList();
    } on ApiException catch (error) {
      _error = error.message;
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _createStore() async {
    final name = TextEditingController();
    var key = 'branch-1';
    final valid = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Add store'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: name,
              decoration: const InputDecoration(
                labelText: 'Internal store name',
              ),
            ),
            StatefulBuilder(
              builder: (context, updateDialog) =>
                  DropdownButtonFormField<String>(
                    initialValue: key,
                    decoration: const InputDecoration(labelText: 'Branch'),
                    items: const [
                      DropdownMenuItem(
                        value: 'branch-1',
                        child: Text('Branch 1'),
                      ),
                      DropdownMenuItem(
                        value: 'branch-2',
                        child: Text('Branch 2'),
                      ),
                    ],
                    onChanged: (value) {
                      if (value != null) updateDialog(() => key = value);
                    },
                  ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Create'),
          ),
        ],
      ),
    );
    if (valid != true || !mounted) return;
    try {
      await context.read<ApiClient>().request(
        'POST',
        '/admin/stores',
        body: {'name': name.text.trim(), 'key': key},
      );
      await _load();
    } on ApiException catch (error) {
      if (mounted) _notice(error.message);
    }
  }

  Future<void> _editZone(Map<String, dynamic> store) async {
    final zones = (store['zones'] as List? ?? [])
        .map((value) => Map<String, dynamic>.from(value as Map))
        .toList();
    final zone = zones.isEmpty ? null : zones.first;
    final versions = (zone?['versions'] as List? ?? [])
        .map((value) => Map<String, dynamic>.from(value as Map))
        .toList();
    final latestDraft = versions
        .where((v) => v['status'] == 'DRAFT')
        .firstOrNull;
    final polygon = latestDraft?['polygon'] ?? zone?['polygon'];
    final saved = await Navigator.push<bool>(
      context,
      MaterialPageRoute<bool>(
        builder: (_) => AdminZoneMapEditorScreen(
          storeId: store['id'] as String,
          storeName: store['name'] as String,
          zoneName: zone?['name']?.toString() ?? 'Primary service area',
          latitude: (store['latitude'] as num?)?.toDouble(),
          longitude: (store['longitude'] as num?)?.toDouble(),
          initialPolygon: polygon is Map
              ? Map<String, dynamic>.from(polygon)
              : null,
        ),
      ),
    );
    if (saved == true && mounted) await _load();
  }

  Future<void> _publish(
    Map<String, dynamic> store,
    Map<String, dynamic> zone,
    bool enabled,
  ) async {
    try {
      await context.read<ApiClient>().request(
        'PATCH',
        '/admin/service-areas/${zone['id']}/publish',
        body: {'enabled': enabled},
      );
      await _load();
    } on ApiException catch (error) {
      if (mounted) _notice(error.message);
    }
  }

  Future<void> _publishDraft(String versionId) async {
    try {
      await context.read<ApiClient>().request(
        'PATCH',
        '/admin/service-area-versions/$versionId/publish',
        body: const {},
      );
      await _load();
    } on ApiException catch (error) {
      if (mounted) _notice(error.message);
    }
  }

  Future<void> _openInventory(Map<String, dynamic> store) async {
    await Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => AdminBranchInventoryScreen(
          storeId: store['id'] as String,
          storeName: store['name'] as String,
        ),
      ),
    );
  }

  void _notice(String message) => ScaffoldMessenger.of(
    context,
  ).showSnackBar(SnackBar(content: Text(message)));

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Stores & service areas'),
      actions: [
        IconButton(
          onPressed: _createStore,
          icon: const Icon(Icons.add_business_outlined),
          tooltip: 'Add store',
        ),
      ],
    ),
    body: _loading
        ? const Center(child: CircularProgressIndicator())
        : _error != null
        ? AdminErrorState(message: _error!, onRetry: _load)
        : RefreshIndicator(
            onRefresh: _load,
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                const Card(
                  child: Padding(
                    padding: EdgeInsets.all(14),
                    child: Text(
                      'Public shopping stays locked until a real, owner-approved boundary is saved and published. Use approved store pins and vertices only.',
                    ),
                  ),
                ),
                if (_stores.isEmpty)
                  const Padding(
                    padding: EdgeInsets.all(32),
                    child: Text(
                      'No stores configured. Add the store records in Admin first.',
                      textAlign: TextAlign.center,
                    ),
                  ),
                ..._stores.map((store) {
                  final zones = (store['zones'] as List? ?? [])
                      .map((z) => Map<String, dynamic>.from(z as Map))
                      .toList();
                  return Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            store['name']?.toString() ?? 'Store',
                            style: Theme.of(context).textTheme.titleLarge,
                          ),
                          Text(
                            'Store key: ${store['key']} · ${store['enabled'] == true ? 'Enabled' : 'Disabled'}',
                          ),
                          Text(
                            store['latitude'] == null
                                ? 'Owner-approved store pin not set'
                                : 'Pin: ${store['latitude']}, ${store['longitude']}',
                          ),
                          const SizedBox(height: 8),
                          if (zones.isEmpty)
                            const Text('No approved boundary yet.'),
                          ...zones.map(
                            (zone) => SwitchListTile(
                              contentPadding: EdgeInsets.zero,
                              title: Text(
                                zone['name']?.toString() ?? 'Service boundary',
                              ),
                              subtitle: Text(
                                zone['enabled'] == true
                                    ? 'Published · v${zone['boundaryVersion']}'
                                    : 'Unpublished',
                              ),
                              value: zone['enabled'] == true,
                              onChanged: zone['enabled'] == true
                                  ? (value) {
                                      if (!value) _publish(store, zone, false);
                                    }
                                  : null,
                            ),
                          ),
                          ...zones.expand(
                            (zone) => (zone['versions'] as List? ?? []).map((
                              value,
                            ) {
                              final version = Map<String, dynamic>.from(
                                value as Map,
                              );
                              return ListTile(
                                dense: true,
                                leading: Icon(
                                  version['status'] == 'PUBLISHED'
                                      ? Icons.verified_outlined
                                      : Icons.history,
                                ),
                                title: Text(
                                  'Boundary v${version['version']} · ${version['status']}',
                                ),
                                trailing: version['status'] == 'DRAFT'
                                    ? FilledButton.tonal(
                                        onPressed: () => _publishDraft(
                                          version['id'] as String,
                                        ),
                                        child: const Text('Publish'),
                                      )
                                    : null,
                              );
                            }),
                          ),
                          Wrap(
                            spacing: 8,
                            children: [
                              OutlinedButton.icon(
                                onPressed: () => _editZone(store),
                                icon: const Icon(Icons.map_outlined),
                                label: Text(
                                  zones.isEmpty
                                      ? 'Add boundary'
                                      : 'Edit boundary',
                                ),
                              ),
                              OutlinedButton.icon(
                                onPressed: () => _openInventory(store),
                                icon: const Icon(Icons.inventory_2_outlined),
                                label: const Text('Branch inventory'),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  );
                }),
              ],
            ),
          ),
  );
}

class AdminBranchInventoryScreen extends StatefulWidget {
  const AdminBranchInventoryScreen({
    super.key,
    required this.storeId,
    required this.storeName,
  });
  final String storeId;
  final String storeName;
  @override
  State<AdminBranchInventoryScreen> createState() =>
      _AdminBranchInventoryScreenState();
}

class _AdminBranchInventoryScreenState
    extends State<AdminBranchInventoryScreen> {
  List<Map<String, dynamic>> _items = [];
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
      final rows =
          await context.read<ApiClient>().request(
                'GET',
                '/admin/stores/${widget.storeId}/inventory',
              )
              as List;
      _items = rows
          .map((row) => Map<String, dynamic>.from(row as Map))
          .toList();
    } on ApiException catch (error) {
      _error = error.message;
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _edit(Map<String, dynamic> row) async {
    final inventory = row['inventory'] == null
        ? <String, dynamic>{}
        : Map<String, dynamic>.from(row['inventory'] as Map);
    final quantity = TextEditingController(
      text: '${inventory['stockQuantity'] ?? 0}',
    );
    final override = TextEditingController(
      text: inventory['priceMinorOverride'] == null
          ? ''
          : ((inventory['priceMinorOverride'] as num) / 100).toStringAsFixed(2),
    );
    final reason = TextEditingController(text: 'Admin inventory update');
    bool active = inventory['active'] != false;
    final save = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, update) => AlertDialog(
          title: Text(row['name']?.toString() ?? 'Product'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: quantity,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Stock quantity',
                  ),
                ),
                TextField(
                  controller: override,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  decoration: const InputDecoration(
                    labelText: 'Store price override (₹, optional)',
                  ),
                ),
                TextField(
                  controller: reason,
                  decoration: const InputDecoration(
                    labelText: 'Adjustment reason',
                  ),
                ),
                SwitchListTile(
                  title: const Text('Available in this store'),
                  value: active,
                  onChanged: (value) => update(() => active = value),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialogContext, true),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    if (save != true || !mounted) return;
    final stock = int.tryParse(quantity.text);
    final price = override.text.trim().isEmpty
        ? null
        : double.tryParse(override.text.trim());
    if (stock == null ||
        stock < 0 ||
        (override.text.trim().isNotEmpty && (price == null || price < 0))) {
      _notice('Enter a valid non-negative quantity and price.');
      return;
    }
    try {
      await context.read<ApiClient>().request(
        'PATCH',
        '/admin/stores/${widget.storeId}/inventory/${row['productId']}',
        body: {
          'quantity': stock,
          'priceMinorOverride': price == null ? null : (price * 100).round(),
          'active': active,
          'reason': reason.text.trim(),
        },
      );
      await _load();
    } on ApiException catch (error) {
      if (mounted) _notice(error.message);
    }
  }

  void _notice(String text) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text('Inventory · ${widget.storeName}')),
    body: _loading
        ? const Center(child: CircularProgressIndicator())
        : _error != null
        ? AdminErrorState(message: _error!, onRetry: _load)
        : RefreshIndicator(
            onRefresh: _load,
            child: ListView(
              padding: const EdgeInsets.all(12),
              children: [
                Builder(
                  builder: (context) {
                    final lowStock = _items.where((row) {
                      final inventory = row['inventory'];
                      final stock = inventory is Map
                          ? (inventory['stockQuantity'] as num?)?.toInt()
                          : null;
                      return inventory is Map &&
                          inventory['active'] == true &&
                          stock != null &&
                          stock > 0 &&
                          stock <= 10;
                    }).length;
                    return Card(
                      child: ListTile(
                        leading: const Icon(
                          Icons.warning_amber_rounded,
                          color: Colors.deepOrange,
                        ),
                        title: Text('$lowStock low-stock products'),
                        subtitle: const Text(
                          'Low stock is 10 units or fewer. Out-of-stock products remain unavailable.',
                        ),
                      ),
                    );
                  },
                ),
                ..._items.map((row) {
                  final inventory = row['inventory'] == null
                      ? null
                      : Map<String, dynamic>.from(row['inventory'] as Map);
                  final qty = inventory?['stockQuantity'];
                  return Card(
                    child: ListTile(
                      leading: const Icon(Icons.inventory_2_outlined),
                      title: Text(row['name']?.toString() ?? ''),
                      subtitle: Text(
                        '${row['category']} · ${inventory == null ? 'Not assigned' : '${qty ?? 0} units · ${inventory['active'] == true ? 'Available' : 'Unavailable'}'}',
                      ),
                      trailing: const Icon(Icons.edit_outlined),
                      onTap: () => _edit(row),
                    ),
                  );
                }),
              ],
            ),
          ),
  );
}
