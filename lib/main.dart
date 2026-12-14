import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/core/theme/app_theme.dart';
import 'package:flutter_application_1/providers/auth_provider.dart';
import 'package:flutter_application_1/providers/cart_provider.dart';
import 'package:flutter_application_1/providers/catalog_provider.dart';
import 'package:flutter_application_1/providers/order_summary_provider.dart';
import 'package:flutter_application_1/providers/service_area_provider.dart';
import 'package:flutter_application_1/providers/wishlist_provider.dart';
import 'package:flutter_application_1/services/api_client.dart';
import 'package:flutter_application_1/screens/root_shell.dart';

void main() {
  runApp(const FreshCartApp());
}

class FreshCartApp extends StatelessWidget {
  const FreshCartApp({super.key});

  @override
  Widget build(BuildContext context) {
    final serviceArea = ServiceAreaProvider();
    final api = ApiClient(onServiceSessionInvalidated: serviceArea.invalidate);
    return MultiProvider(
      providers: [
        Provider<ApiClient>.value(value: api),
        ChangeNotifierProvider<ServiceAreaProvider>.value(value: serviceArea),
        ChangeNotifierProvider(
          create: (_) {
            final cart = CartProvider(api);
            unawaited(cart.load());
            return cart;
          },
        ),
        ChangeNotifierProvider(
          create: (_) {
            final catalog = CatalogProvider(api);
            unawaited(catalog.loadHome());
            return catalog;
          },
        ),
        ChangeNotifierProvider(
          create: (_) {
            final wishlist = WishlistProvider(api);
            unawaited(wishlist.load());
            return wishlist;
          },
        ),
        ChangeNotifierProvider(
          create: (_) {
            final orders = OrderSummaryProvider(api);
            unawaited(orders.load());
            return orders;
          },
        ),
        ChangeNotifierProvider(
          create: (context) {
            final cartProvider = context.read<CartProvider>();
            final wishlistProvider = context.read<WishlistProvider>();
            final orderSummaryProvider = context.read<OrderSummaryProvider>();
            final auth = AuthProvider(
              api,
              onSessionChanged: () async {
                await cartProvider.load();
                await wishlistProvider.load();
                await orderSummaryProvider.load();
              },
            );
            unawaited(auth.initialize());
            return auth;
          },
        ),
      ],
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        title: 'FreshCart',
        theme: AppTheme.light(),
        home: const RootShell(),
      ),
    );
  }
}
