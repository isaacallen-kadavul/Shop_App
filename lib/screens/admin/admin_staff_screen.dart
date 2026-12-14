import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/screens/admin/admin_widgets.dart';
import 'package:flutter_application_1/services/api_client.dart';

class AdminStaffScreen extends StatefulWidget {
  const AdminStaffScreen({super.key});
  @override
  State<AdminStaffScreen> createState() => _AdminStaffScreenState();
}

class _AdminStaffScreenState extends State<AdminStaffScreen> {
  List<Map<String, dynamic>> _users = [];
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
      final result =
          await context.read<ApiClient>().request('GET', '/admin/staff')
              as List;
      _users = result
          .map((row) => Map<String, dynamic>.from(row as Map))
          .toList();
    } on ApiException catch (error) {
      _error = error.message;
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _setRole(Map<String, dynamic> user, String role) async {
    try {
      await context.read<ApiClient>().request(
        'PATCH',
        '/admin/staff/${user['id']}/role',
        body: {'role': role},
      );
      await _load();
    } on ApiException catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(error.message)));
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Branch staff access')),
    body: _loading
        ? const Center(child: CircularProgressIndicator())
        : _error != null
        ? AdminErrorState(message: _error!, onRetry: _load)
        : RefreshIndicator(
            onRefresh: _load,
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                const Card(
                  child: Padding(
                    padding: EdgeInsets.all(14),
                    child: Text(
                      'Staff must first register a normal FreshCart account. Role changes apply immediately; active refresh sessions are revoked. Only the Super Admin can change roles.',
                    ),
                  ),
                ),
                ..._users.map((user) {
                  final branch = user['branch'] is Map
                      ? Map<String, dynamic>.from(user['branch'] as Map)
                      : null;
                  final role = user['role']?.toString() ?? 'USER';
                  final shownRole = role == 'ADMIN'
                      ? 'SUPER_ADMIN'
                      : role == 'BRANCH_ADMIN' && branch?['key'] == 'branch-1'
                      ? 'BRANCH_1_STAFF'
                      : role == 'BRANCH_ADMIN' && branch?['key'] == 'branch-2'
                      ? 'BRANCH_2_STAFF'
                      : role;
                  return Card(
                    child: ListTile(
                      title: Text(user['name']?.toString() ?? ''),
                      subtitle: Text(
                        '${user['email']} · ${branch?['name'] ?? role}',
                      ),
                      trailing: DropdownButton<String>(
                        value:
                            const {
                              'USER',
                              'SUPER_ADMIN',
                              'BRANCH_1_STAFF',
                              'BRANCH_2_STAFF',
                            }.contains(shownRole)
                            ? shownRole
                            : 'USER',
                        items: const [
                          DropdownMenuItem(
                            value: 'USER',
                            child: Text('Customer'),
                          ),
                          DropdownMenuItem(
                            value: 'BRANCH_1_STAFF',
                            child: Text('Branch 1 staff'),
                          ),
                          DropdownMenuItem(
                            value: 'BRANCH_2_STAFF',
                            child: Text('Branch 2 staff'),
                          ),
                          DropdownMenuItem(
                            value: 'SUPER_ADMIN',
                            child: Text('Super Admin'),
                          ),
                        ],
                        onChanged: (value) {
                          if (value != null && value != role) {
                            _setRole(user, value);
                          }
                        },
                      ),
                    ),
                  );
                }),
              ],
            ),
          ),
  );
}
