import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';

import 'package:flutter_application_1/config/app_config.dart';

class ApiException implements Exception {
  const ApiException(this.message, {this.statusCode, this.code});

  final String message;
  final int? statusCode;
  final String? code;

  @override
  String toString() => message;
}

class ApiClient {
  ApiClient({
    http.Client? client,
    FlutterSecureStorage? storage,
    this.onServiceSessionInvalidated,
  }) : _http = client ?? http.Client(),
       _storage = storage ?? const FlutterSecureStorage();

  static const _accessKey = 'freshcart.access_token';
  static const _refreshKey = 'freshcart.refresh_token';
  static const _guestKey = 'freshcart.guest_token';
  static const _serviceSessionKey = 'freshcart.service_session';
  static const _profileKey = 'freshcart.profile';

  final http.Client _http;
  final FlutterSecureStorage _storage;
  final VoidCallback? onServiceSessionInvalidated;
  Future<String>? _guestSessionRequest;

  bool get isConfigured => AppConfig.apiBaseUrl.trim().isNotEmpty;

  Future<Map<String, dynamic>> getProfile() async {
    final value = await request('GET', '/auth/me', guest: false);
    return Map<String, dynamic>.from(value as Map);
  }

  Future<Map<String, dynamic>?> readProfile() async {
    final json = await _storage.read(key: _profileKey);
    if (json == null) return null;
    try {
      return Map<String, dynamic>.from(jsonDecode(json) as Map);
    } on FormatException {
      return null;
    }
  }

  Future<bool> hasSession() async =>
      await _storage.read(key: _refreshKey) != null;

  Future<dynamic> request(
    String method,
    String path, {
    Map<String, Object?>? body,
    Map<String, String>? query,
    bool guest = false,
    bool retryUnauthorized = true,
  }) async {
    if (!isConfigured) {
      throw const ApiException(
        'Backend URL is not configured. Set API_BASE_URL when building the app.',
        code: 'API_NOT_CONFIGURED',
      );
    }
    final headers = <String, String>{'Accept': 'application/json'};
    final accessToken = await _storage.read(key: _accessKey);
    if (accessToken != null) {
      headers['Authorization'] = 'Bearer $accessToken';
    } else if (guest) {
      headers['X-Guest-Token'] = await _guestToken();
    }
    final serviceSession = await _storage.read(key: _serviceSessionKey);
    if (serviceSession != null) headers['X-Service-Session'] = serviceSession;
    if (body != null) headers['Content-Type'] = 'application/json';
    final uri = _uri(path, query);
    http.Response response;
    try {
      response = await _send(
        method,
        uri,
        headers,
        body,
      ).timeout(const Duration(seconds: 15));
    } on TimeoutException {
      throw const ApiException(
        'The server took too long to respond. Try again.',
      );
    } on http.ClientException {
      throw const ApiException(
        'Could not connect to FreshCart. Check your connection.',
      );
    }
    if (response.statusCode == 401 &&
        retryUnauthorized &&
        accessToken != null) {
      final refreshed = await _refreshSession();
      if (refreshed) {
        return request(
          method,
          path,
          body: body,
          query: query,
          guest: guest,
          retryUnauthorized: false,
        );
      }
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      if (response.statusCode == 403 &&
          (response.body.contains('SERVICE_SESSION_EXPIRED') ||
              response.body.contains('SERVICE_SESSION_REQUIRED'))) {
        await _storage.delete(key: _serviceSessionKey);
        onServiceSessionInvalidated?.call();
      }
      throw _apiError(response);
    }
    if (response.statusCode == 204 || response.body.isEmpty) return null;
    return jsonDecode(response.body);
  }

  Future<Map<String, dynamic>> resolveServiceArea({
    required double latitude,
    required double longitude,
    required double accuracyMeters,
  }) async {
    final value = Map<String, dynamic>.from(
      await request(
            'POST',
            '/service-area/resolve',
            body: {
              'latitude': latitude,
              'longitude': longitude,
              'accuracyMeters': accuracyMeters,
            },
          )
          as Map,
    );
    final token = value['serviceSession']?.toString();
    if (value['eligible'] == true && token != null) {
      await _storage.write(key: _serviceSessionKey, value: token);
    } else {
      await _storage.delete(key: _serviceSessionKey);
    }
    return value;
  }

  Future<void> clearServiceSession() =>
      _storage.delete(key: _serviceSessionKey);

  Future<Map<String, dynamic>> uploadImage({
    required String kind,
    required List<int> bytes,
    required String fileName,
    required String mimeType,
  }) async {
    if (!isConfigured) {
      throw const ApiException(
        'Backend URL is not configured. Set API_BASE_URL when building the app.',
        code: 'API_NOT_CONFIGURED',
      );
    }
    if (kind != 'products' && kind != 'categories') {
      throw ArgumentError.value(
        kind,
        'kind',
        'Expected products or categories',
      );
    }
    if (bytes.isEmpty || bytes.length > 5 * 1024 * 1024) {
      throw const ApiException('Choose an image that is no larger than 5 MB.');
    }
    final allowedMimeTypes = {
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/avif',
    };
    if (!allowedMimeTypes.contains(mimeType)) {
      throw const ApiException('Choose a JPEG, PNG, WebP, or AVIF image.');
    }

    final send = (String token) async {
      final request =
          http.MultipartRequest('POST', _uri('/admin/uploads/$kind', null))
            ..headers['Accept'] = 'application/json'
            ..headers['Authorization'] = 'Bearer $token'
            ..files.add(
              http.MultipartFile.fromBytes(
                'image',
                bytes,
                filename: fileName,
                contentType: MediaType.parse(mimeType),
              ),
            );
      final streamed = await _http
          .send(request)
          .timeout(const Duration(seconds: 60));
      return http.Response.fromStream(
        streamed,
      ).timeout(const Duration(seconds: 60));
    };

    var accessToken = await _storage.read(key: _accessKey);
    if (accessToken == null) {
      throw const ApiException(
        'Sign in as an administrator to upload images.',
        statusCode: 401,
        code: 'UNAUTHORIZED',
      );
    }
    http.Response response;
    try {
      response = await send(accessToken);
      if (response.statusCode == 401 && await _refreshSession()) {
        accessToken = await _storage.read(key: _accessKey);
        if (accessToken != null) response = await send(accessToken);
      }
    } on TimeoutException {
      throw const ApiException('The image upload took too long. Try again.');
    } on http.ClientException {
      throw const ApiException(
        'Could not connect to FreshCart. Check your connection.',
      );
    }
    if (response.statusCode < 200 || response.statusCode >= 300)
      throw _apiError(response);
    return Map<String, dynamic>.from(jsonDecode(response.body) as Map);
  }

