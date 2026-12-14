# Google Play release checklist

## Before first upload

- Confirm `com.freshcart.app` is available and belongs to the publisher before using it for the first Play upload; Android application IDs cannot be changed after publication.
- Google Play's current target API requirement for a new app/update after 31 August 2026 is Android 16 / API 36. FreshCart is configured to compile and target API 36. Keep Flutter/Android Gradle tooling and installed SDK 36 current.
- Finish and publish `site/privacy.html`, `site/delete-account.html`, and `site/reset-password.html` on HTTPS. Replace `SUPPORT_EMAIL` and `YOUR_API_HOST` placeholders; verify email deletion request and confirmation end to end.
- The app supports account creation, so Play Console needs both an in-app deletion path and the public deletion URL. Complete Data safety deletion questions and ensure the web page can actually submit and confirm deletion.
- Complete the Data safety form from actual collection/SDK behavior, including account and delivery data, order/payment identifiers and Razorpay processing. Attach the privacy policy link to the store listing and in Play Console.
- Grocery purchases are physical goods. Google's payments policy excludes physical goods such as groceries from Play Billing and says Play Billing must not be used for those transactions. Keep checkout for groceries on the configured gateway/COD; do not sell digital features through this flow.
- Set a final application name, app icon, screenshots, feature graphic, store description, support contact, content rating and target audience declaration.
- New mobile app submissions and updates need target API 36 or higher from 31 August 2026. FreshCart is configured with `compileSdk = 36` and `targetSdk = 36`; build and inspect the final bundle after installing Android SDK platform 36.
- Provide at least two valid screenshots across different device types. No store screenshot set is included in the repository yet.
- Check Play Console developer identity and app registration notices before distribution. Android developer-verification protections began rolling out on 30 September 2026 in participating stores and select regions.
- Review all permission declarations and SDK data safety behavior. Current app needs internet access for API/catalog/payment; it does not require precise location or contacts.
- Complete app access instructions for reviewers, including a test account/address and test-mode checkout instructions; never share live gateway or administrator secrets.
- Configure Play App Signing and protect the upload keystore plus passwords. `android/key.properties.example` is blank. Keep the real `android/key.properties` and `.jks` out of source control and back them up securely.

Create the upload keystore once on a trusted workstation (do not regenerate it for updates):

```powershell
keytool -genkeypair -v -keystore android/upload-keystore.jks -alias freshcart-upload -keyalg RSA -keysize 2048 -validity 10000
Copy-Item android/key.properties.example android/key.properties
```

Fill `android/key.properties` with the keystore password, key password, alias `freshcart-upload`, and `storeFile=../upload-keystore.jks` (the path is resolved from the Android app module directory; the command above creates the keystore in `android/`). Keep the keystore and both passwords in a protected backup. Enroll in Play App Signing and upload this key as the upload key; Google holds the app signing key.

Policy references checked on 21 October 2026: [target API level requirements](https://support.google.com/googleplay/android-developer/answer/11926878), [account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111), [Data safety requirements](https://support.google.com/googleplay/android-developer/answer/10787469), [payments policy](https://support.google.com/googleplay/android-developer/answer/9858738), [store listing asset requirements](https://support.google.com/googleplay/android-developer/answer/9866151), and [Android developer verification rollout](https://developer.android.com/blog/posts/android-developer-verification-rolling-out-to-all-developers-on-play-console-and-android-developer-console). Recheck these pages and Play Console notices before submitting.

## Build and verify

1. `flutter pub get`
2. `flutter analyze`
3. `flutter test`
4. `flutter build appbundle --release --dart-define=API_BASE_URL=https://<API_DOMAIN>/api/v1 --obfuscate --split-debug-info=build/symbols --build-name=<version> --build-number=<integer>`
5. Confirm `build/app/outputs/bundle/release/app-release.aab` is signed with the upload key, install/test a release build on physical Android devices, and retain split-debug symbols for crash diagnosis.
6. Increase build number for every upload. Use Play internal testing, then closed testing, before production rollout. Complete pre-launch report, crash-free review, payment/webhook checks and order cancellation support policy.
7. In Play Console, upload AAB, complete App content/Data safety/deletion, content rating, target audience, ads declaration, app access, privacy policy, store listing and pricing/distribution screens; resolve policy/pre-launch errors and submit for review.

## Release operations

- Verify API TLS, database backup/restore, email links, CORS, COD toggle, tax settings and gateway webhooks before release.
- Use Razorpay test credentials and webhook during QA; move to live values only in hosting secrets after merchant onboarding and end-to-end live readiness checks.
- Store the exact AAB, version/build, source revision, signing key recovery location and matching debug symbols for each release.
- Review current Play Console policy notices before each submission because policy deadlines and declarations can change.
