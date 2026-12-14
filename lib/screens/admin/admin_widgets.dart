import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/services/api_client.dart';

Future<String?> pickAndUploadAdminImage(BuildContext context, String kind) async {
  final picked = await ImagePicker().pickImage(
    source: ImageSource.gallery,
    maxWidth: 1800,
    maxHeight: 1800,
    imageQuality: 85,
  );
  if (picked == null) return null;
  if (!context.mounted) return null;
  final extension = picked.name.split('.').last.toLowerCase();
  final mimeType = switch (extension) {
    'jpg' || 'jpeg' => 'image/jpeg',
    'png' => 'image/png',
    'webp' => 'image/webp',
    'avif' => 'image/avif',
    _ => null,
  };
  if (mimeType == null) throw const ApiException('Choose a JPEG, PNG, WebP, or AVIF image.');
  final result = await context.read<ApiClient>().uploadImage(
    kind: kind,
    bytes: await picked.readAsBytes(),
    fileName: picked.name,
    mimeType: mimeType,
  );
  return result['imageUrl'] as String;
}

int? parseRupeesToMinor(String value) {
  final amount = double.tryParse(value.trim());
  if (amount == null || !amount.isFinite || amount < 0 || amount > 21474836.47) return null;
  return (amount * 100).round();
}

String formatMinorAsRupees(Object? value) {
  final minor = value is num ? value.toInt() : 0;
  return '₹${(minor / 100).toStringAsFixed(2)}';
}

void showAdminMessage(BuildContext context, String message) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
}

class AdminErrorState extends StatelessWidget {
  const AdminErrorState({super.key, required this.message, required this.onRetry});
  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text(message, textAlign: TextAlign.center),
        const SizedBox(height: 12),
        OutlinedButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh), label: const Text('Retry')),
      ]),
    ),
  );
}

Map<String, dynamic> adminMap(Object? value) => Map<String, dynamic>.from(value as Map);
