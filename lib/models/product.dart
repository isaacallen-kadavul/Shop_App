class ProductItem {
  const ProductItem({
    required this.id,
    this.slug,
    required this.name,
    required this.imageUrl,
    required this.weight,
    required this.price,
    required this.originalPrice,
    required this.discountPercent,
    this.description,
    this.stockQuantity = 999,
    this.isAvailable = true,
  });

  final String id;
  final String? slug;
  final String name;
  final String imageUrl;
  final String weight;
  final double price;
  final double originalPrice;
  final int discountPercent;
  final String? description;
  final int stockQuantity;
  final bool isAvailable;

  factory ProductItem.fromJson(Map<String, dynamic> json) => ProductItem(
    id: json['id'] as String,
    slug: json['slug'] as String?,
    name: json['name'] as String,
    imageUrl: json['imageUrl'] as String,
    weight: json['weight'] as String,
    price: (json['price'] as num).toDouble(),
    originalPrice: (json['originalPrice'] as num).toDouble(),
    discountPercent: (json['discountPercent'] as num).toInt(),
    description: json['description'] as String?,
    stockQuantity: (json['stockQuantity'] as num?)?.toInt() ?? 999,
    isAvailable: json['isAvailable'] as bool? ?? ((json['stockQuantity'] as num?)?.toInt() ?? 999) > 0,
  );
}
