class AppUser {
  const AppUser({required this.id, required this.email, required this.name, required this.role});
  final String id;
  final String email;
  final String name;
  final String role;

  factory AppUser.fromJson(Map<String, dynamic> json) => AppUser(
    id: json['id'] as String,
    email: json['email'] as String,
    name: json['name'] as String,
    role: json['role'] as String,
  );

  Map<String, dynamic> toJson() => {'id': id, 'email': email, 'name': name, 'role': role};
}
