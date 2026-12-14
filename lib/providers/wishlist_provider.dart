import 'dart:collection';

import 'package:flutter/foundation.dart';

import 'package:flutter_application_1/models/product.dart';
import 'package:flutter_application_1/services/api_client.dart';

class WishlistProvider extends ChangeNotifier {
  WishlistProvider(this._api);
  final ApiClient _api;
  final Map<String, ProductItem> _items = {};
  String? error;
  bool isLoading = false;

  UnmodifiableListView<ProductItem> get items => UnmodifiableListView(_items.values.toList());
  int get count => _items.length;
  bool isWishlisted(String productId) => _items.containsKey(productId);

  Future<void> load() async {
    isLoading = true;
    try {
      final response = await _api.request('GET', '/wishlist', guest: true) as List<dynamic>;
      _replace(response);
      error = null;
    } on ApiException catch (e) {
      error = e.message;
    } finally {
      isLoading = false;
      notifyListeners();
    }
  }

  Future<void> toggleProduct(ProductItem product) async {
    try {
      final response = isWishlisted(product.id)
          ? await _api.request('DELETE', '/wishlist/${product.id}', guest: true) as List<dynamic>
          : await _api.request('PUT', '/wishlist/${product.id}', guest: true) as List<dynamic>;
      _replace(response);
      error = null;
    } on ApiException catch (e) {
      error = e.message;
      rethrow;
    } finally {
      notifyListeners();
    }
  }

  Future<void> removeProduct(String productId) async {
    final response = await _api.request('DELETE', '/wishlist/$productId', guest: true) as List<dynamic>;
    _replace(response);
    notifyListeners();
  }

  void _replace(List<dynamic> response) {
    _items.clear();
    for (final value in response) {
      final product = ProductItem.fromJson(Map<String, dynamic>.from(value as Map));
      _items[product.id] = product;
    }
  }
}
