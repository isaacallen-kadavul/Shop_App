import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/screens/admin/admin_widgets.dart';
import 'package:flutter_application_1/services/api_client.dart';

class AdminCategoriesScreen extends StatefulWidget {
  const AdminCategoriesScreen({super.key});

  @override
  State<AdminCategoriesScreen> createState() => _AdminCategoriesScreenState();
}

class _AdminCategoriesScreenState extends State<AdminCategoriesScreen> {
  List<Map<String, dynamic>> _categories = [];
  String? _error;
  bool _loading = true;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final values = await context.read<ApiClient>().request('GET', '/catalog/admin/categories') as List;
      _categories = values.map(adminMap).toList();
    } on ApiException catch (e) { _error = e.message; }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _openForm([Map<String, dynamic>? category]) async {
    final saved = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => AdminCategoryFormScreen(category: category)));
    if (saved == true && mounted) await _load();
  }

  Future<void> _deactivate(Map<String, dynamic> category) async {
    final confirmed = await showDialog<bool>(context: context, builder: (context) => AlertDialog(
      title: const Text('Deactivate category?'),
      content: Text('${category['name']} and its products will no longer appear in the customer catalog. Existing records will remain.'),
      actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Deactivate'))],
    ));
    if (confirmed != true || !mounted) return;
    try {
      await context.read<ApiClient>().request('DELETE', '/catalog/admin/categories/${category['id']}');
      await _load();
    } on ApiException catch (e) { if (mounted) showAdminMessage(context, e.message); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Categories')),
    floatingActionButton: FloatingActionButton.extended(onPressed: () => _openForm(), icon: const Icon(Icons.add), label: const Text('Add category')),
    body: _loading
        ? const Center(child: CircularProgressIndicator())
        : _error != null
            ? AdminErrorState(message: _error!, onRetry: _load)
            : _categories.isEmpty
                ? const Center(child: Text('No categories yet. Add a category to begin.'))
                : RefreshIndicator(
                    onRefresh: _load,
                    child: ListView.separated(
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
                      itemCount: _categories.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 8),
                      itemBuilder: (context, index) {
                        final category = _categories[index];
                        final count = (category['_count'] as Map)['products'];
                        return Card(child: ListTile(
                          leading: ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.network(category['imageUrl'] as String, width: 52, height: 52, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox(width: 52, height: 52, child: Icon(Icons.image_not_supported_outlined)))),
                          title: Text(category['name'] as String),
                          subtitle: Text('$count products · ${category['active'] == true ? 'Active' : 'Inactive'}'),
                          trailing: PopupMenuButton<String>(
                            onSelected: (value) { if (value == 'edit') _openForm(category); if (value == 'deactivate') _deactivate(category); },
                            itemBuilder: (_) => [const PopupMenuItem(value: 'edit', child: Text('Edit')), if (category['active'] == true) const PopupMenuItem(value: 'deactivate', child: Text('Deactivate'))],
                          ),
                          onTap: () => _openForm(category),
                        ));
                      },
                    ),
                  ),
  );
}

class AdminCategoryFormScreen extends StatefulWidget {
  const AdminCategoryFormScreen({super.key, this.category});
  final Map<String, dynamic>? category;

  @override
  State<AdminCategoryFormScreen> createState() => _AdminCategoryFormScreenState();
}

