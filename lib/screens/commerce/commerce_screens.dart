import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';

import 'package:flutter_application_1/core/theme/app_colors.dart';
import 'package:flutter_application_1/providers/auth_provider.dart';
import 'package:flutter_application_1/providers/cart_provider.dart';
import 'package:flutter_application_1/providers/order_summary_provider.dart';
import 'package:flutter_application_1/services/api_client.dart';

final _money = NumberFormat.currency(
  locale: 'en_IN',
  symbol: '₹',
  decimalDigits: 2,
);
int _minor(dynamic value) => (value as num?)?.toInt() ?? 0;
String _rupees(dynamic value) => _money.format(_minor(value) / 100);
Map<String, dynamic> _map(dynamic value) =>
    Map<String, dynamic>.from(value as Map);

class AddressBookScreen extends StatefulWidget {
  const AddressBookScreen({super.key, this.selectMode = false});
  final bool selectMode;

  @override
  State<AddressBookScreen> createState() => _AddressBookScreenState();
}

class _AddressBookScreenState extends State<AddressBookScreen> {
  List<Map<String, dynamic>> _addresses = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final response = _map(
        await context.read<ApiClient>().request('GET', '/addresses'),
      );
      _addresses = (response['items'] as List).map(_map).toList();
    } on ApiException catch (e) {
      _error = e.message;
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _edit([Map<String, dynamic>? address]) async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => AddressFormScreen(address: address)),
    );
    if (saved == true) await _load();
  }

  Future<void> _delete(Map<String, dynamic> address) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete address?'),
        content: const Text(
          'This address will be removed from your saved addresses.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Keep'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirm != true || !mounted) return;
    try {
      await context.read<ApiClient>().request(
        'DELETE',
        '/addresses/${address['id']}',
      );
      await _load();
    } on ApiException catch (e) {
      if (mounted) _message(e.message);
    }
  }

  void _message(String value) => ScaffoldMessenger.of(
    context,
  ).showSnackBar(SnackBar(content: Text(value)));

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(
        widget.selectMode ? 'Choose delivery address' : 'Saved addresses',
      ),
    ),
    floatingActionButton: FloatingActionButton.extended(
      onPressed: () => _edit(),
      icon: const Icon(Icons.add),
      label: const Text('Add address'),
    ),
    body: _loading
        ? const Center(child: CircularProgressIndicator())
        : _error != null
        ? _ErrorState(
            message: _error!,
            onRetry: _load,
            onSignIn: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const AuthScreen()),
            ),
          )
        : _addresses.isEmpty
        ? const Center(
            child: Text('No saved addresses yet. Add one to continue.'),
          )
        : RefreshIndicator(
            onRefresh: _load,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
              itemCount: _addresses.length,
              separatorBuilder: (_, _) => const SizedBox(height: 10),
              itemBuilder: (context, index) {
                final address = _addresses[index];
                final text =
                    '${address['line1']}${(address['line2'] ?? '').toString().isEmpty ? '' : ', ${address['line2']}'}\n${address['locality']}, ${address['city']} ${address['postalCode']}\n${address['state']}';
                return Card(
                  child: ListTile(
                    onTap: widget.selectMode
                        ? () => Navigator.pop(context, address)
                        : null,
                    leading: Icon(
                      address['label'] == 'Home'
                          ? Icons.home_outlined
                          : Icons.location_on_outlined,
                      color: AppColors.primaryGreen,
                    ),
                    title: Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${address['label']} · ${address['recipientName']}',
                          ),
                        ),
                        if (address['isDefault'] == true)
                          const Chip(label: Text('Default')),
                      ],
                    ),
                    subtitle: Text('$text\n${address['phone']}', maxLines: 4),
                    isThreeLine: true,
                    trailing: widget.selectMode
                        ? const Icon(Icons.chevron_right)
                        : PopupMenuButton<String>(
                            onSelected: (value) => value == 'edit'
                                ? _edit(address)
                                : _delete(address),
                            itemBuilder: (_) => const [
                              PopupMenuItem(value: 'edit', child: Text('Edit')),
                              PopupMenuItem(
                                value: 'delete',
                                child: Text('Delete'),
                              ),
                            ],
                          ),
                  ),
                );
              },
            ),
          ),
  );
}

class AddressFormScreen extends StatefulWidget {
  const AddressFormScreen({super.key, this.address});
  final Map<String, dynamic>? address;
  @override
  State<AddressFormScreen> createState() => _AddressFormScreenState();
}

