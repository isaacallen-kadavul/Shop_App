import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/core/theme/app_text_styles.dart';
import 'package:flutter_application_1/providers/catalog_provider.dart';
import 'package:flutter_application_1/screens/commerce/catalog_screens.dart';
import 'package:flutter_application_1/screens/categories/widgets/category_grid_tile.dart';

class CategoriesScreen extends StatefulWidget {
  const CategoriesScreen({super.key});

  @override
  State<CategoriesScreen> createState() => _CategoriesScreenState();
}

class _CategoriesScreenState extends State<CategoriesScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(context.read<CatalogProvider>().loadCategories());
    });
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<CatalogProvider>();
    final categories = provider.allCategories;
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 18, 20, 32),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Shop by Category', style: AppTextStyles.screenTitle),
            const SizedBox(height: 8),
            Text(
              'Explore fresh essentials across departments',
              style: AppTextStyles.subtitle,
            ),
            const SizedBox(height: 24),
            if (provider.categoriesLoading && categories.isEmpty) const Center(child: CircularProgressIndicator())
            else if (provider.categoriesError != null && categories.isEmpty) Center(child: TextButton(onPressed: provider.loadCategories, child: Text(provider.categoriesError!)))
            else GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: categories.length,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2,
                mainAxisSpacing: 16,
                crossAxisSpacing: 16,
                childAspectRatio: 1.2,
              ),
              itemBuilder: (context, index) {
                final category = categories[index];
                return GestureDetector(
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => CategoryProductsScreen(category: category))),
                  child: CategoryGridTile(category: category),
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
