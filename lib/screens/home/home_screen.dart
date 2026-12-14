import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/core/theme/app_colors.dart';
import 'package:flutter_application_1/core/theme/app_text_styles.dart';
import 'package:flutter_application_1/providers/catalog_provider.dart';
import 'package:flutter_application_1/screens/commerce/catalog_screens.dart';
import 'package:flutter_application_1/screens/home/widgets/category_quick_row.dart';
import 'package:flutter_application_1/screens/home/widgets/flash_sale_section.dart';
import 'package:flutter_application_1/screens/home/widgets/home_search_bar.dart';
import 'package:flutter_application_1/screens/home/widgets/location_bar.dart';
import 'package:flutter_application_1/screens/home/widgets/promo_banner_carousel.dart';
import 'package:flutter_application_1/screens/home/widgets/section_header.dart';
import 'package:flutter_application_1/screens/home/widgets/vertical_product_section.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.onOpenCategories});

  final VoidCallback onOpenCategories;

  @override
  Widget build(BuildContext context) {
    return Consumer<CatalogProvider>(builder: (context, catalog, _) {
    if (catalog.isLoading && catalog.sections.isEmpty) return const Center(child: CircularProgressIndicator());
    if (catalog.error != null && catalog.sections.isEmpty) return Center(child: Padding(padding: const EdgeInsets.all(24), child: Column(mainAxisSize: MainAxisSize.min, children: [Text(catalog.error!, textAlign: TextAlign.center), const SizedBox(height: 12), FilledButton(onPressed: () => catalog.loadHome(refresh: true), child: const Text('Retry'))])));
    final productsByCategory = catalog.sections;
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: () => catalog.loadHome(refresh: true),
        child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 32),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const LocationBar(),
            const SizedBox(height: 20),
            const HomeSearchBar(),
            const SizedBox(height: 24),
            RichText(
              text: TextSpan(
                style: AppTextStyles.sectionTitle.copyWith(fontSize: 22),
                children: const [
                  TextSpan(
                    text: 'Hi there, ',
                    style: TextStyle(color: AppColors.textPrimary),
                  ),
                  TextSpan(
                    text: "what's fresh today?",
                    style: TextStyle(color: AppColors.primaryGreen),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 20),
            if (catalog.banners.isNotEmpty) PromoBannerCarousel(banners: catalog.banners),
            const SizedBox(height: 28),
            SectionHeader(
              title: 'Shop by category',
              actionLabel: 'See all',
              onActionTap: onOpenCategories,
            ),
            const SizedBox(height: 18),
            CategoryQuickRow(
              categories: catalog.categories.take(5).toList(),
              onTap: (category) => Navigator.push(context, MaterialPageRoute(builder: (_) => CategoryProductsScreen(category: category))),
            ),
            const SizedBox(height: 28),
            if (catalog.flashSaleProducts.isNotEmpty) FlashSaleSection(products: catalog.flashSaleProducts),
            const SizedBox(height: 28),
            for (final section in productsByCategory)
              if (section.products.isNotEmpty) ...[
                VerticalProductSection(title: section.title, products: section.products),
                const SizedBox(height: 24),
              ],
          ],
        ),
        ),
      ),
    );
    });
  }
}
