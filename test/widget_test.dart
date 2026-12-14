import 'package:flutter_test/flutter_test.dart';

import 'package:flutter_application_1/main.dart';

void main() {
  testWidgets('FreshCart explains when its API URL is not configured', (tester) async {
    await tester.pumpWidget(const FreshCartApp());
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    expect(find.textContaining('Backend URL is not configured'), findsOneWidget);
  });
}
