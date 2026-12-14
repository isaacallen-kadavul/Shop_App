import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/screens/admin/admin_widgets.dart';
import 'package:flutter_application_1/services/api_client.dart';

class AdminProductsScreen extends StatefulWidget {
  const AdminProductsScreen({super.key});

  @override
  State<AdminProductsScreen> createState() => _AdminProductsScreenState();
}

class _AdminProductsScreenState extends State<AdminProductsScreen> {
  final _search = TextEditingController();
  List<Map<String, dynamic>> _items = [];
  String _activeFilter = 'all';
  String _stockFilter = 'all';
  String? _error;
  bool _loading = true;
  int _page = 1;
  int _total = 0;

  @override
  void initState() { super.initState(); _load(); }
  @override
  void dispose() { _search.dispose(); super.dispose(); }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final response = adminMap(await context.read<ApiClient>().request(
        'GET', '/catalog/admin/products',
        query: {
          'page': '$_page', 'limit': '100', 'active': _activeFilter,
          'stock': _stockFilter, if (_search.text.trim().isNotEmpty) 'search': _search.text.trim(),
        },
      ));
      _items = (response['items'] as List).map(adminMap).toList();
      _total = (response['total'] as num).toInt();
    } on ApiException catch (e) { _error = e.message; }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _openForm([Map<String, dynamic>? product]) async {
    final saved = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => AdminProductFormScreen(product: product)));
    if (saved == true && mounted) await _load();
  }

  Future<void> _deactivate(Map<String, dynamic> product) async {
    final confirmed = await showDialog<bool>(context: context, builder: (context) => AlertDialog(
      title: const Text('Deactivate product?'),
      content: Text('${product['name']} will disappear from the customer catalog. Order history will remain.'),
      actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Deactivate'))],
    ));
    if (confirmed != true || !mounted) return;
    try {
      await context.read<ApiClient>().request('DELETE', '/catalog/admin/products/${product['id']}');
      await _load();
    } on ApiException catch (e) { if (mounted) showAdminMessage(context, e.message); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Products')),
    floatingActionButton: FloatingActionButton.extended(onPressed: () => _openForm(), icon: const Icon(Icons.add), label: const Text('Add product')),
    body: Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
        child: Column(children: [
          TextField(
            controller: _search,
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(labelText: 'Search products', prefixIcon: const Icon(Icons.search), suffixIcon: IconButton(onPressed: _load, icon: const Icon(Icons.search))),
            onSubmitted: (_) => _load(),
          ),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(child: DropdownButtonFormField<String>(
              value: _activeFilter,
              decoration: const InputDecoration(labelText: 'Availability'),
              items: const [DropdownMenuItem(value: 'all', child: Text('All')), DropdownMenuItem(value: 'true', child: Text('Active')), DropdownMenuItem(value: 'false', child: Text('Inactive'))],
              onChanged: (value) { if (value != null) setState(() { _activeFilter = value; _page = 1; }); _load(); },
            )),
            const SizedBox(width: 12),
            Expanded(child: DropdownButtonFormField<String>(
              value: _stockFilter,
              decoration: const InputDecoration(labelText: 'Stock'),
              items: const [DropdownMenuItem(value: 'all', child: Text('All')), DropdownMenuItem(value: 'in_stock', child: Text('In stock')), DropdownMenuItem(value: 'low_stock', child: Text('Low stock')), DropdownMenuItem(value: 'out_of_stock', child: Text('Out of stock'))],
              onChanged: (value) { if (value != null) setState(() { _stockFilter = value; _page = 1; }); _load(); },
            )),
          ]),
        ]),
      ),
      Expanded(child: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? AdminErrorState(message: _error!, onRetry: _load)
              : _items.isEmpty
                  ? const Center(child: Text('No products match these filters.'))
                  : Column(children: [
                    Expanded(child: RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.separated(
                        padding: const EdgeInsets.fromLTRB(16, 4, 16, 88),
                        itemCount: _items.length,
                        separatorBuilder: (_, _) => const SizedBox(height: 8),
                        itemBuilder: (context, index) {
                          final product = _items[index];
                          final category = adminMap(product['category']);
                          return Card(child: ListTile(
                            leading: ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.network(product['imageUrl'] as String, width: 52, height: 52, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox(width: 52, height: 52, child: Icon(Icons.image_not_supported_outlined)))),
                            title: Text(product['name'] as String),
                            subtitle: Text('${category['name']} · ${formatMinorAsRupees(product['priceMinor'])} · stock ${product['stockQuantity']} · ${product['active'] == true ? 'Active' : 'Inactive'}'),
                            isThreeLine: true,
                            trailing: PopupMenuButton<String>(
                              onSelected: (value) { if (value == 'edit') _openForm(product); if (value == 'deactivate') _deactivate(product); },
                              itemBuilder: (_) => [const PopupMenuItem(value: 'edit', child: Text('Edit')), if (product['active'] == true) const PopupMenuItem(value: 'deactivate', child: Text('Deactivate'))],
                            ),
                            onTap: () => _openForm(product),
                          ));
                        },
                      ),
                    )),
                    if (_total > 100)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                        child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                          IconButton(tooltip: 'Previous page', onPressed: _page > 1 ? () { setState(() => _page--); _load(); } : null, icon: const Icon(Icons.chevron_left)),
                          Text('Page $_page of ${(_total / 100).ceil()}'),
                          IconButton(tooltip: 'Next page', onPressed: _page * 100 < _total ? () { setState(() => _page++); _load(); } : null, icon: const Icon(Icons.chevron_right)),
                        ]),
                      ),
                  ])),
    ]),
  );
}

