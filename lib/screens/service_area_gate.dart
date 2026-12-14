import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/providers/cart_provider.dart';
import 'package:flutter_application_1/providers/catalog_provider.dart';
import 'package:flutter_application_1/providers/service_area_provider.dart';
import 'package:flutter_application_1/providers/wishlist_provider.dart';
import 'package:flutter_application_1/services/api_client.dart';

class ServiceAreaGate extends StatefulWidget {
  const ServiceAreaGate({super.key, required this.child});
  final Widget child;

  @override
  State<ServiceAreaGate> createState() => _ServiceAreaGateState();
}

class _ServiceAreaGateState extends State<ServiceAreaGate>
    with WidgetsBindingObserver {
  bool _checking = false;
  String? _message;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        context.read<ServiceAreaProvider>().isEligible) {
      context.read<ApiClient>().clearServiceSession();
      context.read<ServiceAreaProvider>().invalidate();
    }
  }

  Future<void> _check() async {
    final api = context.read<ApiClient>();
    final catalog = context.read<CatalogProvider>();
    final cart = context.read<CartProvider>();
    final wishlist = context.read<WishlistProvider>();
    final access = context.read<ServiceAreaProvider>();
    setState(() {
      _checking = true;
      _message = null;
    });
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        throw const ApiException('Turn on location services, then try again.');
      }
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        throw const ApiException(
          'Location access is needed before shopping. Enable it in Settings and try again.',
        );
      }
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 20),
        ),
      );
      final result = await api.resolveServiceArea(
        latitude: position.latitude,
        longitude: position.longitude,
        accuracyMeters: position.accuracy,
      );
      if (!mounted) return;
      if (result['eligible'] == true) {
        access.setEligible(true);
        setState(() => _message = null);
        await Future.wait([
          catalog.loadHome(refresh: true),
          catalog.loadCategories(),
          cart.load(),
          wishlist.load(),
        ]);
      } else {
        access.setEligible(false);
        setState(() => _message = result['message']?.toString());
      }
    } on ApiException catch (error) {
      if (mounted) {
        access.setEligible(false);
        setState(() => _message = error.message);
      }
    } on LocationServiceDisabledException {
      if (mounted) {
        access.setEligible(false);
        setState(() => _message = 'Turn on location services, then try again.');
      }
    } on Object {
      if (mounted) {
        access.setEligible(false);
        setState(
          () => _message =
              'We could not confirm your area. Check location permission and try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (context.watch<ServiceAreaProvider>().isEligible) return widget.child;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Padding(
              padding: const EdgeInsets.all(28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.location_on_outlined,
                    size: 58,
                    color: Theme.of(context).colorScheme.primary,
                  ),
                  const SizedBox(height: 18),
                  Text(
                    'Check delivery availability',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.headlineSmall,
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Allow location access to check whether Selvam Super Market delivers to your area.',
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 10),
                  const Text(
                    'Your location is used to find the serving store and is not shown to other customers.',
                    textAlign: TextAlign.center,
                  ),
                  if (_message != null) ...[
                    const SizedBox(height: 16),
                    Text(
                      _message!,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ],
                  const SizedBox(height: 22),
                  FilledButton.icon(
                    onPressed: _checking ? null : _check,
                    icon: _checking
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.my_location),
                    label: Text(_checking ? 'Checking area…' : 'Check my area'),
                  ),
                  const SizedBox(height: 8),
                  TextButton(
                    onPressed: _checking ? null : Geolocator.openAppSettings,
                    child: const Text('Location privacy settings'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
