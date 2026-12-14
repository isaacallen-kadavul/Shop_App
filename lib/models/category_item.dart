import 'package:flutter/material.dart';

class CategoryItem {
  const CategoryItem({
    required this.id,
    required this.name,
    required this.imageUrl,
    required this.bgColor,
  });

  final String id;
  final String name;
  final String imageUrl;
  final Color bgColor;

  factory CategoryItem.fromJson(Map<String, dynamic> json) => CategoryItem(
    id: json['id'] as String,
    name: json['name'] as String,
    imageUrl: json['imageUrl'] as String,
    bgColor: _colorFromHex(json['colorHex'] as String? ?? '#E8F5E9'),
  );
}

Color _colorFromHex(String value) {
  final normalized = value.replaceFirst('#', '');
  final parsed = int.tryParse(normalized, radix: 16) ?? 0xFFE8F5E9;
  return Color(normalized.length == 6 ? 0xFF000000 | parsed : parsed);
}