class _AddressFormScreenState extends State<AddressFormScreen> {
  final _form = GlobalKey<FormState>();
  late final Map<String, TextEditingController> _fields;
  bool _default = false;
  bool _saving = false;
  double? _deliveryLatitude;
  double? _deliveryLongitude;
  static const _names = [
    'label',
    'recipientName',
    'phone',
    'line1',
    'line2',
    'locality',
    'city',
    'state',
    'postalCode',
    'deliveryNotes',
  ];

  @override
  void initState() {
    super.initState();
    _fields = {
      for (final name in _names)
        name: TextEditingController(
          text: widget.address?[name]?.toString() ?? '',
        ),
    };
    _default = widget.address?['isDefault'] == true;
    _deliveryLatitude = (widget.address?['deliveryLatitude'] as num?)
        ?.toDouble();
    _deliveryLongitude = (widget.address?['deliveryLongitude'] as num?)
        ?.toDouble();
  }

  @override
  void dispose() {
    for (final field in _fields.values) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _saving = true);
    if (_deliveryLatitude == null || _deliveryLongitude == null) {
      _message(
        'Set the delivery location so FreshCart can verify it is inside a service area.',
      );
      return;
    }
    final body = {
      for (final name in _names)
        name: _fields[name]!.text.trim().isEmpty
            ? null
            : _fields[name]!.text.trim(),
      'isDefault': _default,
      'deliveryLatitude': _deliveryLatitude,
      'deliveryLongitude': _deliveryLongitude,
    };
    try {
      await context.read<ApiClient>().request(
        widget.address == null ? 'POST' : 'PUT',
        widget.address == null
            ? '/addresses'
            : '/addresses/${widget.address!['id']}',
        body: body,
      );
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted) _message(e.message);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _message(String value) => ScaffoldMessenger.of(
    context,
  ).showSnackBar(SnackBar(content: Text(value)));

  Future<void> _captureDeliveryLocation() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        _message('Turn on location services and try again.');
        return;
      }
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied)
        permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        _message('Location access is needed to verify this delivery address.');
        return;
      }
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 20),
        ),
      );
      if (mounted)
        setState(() {
          _deliveryLatitude = position.latitude;
          _deliveryLongitude = position.longitude;
        });
    } on Object {
      if (mounted)
        _message(
          'Could not read the delivery location. Try again near the delivery address.',
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    const labels = {
      'label': 'Address label (Home, Work)',
      'recipientName': 'Recipient name',
      'phone': 'Phone number',
      'line1': 'House / building / street',
      'line2': 'Apartment, floor (optional)',
      'locality': 'Area / locality',
      'city': 'City',
      'state': 'State',
      'postalCode': 'PIN code',
      'deliveryNotes': 'Delivery instructions (optional)',
    };
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.address == null ? 'Add address' : 'Edit address'),
      ),
      body: Form(
        key: _form,
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Delivery location is checked against the verified service area. Stand at the delivery address before capturing it.',
                    ),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _saving ? null : _captureDeliveryLocation,
                      icon: const Icon(Icons.my_location),
                      label: Text(
                        _deliveryLatitude == null
                            ? 'Set delivery location'
                            : 'Delivery location saved',
                      ),
                    ),
                  ],
                ),
              ),
            ),
            for (final name in _names)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: TextFormField(
                  controller: _fields[name],
                  keyboardType: name == 'phone' || name == 'postalCode'
                      ? TextInputType.phone
                      : TextInputType.text,
                  decoration: InputDecoration(
                    labelText: labels[name],
                    border: const OutlineInputBorder(),
                  ),
                  validator: (value) {
                    if (['line2', 'deliveryNotes'].contains(name)) return null;
                    if (value == null || value.trim().isEmpty)
                      return 'Required';
                    if (name == 'postalCode' &&
                        !RegExp(r'^\d{6}$').hasMatch(value.trim()))
                      return 'Enter a valid 6-digit PIN code';
                    if (name == 'phone' &&
                        value.trim().replaceAll(RegExp(r'\D'), '').length < 10)
                      return 'Enter a valid phone number';
                    return null;
                  },
                ),
              ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Make this my default address'),
              value: _default,
              onChanged: (v) => setState(() => _default = v),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _saving ? null : _save,
              child: Text(_saving ? 'Saving…' : 'Save address'),
            ),
          ],
        ),
      ),
    );
  }
}

