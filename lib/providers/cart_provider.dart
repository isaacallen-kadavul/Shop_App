import 'dart:collection';

import 'package:flutter/foundation.dart';

import 'package:flutter_application_1/models/cart_item.dart';
import 'package:flutter_application_1/models/product.dart';
import 'package:flutter_application_1/services/api_client.dart';

class CartProvider extends ChangeNotifier {
  CartProvider(this._api);
  final ApiClient _api;
  final Map<String, CartItem> _items = {};
  String? error;
  bool isLoading = false;

  UnmodifiableListView<CartItem> get items => UnmodifiableListView(_items.values.toList());
  int get itemCount => _items.values.fold(0, (sum, item) => sum + item.quantity);
  double get subtotal => _items.values.fold(0, (sum, item) => sum + item.product.price * item.quantity);
  int quantityFor(String productId) => _items[productId]?.quantity ?? 0;
  bool contains(String productId) => _items.containsKey(productId);

  Future<void> load() async {
    isLoading = true;
    try {
      final response = await _api.request('GET', '/cart', guest: true) as Map;
      _readResponse(Map<String, dynamic>.from(response));
      error = null;
    } on ApiException catch (e) {
      error = e.message;
    } finally {
      isLoading = false;
      notifyListeners();
    }
  }

  Future<void> addProduct(ProductItem product) => _setQuantity(product, quantityFor(product.id) + 1);
  Future<void> incrementQuantity(String productId) async {
    final item = _items[productId];
    if (item != null) await _setQuantity(item.product, item.quantity + 1);
  }
  Future<void> decrementQuantity(String productId) async {
    final item = _items[productId];
    if (item != null) await _setQuantity(item.product, item.quantity - 1);
  }
  Future<void> removeProduct(String productId) async {
    final item = _items[productId];
    if (item != null) await _setQuantity(item.product, 0);
  }

  Future<void> _setQuantity(ProductItem product, int quantity) async {
    try {
      final response = await _api.request('PUT', '/cart/items/${product.id}', body: {'quantity': quantity}, guest: true) as Map;
      _readResponse(Map<String, dynamic>.from(response));
      error = null;
    } on ApiException catch (e) {
      error = e.message;
      rethrow;
    } finally {
      notifyListeners();
    }
  }

  Future<void> clear() async {
    try {
      final response = await _api.request('DELETE', '/cart', guest: true) as Map;
      _readResponse(Map<String, dynamic>.from(response));
      error = null;
    } on ApiException catch (e) {
      error = e.message;
      rethrow;
    } finally {
      notifyListeners();
    }
  }

  void _readResponse(Map<String, dynamic> response) {
    _items.clear();
    for (final value in response['items'] as List<dynamic>) {
      final item = Map<String, dynamic>.from(value as Map);
      final product = ProductItem.fromJson(Map<String, dynamic>.from(item['product'] as Map));
      _items[product.id] = CartItem(product: product, quantity: item['quantity'] as int);
    }
  }
}
