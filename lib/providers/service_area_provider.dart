import 'package:flutter/foundation.dart';

class ServiceAreaProvider extends ChangeNotifier {
  bool isEligible = false;

  void setEligible(bool value) {
    isEligible = value;
    notifyListeners();
  }

  void invalidate() => setEligible(false);
}