class CheckoutScreen extends StatefulWidget {
  const CheckoutScreen({super.key});
  @override
  State<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends State<CheckoutScreen> {
  final Razorpay _razorpay = Razorpay();
  List<Map<String, dynamic>> _addresses = [];
  Map<String, dynamic>? _quote;
  Map<String, dynamic>? _selected;
  Map<String, dynamic>? _pendingOrder;
  Map<String, dynamic>? _payment;
  String _method = 'COD';
  String? _error;
  bool _loading = true, _placing = false, _requiresAuth = false;

  @override
  void initState() {
    super.initState();
    _razorpay.on(Razorpay.EVENT_PAYMENT_SUCCESS, _onPaymentSuccess);
    _razorpay.on(Razorpay.EVENT_PAYMENT_ERROR, _onPaymentError);
    _razorpay.on(Razorpay.EVENT_EXTERNAL_WALLET, _onExternalWallet);
    _load();
  }

  @override
  void dispose() {
    _razorpay.clear();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
      _requiresAuth = false;
    });
    try {
      final api = context.read<ApiClient>();
      final values = await Future.wait([
        api.request('GET', '/checkout/quote'),
        api.request('GET', '/addresses'),
      ]);
      _quote = _map(values[0]);
      _addresses = (_map(values[1])['items'] as List).map(_map).toList();
      if (_selected == null && _addresses.isNotEmpty) {
        _selected = _addresses.firstWhere(
          (address) => address['isDefault'] == true,
          orElse: () => _addresses.first,
        );
      }
      if (_method == 'COD' &&
          _quote!['codEnabled'] != true &&
          _quote!['onlinePaymentEnabled'] == true)
        _method = 'ONLINE';
    } on ApiException catch (e) {
      _error = e.message;
      _requiresAuth = e.statusCode == 401;
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _chooseAddress() async {
    final address = await Navigator.push<Map<String, dynamic>>(
      context,
      MaterialPageRoute(
        builder: (_) => const AddressBookScreen(selectMode: true),
      ),
    );
    if (address != null && mounted) setState(() => _selected = address);
  }

  Future<void> _placeOrder() async {
    if (_selected == null || _placing) return;
    final api = context.read<ApiClient>();
    final orderSummary = context.read<OrderSummaryProvider>();
    final cart = context.read<CartProvider>();
    final user = context.read<AuthProvider>().user;
    setState(() => _placing = true);
    try {
      final result = _map(
        await api.request(
          'POST',
          '/orders/checkout',
          body: {'addressId': _selected!['id'], 'paymentMethod': _method},
        ),
      );
      if (!mounted) return;
      _pendingOrder = _map(result['order']);
      await orderSummary.load();
      if (!mounted) return;
      if (_method == 'COD') {
        await cart.load();
        if (mounted) await _showOrder(_pendingOrder!);
      } else {
        _payment = _map(result['payment']);
        _razorpay.open({
          'key': _payment!['keyId'],
          'amount': _minor(_payment!['amountMinor']),
          'currency': 'INR',
          'name': 'FreshCart',
          'description': 'Order ${_pendingOrder!['orderNumber']}',
          'order_id': _payment!['providerOrderId'],
          'prefill': {'email': user?.email ?? ''},
        });
      }
    } on ApiException catch (e) {
      if (mounted) _message(e.message);
    } finally {
      if (mounted) setState(() => _placing = false);
    }
  }

  Future<void> _onPaymentSuccess(PaymentSuccessResponse response) async {
    final paymentId = response.paymentId,
        orderId = response.orderId,
        signature = response.signature;
    if (paymentId == null || orderId == null || signature == null || !mounted)
      return;
    final api = context.read<ApiClient>();
    final cart = context.read<CartProvider>();
    setState(() => _placing = true);
    try {
      final result = _map(
        await api.request(
          'POST',
          '/payments/razorpay/verify',
          body: {
            'providerPaymentId': paymentId,
            'providerOrderId': orderId,
            'signature': signature,
          },
        ),
      );
      if (!mounted) return;
      await cart.load();
      if (mounted) await _showOrder(_map(result['order']));
    } on ApiException catch (e) {
      if (mounted) {
        _message('Payment is not confirmed yet: ${e.message}');
        if (_pendingOrder != null) await _showOrder(_pendingOrder!);
      }
    } finally {
      if (mounted) setState(() => _placing = false);
    }
  }

  void _onPaymentError(PaymentFailureResponse response) {
    if (_pendingOrder != null && mounted) {
      _showOrder(_pendingOrder!);
    } else {
      _message('Payment was not completed (${response.code}).');
    }
  }

  void _onExternalWallet(ExternalWalletResponse response) => _message(
    '${response.walletName} selected. Complete payment in the payment window.',
  );

  Future<void> _showOrder(Map<String, dynamic> order) async {
    if (!mounted) return;
    await Navigator.pushReplacement(
      context,
      MaterialPageRoute(
        builder: (_) => OrderDetailScreen(
          orderId: order['id'] as String,
          initialOrder: order,
        ),
      ),
    );
  }

  void _message(String value) => ScaffoldMessenger.of(
    context,
  ).showSnackBar(SnackBar(content: Text(value)));

  @override
  Widget build(BuildContext context) {
    if (_loading)
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    if (_requiresAuth && !context.watch<AuthProvider>().isSignedIn) {
      return Scaffold(
        appBar: AppBar(title: const Text('Checkout')),
        body: _ErrorState(
          message: 'Sign in to manage delivery addresses and place an order.',
          onRetry: _load,
          onSignIn: () async {
            await Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const AuthScreen()),
            );
            if (mounted) await _load();
          },
        ),
      );
    }
    if (_error != null)
      return Scaffold(
        appBar: AppBar(title: const Text('Checkout')),
        body: _ErrorState(message: _error!, onRetry: _load),
      );
    final quote = _quote!;
    final cod = quote['codEnabled'] == true,
        online = quote['onlinePaymentEnabled'] == true;
    final lines = (quote['items'] as List).map(_map).toList();
    return Scaffold(
      appBar: AppBar(title: const Text('Checkout')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _SectionTitle(
            title: 'Delivery address',
            action: TextButton.icon(
              onPressed: _chooseAddress,
              icon: const Icon(Icons.edit_location_alt_outlined),
              label: Text(_selected == null ? 'Add' : 'Change'),
            ),
          ),
          if (_selected == null)
            Card(
              child: ListTile(
                leading: const Icon(Icons.add_location_alt_outlined),
                title: const Text('Add delivery address'),
                onTap: _chooseAddress,
              ),
            )
          else
            Card(
              child: ListTile(
                leading: const Icon(
                  Icons.location_on_outlined,
                  color: AppColors.primaryGreen,
                ),
                title: Text(
                  '${_selected!['label']} · ${_selected!['recipientName']}',
                ),
                subtitle: Text(
                  '${_selected!['line1']}, ${_selected!['locality']}, ${_selected!['city']} ${_selected!['postalCode']}\n${_selected!['phone']}',
                ),
              ),
            ),
          const SizedBox(height: 16),
          const _SectionTitle(title: 'Review items'),
          ...lines.map(
            (item) => ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('${item['name']} × ${item['quantity']}'),
              subtitle: Text(item['unitLabel'] as String),
              trailing: Text(_rupees(item['lineTotalMinor'])),
            ),
          ),
          const Divider(),
          _priceRow('Items', quote['subtotalMinor']),
          _savingsNote(quote['discountMinor']),
          _priceRow('Delivery', quote['deliveryFeeMinor']),
          _priceRow('Taxes', quote['taxMinor']),
          const Divider(),
          _priceRow('Total', quote['totalMinor'], bold: true),
          const SizedBox(height: 18),
          const _SectionTitle(title: 'Payment method'),
          if (!cod && !online)
            const Card(
              child: ListTile(
                leading: Icon(Icons.info_outline),
                title: Text('Payments are not available yet'),
                subtitle: Text('The store has not enabled a payment method.'),
              ),
            ),
          if (cod || online)
            RadioGroup<String>(
              groupValue: _method,
              onChanged: (value) {
                if (value != null) setState(() => _method = value);
              },
              child: Column(
                children: [
                  if (cod)
                    RadioListTile<String>(
                      value: 'COD',
                      title: const Text('Cash on delivery'),
                    ),
                  if (online)
                    RadioListTile<String>(
                      value: 'ONLINE',
                      title: const Text('Pay securely online'),
                      subtitle: const Text(
                        'Cards and payment details are handled by Razorpay checkout.',
                      ),
                    ),
                ],
              ),
            ),
          const SizedBox(height: 10),
          FilledButton.icon(
            onPressed: _placing || _selected == null || (!cod && !online)
                ? null
                : _placeOrder,
            icon: _placing
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.lock_outline),
            label: Text(
              _placing
                  ? 'Please wait…'
                  : 'Place order · ${_rupees(quote['totalMinor'])}',
            ),
          ),
        ],
      ),
    );
  }
}

