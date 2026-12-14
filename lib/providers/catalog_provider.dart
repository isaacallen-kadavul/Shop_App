import 'package:flutter/foundation.dart';

import 'package:flutter_application_1/models/banner_item.dart';
import 'package:flutter_application_1/models/category_item.dart';
import 'package:flutter_application_1/models/product.dart';
import 'package:flutter_application_1/services/api_client.dart';

class ProductSection {
  const ProductSection({required this.title, required this.products});
  final String title;
  final List<ProductItem> products;
}

class CatalogProvider extends ChangeNotifier {
  CatalogProvider(this._api);
  final ApiClient _api;
  bool isLoading = false;
  bool categoriesLoading = false;
  String? error;
  String? categoriesError;
  List<BannerItem> banners = const [];
  List<CategoryItem> categories = const [];
  List<CategoryItem> allCategories = const [];
  List<ProductItem> flashSaleProducts = const [];
  List<ProductSection> sections = const [];

  Future<void> loadHome({bool refresh = false}) async {
    if (isLoading) return;
    isLoading = true;
    error = null;
    if (refresh || banners.isEmpty) notifyListeners();
    try {
      final json = Map<String, dynamic>.from(await _api.request('GET', '/catalog/home') as Map);
      banners = (json['banners'] as List<dynamic>).map((v) => BannerItem.fromJson(Map<String, dynamic>.from(v as Map))).toList();
      categories = (json['categories'] as List<dynamic>).map((v) => CategoryItem.fromJson(Map<String, dynamic>.from(v as Map))).toList();
      flashSaleProducts = (json['flashSaleProducts'] as List<dynamic>).map((v) => ProductItem.fromJson(Map<String, dynamic>.from(v as Map))).toList();
      sections = (json['sections'] as List<dynamic>).map((value) {
        final section = Map<String, dynamic>.from(value as Map);
        return ProductSection(title: section['title'] as String, products: (section['products'] as List<dynamic>).map((v) => ProductItem.fromJson(Map<String, dynamic>.from(v as Map))).toList());
      }).toList();
    } on ApiException catch (e) {
      error = e.message;
    } on Object {
      error = 'Catalog data could not be read. Try refreshing.';
    } finally {
      isLoading = false;
      notifyListeners();
    }
  }

  Future<void> loadCategories() async {
    categoriesLoading = true;
    categoriesError = null;
    notifyListeners();
    try {
      final values = await _api.request('GET', '/catalog/categories') as List<dynamic>;
      allCategories = values.map((v) => CategoryItem.fromJson(Map<String, dynamic>.from(v as Map))).toList();
      categoriesError = null;
    } on ApiException catch (e) { categoriesError = e.message; }
    finally { categoriesLoading = false; notifyListeners(); }
  }

  Future<List<ProductItem>> searchProducts({String? search, String? category}) async {
    final values = <String, String>{'page': '1', 'limit': '50'};
    if (search != null && search.trim().isNotEmpty) values['search'] = search.trim();
    if (category != null) values['category'] = category;
    final json = Map<String, dynamic>.from(await _api.request('GET', '/catalog/products', query: values) as Map);
    return (json['items'] as List<dynamic>).map((v) => ProductItem.fromJson(Map<String, dynamic>.from(v as Map))).toList();
  }

  Future<ProductItem> getProduct(String idOrSlug) async {
    final value = await _api.request('GET', '/catalog/products/$idOrSlug');
    return ProductItem.fromJson(Map<String, dynamic>.from(value as Map));
  }
}
