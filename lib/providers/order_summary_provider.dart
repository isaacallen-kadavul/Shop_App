import 'package:flutter/foundation.dart';

import 'package:flutter_application_1/services/api_client.dart';

class OrderSummaryProvider extends ChangeNotifier {
  OrderSummaryProvider(this._api);
  final ApiClient _api;
  int count = 0;

  Future<void> load() async {
    try {
      final response = Map<String, dynamic>.from(await _api.request('GET', '/orders', query: const {'page': '1', 'limit': '1'}) as Map);
      count = (response['total'] as num).toInt();
    } on ApiException {
      count = 0;
    } finally {
      notifyListeners();
    }
  }
}