Widget _priceRow(String label, dynamic value, {bool bold = false}) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 5),
  child: Row(
    children: [
      Expanded(
        child: Text(
          label,
          style: TextStyle(
            fontWeight: bold ? FontWeight.w700 : FontWeight.normal,
          ),
        ),
      ),
      Text(
        _rupees(value),
        style: TextStyle(
          fontWeight: bold ? FontWeight.w700 : FontWeight.normal,
        ),
      ),
    ],
  ),
);

Widget _savingsNote(dynamic value) {
  final savings = _minor(value);
  if (savings <= 0) return const SizedBox.shrink();
  return Padding(
    padding: const EdgeInsets.symmetric(vertical: 5),
    child: Text(
      'You saved ${_rupees(savings)} on these items',
      style: const TextStyle(
        color: AppColors.primaryGreen,
        fontWeight: FontWeight.w600,
      ),
    ),
  );
}

class OrdersScreen extends StatefulWidget {
  const OrdersScreen({super.key, this.adminMode = false});
  final bool adminMode;
  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  List<Map<String, dynamic>> _orders = [];
  bool _loading = true;
  String? _error;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final path = widget.adminMode ? '/admin/orders' : '/orders';
      final response = _map(
        await context.read<ApiClient>().request(
          'GET',
          path,
          query: {'page': '1', 'limit': '50'},
        ),
      );
      _orders = (response['items'] as List).map(_map).toList();
    } on ApiException catch (e) {
      _error = e.message;
    }
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(widget.adminMode ? 'Manage orders' : 'My orders'),
    ),
    body: _loading
        ? const Center(child: CircularProgressIndicator())
        : _error != null
        ? _ErrorState(
            message: _error!,
            onRetry: _load,
            onSignIn: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const AuthScreen()),
            ),
          )
        : _orders.isEmpty
        ? const Center(
            child: Text('No orders yet. Your order history will appear here.'),
          )
        : RefreshIndicator(
            onRefresh: _load,
            child: ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: _orders.length,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, index) {
                final order = _orders[index];
                return Card(
                  child: ListTile(
                    title: Text('Order ${order['orderNumber']}'),
                    subtitle: Text(
                      '${order['status'].toString().replaceAll('_', ' ')} · ${DateFormat('d MMM yyyy, h:mm a').format(DateTime.parse(order['createdAt'] as String).toLocal())}',
                    ),
                    trailing: Text(
                      _rupees(order['totalMinor']),
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    onTap: () async {
                      await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => OrderDetailScreen(
                            orderId: order['id'] as String,
                            adminMode: widget.adminMode,
                            initialOrder: order,
                          ),
                        ),
                      );
                      await _load();
                    },
                  ),
                );
              },
            ),
          ),
  );
}