  Uri _uri(String path, Map<String, String>? query) {
    final base = AppConfig.apiBaseUrl.trim().replaceFirst(RegExp(r'/+$'), '');
    return Uri.parse('$base$path').replace(queryParameters: query);
  }

  Future<http.Response> _send(
    String method,
    Uri uri,
    Map<String, String> headers,
    Map<String, Object?>? body,
  ) => switch (method) {
    'GET' => _http.get(uri, headers: headers),
    'POST' => _http.post(uri, headers: headers, body: jsonEncode(body ?? {})),
    'PUT' => _http.put(uri, headers: headers, body: jsonEncode(body ?? {})),
    'PATCH' => _http.patch(uri, headers: headers, body: jsonEncode(body ?? {})),
    'DELETE' => _http.delete(
      uri,
      headers: headers,
      body: body == null ? null : jsonEncode(body),
    ),
    _ => throw ArgumentError.value(method, 'method', 'Unsupported HTTP method'),
  };

  ApiException _apiError(http.Response response) {
    try {
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      final error = data['error'] as Map<String, dynamic>?;
      return ApiException(
        error?['message']?.toString() ??
            'Request failed (${response.statusCode}).',
        statusCode: response.statusCode,
        code: error?['code']?.toString(),
      );
    } on Object {
      return ApiException(
        'Request failed (${response.statusCode}).',
        statusCode: response.statusCode,
      );
    }
  }

  Future<String> _guestToken() async {
    final existing = await _storage.read(key: _guestKey);
    if (existing != null) return existing;
    _guestSessionRequest ??= _createGuest();
    try {
      return await _guestSessionRequest!;
    } finally {
      _guestSessionRequest = null;
    }
  }

  Future<String> _createGuest() async {
    try {
      final response = await _http
          .post(
            _uri('/auth/guests', null),
            headers: const {'Accept': 'application/json'},
          )
          .timeout(const Duration(seconds: 15));
      if (response.statusCode != 201) throw _apiError(response);
      final token =
          (jsonDecode(response.body) as Map<String, dynamic>)['guestToken']
              as String;
      await _storage.write(key: _guestKey, value: token);
      return token;
    } on TimeoutException {
      throw const ApiException(
        'The server took too long to respond. Try again.',
      );
    } on http.ClientException {
      throw const ApiException(
        'Could not connect to FreshCart. Check your connection.',
      );
    }
  }

  Future<Map<String, dynamic>> authRequest(
    String path,
    Map<String, Object?> body,
  ) async {
    final headers = <String, String>{
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    };
    final guest = await _storage.read(key: _guestKey);
    if (guest != null) headers['X-Guest-Token'] = guest;
    final response = await _http
        .post(_uri(path, null), headers: headers, body: jsonEncode(body))
        .timeout(const Duration(seconds: 15));
    if (response.statusCode < 200 || response.statusCode >= 300)
      throw _apiError(response);
    final result = Map<String, dynamic>.from(jsonDecode(response.body) as Map);
    await saveSession(result);
    return result;
  }

  Future<void> saveSession(Map<String, dynamic> session) async {
    await _storage.write(
      key: _accessKey,
      value: session['accessToken'] as String,
    );
    await _storage.write(
      key: _refreshKey,
      value: session['refreshToken'] as String,
    );
    await _storage.write(key: _profileKey, value: jsonEncode(session['user']));
  }

  Future<void> updateProfile(Map<String, dynamic> profile) async =>
      _storage.write(key: _profileKey, value: jsonEncode(profile));

  Future<void> logout() async {
    final refresh = await _storage.read(key: _refreshKey);
    if (refresh != null && isConfigured) {
      try {
        await request(
          'POST',
          '/auth/logout',
          body: {'refreshToken': refresh},
          guest: false,
        );
      } on ApiException {
        // Local credentials are cleared even if the server cannot be reached.
      }
    }
    await clearAuth();
  }

  Future<void> clearAuth() async {
    await _storage.delete(key: _accessKey);
    await _storage.delete(key: _refreshKey);
    await _storage.delete(key: _profileKey);
  }

  Future<bool> _refreshSession() async {
    final refreshToken = await _storage.read(key: _refreshKey);
    if (refreshToken == null) return false;
    try {
      final response = await _http
          .post(
            _uri('/auth/refresh', null),
            headers: const {
              'Accept': 'application/json',
              'Content-Type': 'application/json',
            },
            body: jsonEncode({'refreshToken': refreshToken}),
          )
          .timeout(const Duration(seconds: 15));
      if (response.statusCode < 200 || response.statusCode >= 300) {
        await clearAuth();
        return false;
      }
      await saveSession(
        Map<String, dynamic>.from(jsonDecode(response.body) as Map),
      );
      return true;
    } on Object {
      return false;
    }
  }
}
