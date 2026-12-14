import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/models/category_item.dart';
import 'package:flutter_application_1/models/product.dart';
import 'package:flutter_application_1/providers/catalog_provider.dart';
import 'package:flutter_application_1/screens/home/widgets/product_grid_card.dart';

class CategoryProductsScreen extends StatefulWidget {
  const CategoryProductsScreen({super.key, required this.category});
  final CategoryItem category;
  @override
  State<CategoryProductsScreen> createState() => _CategoryProductsScreenState();
}

class _CategoryProductsScreenState extends State<CategoryProductsScreen> {
  late Future<List<ProductItem>> _results;
  @override
  void initState() { super.initState(); _results = context.read<CatalogProvider>().searchProducts(category: widget.category.id); }
  @override
  Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: Text(widget.category.name)), body: FutureBuilder<List<ProductItem>>(
    future: _results,
    builder: (context, snapshot) {
      if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
      if (snapshot.hasError) return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [const Text('Products could not be loaded.'), TextButton(onPressed: () => setState(() => _results = context.read<CatalogProvider>().searchProducts(category: widget.category.id)), child: const Text('Retry'))]));
      final products = snapshot.data ?? [];
      if (products.isEmpty) return const Center(child: Text('No products in this category yet.'));
      return GridView.builder(padding: const EdgeInsets.all(16), itemCount: products.length, gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 2, mainAxisSpacing: 14, crossAxisSpacing: 14, childAspectRatio: .58), itemBuilder: (context, index) => ProductGridCard(product: products[index], width: double.infinity));
    },
  ));
}

class ProductSearchScreen extends StatefulWidget {
  const ProductSearchScreen({super.key});
  @override
  State<ProductSearchScreen> createState() => _ProductSearchScreenState();
}

class _ProductSearchScreenState extends State<ProductSearchScreen> {
  final _controller = TextEditingController();
  List<ProductItem> _results = [];
  bool _loading = false, _searched = false;
  String? _error;
  @override
  void dispose() { _controller.dispose(); super.dispose(); }
  Future<void> _search(String value) async {
    if (value.trim().isEmpty) { setState(() { _results = []; _searched = false; _error = null; }); return; }
    setState(() { _loading = true; _error = null; _searched = true; });
    try { _results = await context.read<CatalogProvider>().searchProducts(search: value); }
    on Object catch (e) { _error = e.toString(); }
    if (mounted) setState(() => _loading = false);
  }
  @override
  Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: TextField(controller: _controller, autofocus: true, textInputAction: TextInputAction.search, decoration: const InputDecoration(hintText: 'Search groceries', border: InputBorder.none), onSubmitted: _search), actions: [IconButton(onPressed: () => _search(_controller.text), icon: const Icon(Icons.search))]),
    body: _loading ? const Center(child: CircularProgressIndicator()) : _error != null ? Center(child: Text(_error!)) : !_searched ? const Center(child: Text('Search fresh groceries by name')) : _results.isEmpty ? const Center(child: Text('No matching products found.')) : GridView.builder(
      padding: const EdgeInsets.all(16), itemCount: _results.length,
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 2, mainAxisSpacing: 14, crossAxisSpacing: 14, childAspectRatio: .58),
      itemBuilder: (context, index) => ProductGridCard(product: _results[index], width: double.infinity),
    ),
  );
}