class OrderDetailScreen extends StatefulWidget {
  const OrderDetailScreen({
    super.key,
    required this.orderId,
    this.adminMode = false,
    this.initialOrder,
  });
  final String orderId;
  final bool adminMode;
  final Map<String, dynamic>? initialOrder;
  @override
  State<OrderDetailScreen> createState() => _OrderDetailScreenState();
}

class _OrderDetailScreenState extends State<OrderDetailScreen> {
  final Razorpay _razorpay = Razorpay();
  Map<String, dynamic>? _order;
  String? _error;
  bool _busy = false;
  @override
  void initState() {
    super.initState();
    _order = widget.initialOrder;
    _razorpay.on(Razorpay.EVENT_PAYMENT_SUCCESS, _onPaymentSuccess);
    _razorpay.on(Razorpay.EVENT_PAYMENT_ERROR, _onPaymentError);
    _load();
  }

  @override
  void dispose() {
    _razorpay.clear();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final path = widget.adminMode
          ? '/admin/orders/${widget.orderId}'
          : '/orders/${widget.orderId}';
      _order = _map(await context.read<ApiClient>().request('GET', path));
      _error = null;
    } on ApiException catch (e) {
      _error = e.message;
    }
    if (mounted) setState(() {});
  }

  Future<void> _cancel() async {
    final api = context.read<ApiClient>();
    final cart = context.read<CartProvider>();
    setState(() => _busy = true);
    try {
      _order = _map(
        await api.request('POST', '/orders/${widget.orderId}/cancel'),
      );
      if (!mounted) return;
      await cart.load();
    } on ApiException catch (e) {
      if (mounted) _message(e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _advance() async {
    const next = {
      'PLACED': 'CONFIRMED',
      'CONFIRMED': 'PACKED',
      'PACKED': 'OUT_FOR_DELIVERY',
      'OUT_FOR_DELIVERY': 'DELIVERED',
    };
    final target = next[_order!['status']];
    if (target == null) return;
    final api = context.read<ApiClient>();
    setState(() => _busy = true);
    try {
      _order = _map(
        await api.request(
          'PATCH',
          '/admin/orders/${widget.orderId}/status',
          body: {'status': target},
        ),
      );
    } on ApiException catch (e) {
      if (mounted) _message(e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _payOnline() async {
    final api = context.read<ApiClient>();
    final user = context.read<AuthProvider>().user;
    setState(() => _busy = true);
    try {
      final payment = _map(
        await api.request('POST', '/orders/${widget.orderId}/payment'),
      );
      if (!mounted) return;
      _razorpay.open({
        'key': payment['keyId'],
        'amount': _minor(payment['amountMinor']),
        'currency': 'INR',
        'name': 'FreshCart',
        'description': 'Order ${_order!['orderNumber']}',
        'order_id': payment['providerOrderId'],
        'prefill': {'email': user?.email ?? ''},
      });
    } on ApiException catch (e) {
      if (mounted) _message(e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _onPaymentSuccess(PaymentSuccessResponse response) async {
    final paymentId = response.paymentId,
        providerOrderId = response.orderId,
        signature = response.signature;
    if (paymentId == null || providerOrderId == null || signature == null)
      return;
    setState(() => _busy = true);
    try {
      await context.read<ApiClient>().request(
        'POST',
        '/payments/razorpay/verify',
        body: {
          'providerPaymentId': paymentId,
          'providerOrderId': providerOrderId,
          'signature': signature,
        },
      );
      await _load();
      if (mounted) _message('Payment verified by FreshCart.');
    } on ApiException catch (e) {
      if (mounted) _message('Payment confirmation is pending: ${e.message}');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _onPaymentError(PaymentFailureResponse response) => _message(
    'Payment was not completed (${response.code}). You can try again from this order.',
  );
  void _message(String text) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));

  @override
  Widget build(BuildContext context) {
    final order = _order;
    if (order == null)
      return Scaffold(
        appBar: AppBar(title: const Text('Order')),
        body: Center(
          child: _error == null
              ? const CircularProgressIndicator()
              : Text(_error!),
        ),
      );
    final statuses = [
      'PLACED',
      'CONFIRMED',
      'PACKED',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ];
    final current = order['status'] as String;
    final address = _map(order['address']);
    return Scaffold(
      appBar: AppBar(title: Text('Order ${order['orderNumber']}')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    current.replaceAll('_', ' '),
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                      color: current == 'CANCELLED'
                          ? AppColors.discountRed
                          : AppColors.primaryGreen,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Payment: ${order['paymentMethod']} · ${order['paymentStatus']}',
                  ),
                  if (current != 'CANCELLED')
                    ...statuses.map(
                      (s) => ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        leading: Icon(
                          statuses.indexOf(s) <= statuses.indexOf(current)
                              ? Icons.check_circle
                              : Icons.radio_button_unchecked,
                          color:
                              statuses.indexOf(s) <= statuses.indexOf(current)
                              ? AppColors.primaryGreen
                              : Colors.grey,
                        ),
                        title: Text(s.replaceAll('_', ' ')),
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 8),
          const _SectionTitle(title: 'Items'),
          ...(order['items'] as List).map((value) {
            final item = _map(value);
            return ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('${item['name']} × ${item['quantity']}'),
              subtitle: Text(item['unitLabel'] as String),
              trailing: Text(_rupees(item['lineTotalMinor'])),
            );
          }),
          const Divider(),
          _priceRow('Items', order['subtotalMinor']),
          _savingsNote(order['discountMinor']),
          _priceRow('Delivery', order['deliveryFeeMinor']),
          _priceRow('Taxes', order['taxMinor']),
          _priceRow('Total', order['totalMinor'], bold: true),
          const SizedBox(height: 12),
          const _SectionTitle(title: 'Delivering to'),
          Card(
            child: ListTile(
              leading: const Icon(Icons.location_on_outlined),
              title: Text('${address['label']} · ${address['recipientName']}'),
              subtitle: Text(
                '${address['line1']}, ${address['locality']}, ${address['city']} ${address['postalCode']}\n${address['phone']}',
              ),
            ),
          ),
          if (widget.adminMode &&
              current != 'DELIVERED' &&
              current != 'CANCELLED')
            FilledButton(
              onPressed: _busy ? null : _advance,
              child: Text('Advance to next status'),
            ),
          if (widget.adminMode &&
              current == 'DELIVERED' &&
              order['paymentMethod'] == 'COD' &&
              order['paymentStatus'] == 'PENDING')
            OutlinedButton(
              onPressed: _busy
                  ? null
                  : () async {
                      setState(() => _busy = true);
                      try {
                        _order = _map(
                          await context.read<ApiClient>().request(
                            'POST',
                            '/admin/orders/${widget.orderId}/cod-payment',
                          ),
                        );
                      } on ApiException catch (e) {
                        _message(e.message);
                      }
                      if (mounted) setState(() => _busy = false);
                    },
              child: const Text('Mark cash received'),
            ),
          if (!widget.adminMode &&
              current == 'PLACED' &&
              order['paymentMethod'] == 'ONLINE' &&
              order['paymentStatus'] != 'PAID')
            FilledButton(
              onPressed: _busy ? null : _payOnline,
              child: Text(_busy ? 'Please wait…' : 'Pay securely'),
            ),
          if (!widget.adminMode &&
              current == 'PLACED' &&
              order['paymentMethod'] == 'COD')
            OutlinedButton(
              onPressed: _busy ? null : _cancel,
              child: const Text('Cancel order'),
            ),
          if (!widget.adminMode &&
              current == 'PLACED' &&
              order['paymentMethod'] == 'ONLINE')
            const Text(
              'Online orders cannot be cancelled here. Contact support if you need help.',
            ),
        ],
      ),
    );
  }
}

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});
  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController(),
      _email = TextEditingController(),
      _password = TextEditingController();
  bool _register = false, _busy = false;
  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      final auth = context.read<AuthProvider>();
      if (_register) {
        await auth.register(_name.text, _email.text, _password.text);
      } else {
        await auth.login(_email.text, _password.text);
      }
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted)
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(_register ? 'Create account' : 'Sign in')),
    body: Form(
      key: _form,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (_register)
            TextFormField(
              controller: _name,
              decoration: const InputDecoration(labelText: 'Name'),
              validator: (v) =>
                  (v?.trim().isEmpty ?? true) ? 'Enter your name' : null,
            ),
          TextFormField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(labelText: 'Email'),
            validator: (v) =>
                v != null && v.contains('@') ? null : 'Enter a valid email',
          ),
          TextFormField(
            controller: _password,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'Password'),
            validator: (v) => (v?.length ?? 0) >= (_register ? 10 : 1)
                ? null
                : _register
                ? 'Use at least 10 characters'
                : 'Enter your password',
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _busy ? null : _submit,
            child: Text(
              _busy
                  ? 'Please wait…'
                  : _register
                  ? 'Create account'
                  : 'Sign in',
            ),
          ),
          TextButton(
            onPressed: _busy
                ? null
                : () => setState(() => _register = !_register),
            child: Text(
              _register
                  ? 'Already have an account? Sign in'
                  : 'New to FreshCart? Create an account',
            ),
          ),
        ],
      ),
    ),
  );
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.title, this.action});
  final String title;
  final Widget? action;
  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(
        child: Text(
          title,
          style: Theme.of(
            context,
          ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
        ),
      ),
      ?action,
    ],
  );
}

class _ErrorState extends StatelessWidget {
  const _ErrorState({
    required this.message,
    required this.onRetry,
    this.onSignIn,
  });
  final String message;
  final VoidCallback onRetry;
  final VoidCallback? onSignIn;
  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(
            Icons.cloud_off_outlined,
            size: 42,
            color: AppColors.textSecondary,
          ),
          const SizedBox(height: 12),
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 12),
          if (onSignIn != null)
            FilledButton(onPressed: onSignIn, child: const Text('Sign in')),
          OutlinedButton(onPressed: onRetry, child: const Text('Try again')),
        ],
      ),
    ),
  );
}
