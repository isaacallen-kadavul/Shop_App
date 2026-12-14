import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/models/product.dart';
import 'package:flutter_application_1/providers/cart_provider.dart';
import 'package:flutter_application_1/providers/catalog_provider.dart';
import 'package:flutter_application_1/providers/wishlist_provider.dart';
import 'package:flutter_application_1/services/api_client.dart';

class ProductDetailsScreen extends StatefulWidget {
  const ProductDetailsScreen({super.key, required this.product});
  final ProductItem product;

  @override
  State<ProductDetailsScreen> createState() => _ProductDetailsScreenState();
}

class _ProductDetailsScreenState extends State<ProductDetailsScreen> {
  late Future<ProductItem> _product;
  bool _adding = false;
  final _currency = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 2);

  @override
  void initState() {
    super.initState();
    _product = context.read<CatalogProvider>().getProduct(widget.product.slug ?? widget.product.id);
  }

  Future<void> _add(ProductItem product) async {
    setState(() => _adding = true);
    try {
      await context.read<CartProvider>().addProduct(product);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Added to cart.')));
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _adding = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Product details')),
    body: FutureBuilder<ProductItem>(
      future: _product,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        if (snapshot.hasError || !snapshot.hasData) {
          return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [const Text('This product is no longer available.'), TextButton(onPressed: () => setState(() => _product = context.read<CatalogProvider>().getProduct(widget.product.slug ?? widget.product.id)), child: const Text('Retry'))]));
        }
        final product = snapshot.data!;
        final wishlisted = context.watch<WishlistProvider>().isWishlisted(product.id);
        return ListView(padding: const EdgeInsets.all(20), children: [
          ClipRRect(borderRadius: BorderRadius.circular(18), child: CachedNetworkImage(imageUrl: product.imageUrl, height: 280, fit: BoxFit.cover, errorWidget: (_, _, _) => const SizedBox(height: 280, child: Icon(Icons.image_not_supported_outlined)))),
          const SizedBox(height: 16),
          Row(children: [Expanded(child: Text(product.name, style: Theme.of(context).textTheme.headlineSmall)), IconButton(onPressed: () async { try { await context.read<WishlistProvider>().toggleProduct(product); } on ApiException catch (e) { if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message))); } }, icon: Icon(wishlisted ? Icons.favorite : Icons.favorite_border))]),
          Text(product.weight, style: Theme.of(context).textTheme.bodyMedium),
          const SizedBox(height: 12),
          Row(children: [Text(_currency.format(product.price), style: Theme.of(context).textTheme.titleLarge), const SizedBox(width: 10), if (product.originalPrice > product.price) Text(_currency.format(product.originalPrice), style: const TextStyle(decoration: TextDecoration.lineThrough))]),
          const SizedBox(height: 10),
          Text(product.isAvailable ? '${product.stockQuantity} available' : 'Currently unavailable', style: TextStyle(color: product.isAvailable ? Colors.green.shade800 : Theme.of(context).colorScheme.error, fontWeight: FontWeight.w600)),
          if (product.description?.isNotEmpty == true) ...[const SizedBox(height: 18), Text(product.description!)],
          const SizedBox(height: 24),
          FilledButton.icon(onPressed: !product.isAvailable || _adding ? null : () => _add(product), icon: _adding ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.add_shopping_cart), label: Text(product.isAvailable ? 'Add to cart' : 'Unavailable')),
        ]);
      },
    ),
  );
}
