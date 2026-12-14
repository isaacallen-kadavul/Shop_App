import 'package:flutter/foundation.dart';

import 'package:flutter_application_1/models/app_user.dart';
import 'package:flutter_application_1/services/api_client.dart';

class AuthProvider extends ChangeNotifier {
  AuthProvider(this._api, {this.onSessionChanged});
  final ApiClient _api;
  final Future<void> Function()? onSessionChanged;
  AppUser? user;
  bool isLoading = false;
  String? error;
  bool get isSignedIn => user != null;

  Future<void> initialize() async {
    try {
      if (!await _api.hasSession() || !_api.isConfigured) return;
      user = AppUser.fromJson(await _api.getProfile());
      await _api.updateProfile(user!.toJson());
    } on ApiException {
      await _api.clearAuth();
    } on Object {
      // Secure storage can be unavailable in widget tests or on unsupported platforms.
    } finally {
      notifyListeners();
    }
  }

  Future<void> login(String email, String password) => _authenticate('/auth/login', {'email': email.trim(), 'password': password});
  Future<void> register(String name, String email, String password) => _authenticate('/auth/register', {'name': name.trim(), 'email': email.trim(), 'password': password});

  Future<void> _authenticate(String path, Map<String, Object?> body) async {
    isLoading = true;
    error = null;
    notifyListeners();
    try {
      final json = await _api.authRequest(path, body);
      user = AppUser.fromJson(Map<String, dynamic>.from(json['user'] as Map));
      await onSessionChanged?.call();
    } on ApiException catch (e) {
      error = e.message;
      rethrow;
    } finally {
      isLoading = false;
      notifyListeners();
    }
  }

  Future<void> updateName(String name) async {
    final response = Map<String, dynamic>.from(await _api.request('PATCH', '/auth/me', body: {'name': name.trim()}, guest: false) as Map);
    user = AppUser.fromJson(response);
    await _api.updateProfile(user!.toJson());
    notifyListeners();
  }

  Future<void> requestPasswordReset(String email) async => _api.request('POST', '/auth/password/forgot', body: {'email': email.trim()});
  Future<void> resetPassword(String token, String password) async => _api.request('POST', '/auth/password/reset', body: {'token': token.trim(), 'password': password});

  Future<void> logout() async {
    await _api.logout();
    user = null;
    await onSessionChanged?.call();
    notifyListeners();
  }

  Future<void> deleteAccount() async {
    await _api.request('DELETE', '/auth/me', guest: false);
    await _api.clearAuth();
    user = null;
    await onSessionChanged?.call();
    notifyListeners();
  }
}