class _AdminCategoryFormScreenState extends State<AdminCategoryFormScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _name;
  late final TextEditingController _slug;
  late final TextEditingController _imageUrl;
  late final TextEditingController _colorHex;
  late final TextEditingController _sortOrder;
  bool _active = true, _saving = false, _uploading = false;
  String? _error;

  bool get _isEditing => widget.category != null;

  @override
  void initState() {
    super.initState();
    final category = widget.category;
    _name = TextEditingController(text: category?['name'] as String? ?? '');
    _slug = TextEditingController(text: category?['slug'] as String? ?? '');
    _imageUrl = TextEditingController(text: category?['imageUrl'] as String? ?? '');
    _colorHex = TextEditingController(text: category?['colorHex'] as String? ?? '#E8F5E9');
    _sortOrder = TextEditingController(text: '${category?['sortOrder'] ?? 0}');
    _active = category?['active'] as bool? ?? true;
  }

  @override
  void dispose() { _name.dispose(); _slug.dispose(); _imageUrl.dispose(); _colorHex.dispose(); _sortOrder.dispose(); super.dispose(); }

  String _makeSlug(String value) => value.toLowerCase().trim().replaceAll(RegExp(r'[^a-z0-9]+'), '-').replaceAll(RegExp(r'^-+|-+$'), '');

  Future<void> _pickImage() async {
    setState(() { _uploading = true; _error = null; });
    try {
      final url = await pickAndUploadAdminImage(context, 'categories');
      if (url != null) _imageUrl.text = url;
    } on ApiException catch (e) { _error = e.message; }
    catch (e) { _error = e.toString(); }
    if (mounted) setState(() => _uploading = false);
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() { _saving = true; _error = null; });
    final body = <String, Object?>{
      'slug': _slug.text.trim().isEmpty ? _makeSlug(_name.text) : _makeSlug(_slug.text),
      'name': _name.text.trim(),
      'imageUrl': _imageUrl.text.trim(),
      'colorHex': _colorHex.text.trim().toUpperCase(),
      'sortOrder': int.tryParse(_sortOrder.text.trim()) ?? 0,
      'active': _active,
    };
    try {
      await context.read<ApiClient>().request(_isEditing ? 'PATCH' : 'POST', _isEditing ? '/catalog/admin/categories/${widget.category!['id']}' : '/catalog/admin/categories', body: body);
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) { _error = e.message; }
    finally { if (mounted) setState(() => _saving = false); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(_isEditing ? 'Edit category' : 'Add category')),
    body: Form(
      key: _formKey,
      child: ListView(padding: const EdgeInsets.all(16), children: [
        if (_error != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
        TextFormField(controller: _name, decoration: const InputDecoration(labelText: 'Category name'), textCapitalization: TextCapitalization.words, validator: (v) => v == null || v.trim().isEmpty ? 'Enter a category name.' : null, onChanged: (value) { if (_slug.text.isEmpty) _slug.text = _makeSlug(value); }),
        TextFormField(controller: _slug, decoration: const InputDecoration(labelText: 'URL slug'), validator: (v) => v == null || _makeSlug(v).isEmpty ? 'Enter a valid slug.' : null),
        TextFormField(controller: _colorHex, decoration: const InputDecoration(labelText: 'Color (hex)'), validator: (v) => v == null || !RegExp(r'^#[0-9A-Fa-f]{6}$').hasMatch(v.trim()) ? 'Use a color such as #E8F5E9.' : null),
        TextFormField(controller: _sortOrder, decoration: const InputDecoration(labelText: 'Sort order'), keyboardType: TextInputType.number, validator: (v) => int.tryParse(v ?? '') == null ? 'Enter a whole number.' : null),
        const SizedBox(height: 12),
        if (_imageUrl.text.isNotEmpty) ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.network(_imageUrl.text, height: 180, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox(height: 80, child: Center(child: Text('Image preview unavailable'))))),
        OutlinedButton.icon(onPressed: _uploading ? null : _pickImage, icon: _uploading ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.cloud_upload_outlined), label: Text(_uploading ? 'Uploading…' : 'Upload category image')),
        TextFormField(controller: _imageUrl, decoration: const InputDecoration(labelText: 'Image URL'), validator: (v) => v == null || Uri.tryParse(v.trim())?.hasAbsolutePath != true ? 'Upload an image or provide a valid URL.' : null),
        SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Active in customer catalog'), value: _active, onChanged: (value) => setState(() => _active = value)),
        const SizedBox(height: 12),
        FilledButton(onPressed: _saving ? null : _save, child: Text(_saving ? 'Saving…' : 'Save category')),
      ]),
    ),
  );
}