class AdminProductFormScreen extends StatefulWidget {
  const AdminProductFormScreen({super.key, this.product});
  final Map<String, dynamic>? product;

  @override
  State<AdminProductFormScreen> createState() => _AdminProductFormScreenState();
}

class _AdminProductFormScreenState extends State<AdminProductFormScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _name;
  late final TextEditingController _slug;
  late final TextEditingController _description;
  late final TextEditingController _unit;
  late final TextEditingController _price;
  late final TextEditingController _compareAt;
  late final TextEditingController _stock;
  late final TextEditingController _imageUrl;
  List<Map<String, dynamic>> _categories = [];
  String? _categoryId;
  bool _active = true, _featured = false, _flashSale = false;
  bool _loadingCategories = true, _saving = false, _uploading = false;
  String? _error;

  bool get _isEditing => widget.product != null;

  @override
  void initState() {
    super.initState();
    final product = widget.product;
    _name = TextEditingController(text: product?['name'] as String? ?? '');
    _slug = TextEditingController(text: product?['slug'] as String? ?? '');
    _description = TextEditingController(text: product?['description'] as String? ?? '');
    _unit = TextEditingController(text: product?['unitLabel'] as String? ?? '');
    _price = TextEditingController(text: product == null ? '' : ((product['priceMinor'] as num) / 100).toStringAsFixed(2));
    _compareAt = TextEditingController(text: product?['compareAtMinor'] == null ? '' : ((product!['compareAtMinor'] as num) / 100).toStringAsFixed(2));
    _stock = TextEditingController(text: '${product?['stockQuantity'] ?? 0}');
    _imageUrl = TextEditingController(text: product?['imageUrl'] as String? ?? '');
    _categoryId = product?['categoryId'] as String?;
    _active = product?['active'] as bool? ?? true;
    _featured = product?['featured'] as bool? ?? false;
    _flashSale = product?['flashSale'] as bool? ?? false;
    _loadCategories();
  }

  @override
  void dispose() {
    _name.dispose(); _slug.dispose(); _description.dispose(); _unit.dispose();
    _price.dispose(); _compareAt.dispose(); _stock.dispose(); _imageUrl.dispose();
    super.dispose();
  }

  Future<void> _loadCategories() async {
    try {
      final values = await context.read<ApiClient>().request('GET', '/catalog/admin/categories') as List;
      _categories = values.map(adminMap).toList();
      if (_categoryId == null && _categories.isNotEmpty) _categoryId = _categories.first['id'] as String;
    } on ApiException catch (e) { _error = e.message; }
    if (mounted) setState(() => _loadingCategories = false);
  }

  String _makeSlug(String value) => value.toLowerCase().trim().replaceAll(RegExp(r'[^a-z0-9]+'), '-').replaceAll(RegExp(r'^-+|-+$'), '');

  Future<void> _pickImage() async {
    setState(() { _uploading = true; _error = null; });
    try {
      final url = await pickAndUploadAdminImage(context, 'products');
      if (url != null) _imageUrl.text = url;
    } on ApiException catch (e) { _error = e.message; }
    catch (e) { _error = e.toString(); }
    if (mounted) setState(() => _uploading = false);
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    if (_categoryId == null) { setState(() => _error = 'Create an active category before adding a product.'); return; }
    final priceMinor = parseRupeesToMinor(_price.text);
    final compareMinor = _compareAt.text.trim().isEmpty ? null : parseRupeesToMinor(_compareAt.text);
    if (priceMinor == null || (_compareAt.text.trim().isNotEmpty && compareMinor == null)) { setState(() => _error = 'Enter valid non-negative prices.'); return; }
    if (compareMinor != null && compareMinor < priceMinor) { setState(() => _error = 'The list price must be at least the selling price.'); return; }
    setState(() { _saving = true; _error = null; });
    final body = <String, Object?>{
      'slug': _slug.text.trim().isEmpty ? _makeSlug(_name.text) : _makeSlug(_slug.text),
      'name': _name.text.trim(),
      'description': _description.text.trim().isEmpty ? null : _description.text.trim(),
      'categoryId': _categoryId,
      'imageUrl': _imageUrl.text.trim(),
      'unitLabel': _unit.text.trim(),
      'priceMinor': priceMinor,
      'compareAtMinor': compareMinor,
      'discountPercent': 0,
      'active': _active,
      'featured': _featured,
      'flashSale': _flashSale,
      if (!_isEditing) 'stockQuantity': int.tryParse(_stock.text.trim()) ?? 0,
    };
    try {
      await context.read<ApiClient>().request(_isEditing ? 'PATCH' : 'POST', _isEditing ? '/catalog/admin/products/${widget.product!['id']}' : '/catalog/admin/products', body: body);
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) { _error = e.message; }
    finally { if (mounted) setState(() => _saving = false); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(_isEditing ? 'Edit product' : 'Add product')),
    body: _loadingCategories
        ? const Center(child: CircularProgressIndicator())
        : Form(
            key: _formKey,
            child: ListView(padding: const EdgeInsets.all(16), children: [
              if (_error != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
              TextFormField(controller: _name, decoration: const InputDecoration(labelText: 'Product name'), textCapitalization: TextCapitalization.words, validator: (v) => v == null || v.trim().isEmpty ? 'Enter a product name.' : null, onChanged: (value) { if (_slug.text.isEmpty) _slug.text = _makeSlug(value); }),
              TextFormField(controller: _slug, decoration: const InputDecoration(labelText: 'URL slug'), validator: (v) => v == null || _makeSlug(v).isEmpty ? 'Enter a valid slug.' : null),
              TextFormField(controller: _description, decoration: const InputDecoration(labelText: 'Description'), minLines: 2, maxLines: 5),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                value: _categoryId,
                decoration: const InputDecoration(labelText: 'Category'),
                items: _categories.where((c) => c['active'] == true || c['id'] == _categoryId).map((c) => DropdownMenuItem(value: c['id'] as String, child: Text('${c['name']}${c['active'] == true ? '' : ' (inactive)'}'))).toList(),
                onChanged: (value) => setState(() => _categoryId = value),
              ),
              TextFormField(controller: _unit, decoration: const InputDecoration(labelText: 'Unit label (e.g. 1 kg)'), validator: (v) => v == null || v.trim().isEmpty ? 'Enter the unit label.' : null),
              TextFormField(controller: _price, decoration: const InputDecoration(labelText: 'Selling price (₹)'), keyboardType: const TextInputType.numberWithOptions(decimal: true), validator: (v) => parseRupeesToMinor(v ?? '') == null ? 'Enter a valid price.' : null),
              TextFormField(controller: _compareAt, decoration: const InputDecoration(labelText: 'List price (₹, optional)'), keyboardType: const TextInputType.numberWithOptions(decimal: true)),
              if (!_isEditing) TextFormField(controller: _stock, decoration: const InputDecoration(labelText: 'Initial stock quantity'), keyboardType: TextInputType.number, validator: (v) { final n = int.tryParse(v ?? ''); return n == null || n < 0 ? 'Enter a non-negative stock quantity.' : null; }),
              const SizedBox(height: 12),
              if (_imageUrl.text.isNotEmpty) ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.network(_imageUrl.text, height: 180, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox(height: 80, child: Center(child: Text('Image preview unavailable'))))),
              OutlinedButton.icon(onPressed: _uploading ? null : _pickImage, icon: _uploading ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.cloud_upload_outlined), label: Text(_uploading ? 'Uploading…' : 'Upload product image')),
              TextFormField(controller: _imageUrl, decoration: const InputDecoration(labelText: 'Image URL')),
              SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Available in customer catalog'), value: _active, onChanged: (value) => setState(() => _active = value)),
              SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Featured on Home'), value: _featured, onChanged: (value) => setState(() => _featured = value)),
              SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Flash sale'), value: _flashSale, onChanged: (value) => setState(() => _flashSale = value)),
              const SizedBox(height: 12),
              FilledButton(onPressed: _saving ? null : _save, child: Text(_saving ? 'Saving…' : 'Save product')),
            ]),
          ),
  );
}
