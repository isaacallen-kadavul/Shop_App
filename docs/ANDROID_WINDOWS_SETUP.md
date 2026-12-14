# Flutter and Android setup on Windows

FreshCart supports Flutter on Windows with the Android SDK managed by Android Studio. This setup uses a physical Android phone; an emulator is not required.

## SDK locations and tools

- Flutter stable SDK: `D:\flutter`
- Android SDK: `%LOCALAPPDATA%\Android\Sdk`
- Java: Android Studio's bundled JBR at `C:\Program Files\Android\Android Studio\jbr`
- Required Android packages: Platform 36, Build Tools 36.0.0, Platform Tools, and Command-line Tools (latest)

Use the official [Flutter SDK archive](https://docs.flutter.dev/install/archive) for Flutter stable `3.47.5` on Windows. Its release metadata lists SHA-256 `0ccd71931f49c2fbe394b1eeb6d79af3d624058a043ea0d03d34160581624fb8`. Verify the downloaded archive with `Get-FileHash <archive-path> -Algorithm SHA256` before extracting it to `D:\flutter`; do not use an archive whose checksum differs.

In PowerShell, persist these locations for the current Windows user and add the command-line tools to the user PATH without replacing other PATH entries:

```powershell
$flutterSdk = 'D:\flutter'
$androidSdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$javaHome = 'C:\Program Files\Android\Android Studio\jbr'
[Environment]::SetEnvironmentVariable('ANDROID_HOME', $androidSdk, 'User')
[Environment]::SetEnvironmentVariable('ANDROID_SDK_ROOT', $androidSdk, 'User')
[Environment]::SetEnvironmentVariable('JAVA_HOME', $javaHome, 'User')
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$requiredPaths = @("$flutterSdk\bin", "$androidSdk\platform-tools", "$androidSdk\cmdline-tools\latest\bin")
foreach ($entry in $requiredPaths) {
  if (($userPath -split ';') -notcontains $entry) { $userPath = "$userPath;$entry" }
}
[Environment]::SetEnvironmentVariable('Path', $userPath, 'User')
```

Open a new terminal and verify:

```powershell
flutter --version
dart --version
sdkmanager --list_installed
flutter doctor --android-licenses
flutter doctor -v
adb version
```

The release build uses Android API 36. If Android Studio's SDK Manager is used later, keep Android SDK Platform 36, Build Tools 36.0.0, Platform Tools, and Command-line Tools installed.

## Flutter plugin symlink support

On Windows, `flutter pub get` may need to create plugin links. If Flutter reports that symlink support is unavailable, enable **Developer Mode** in **Settings → System → For developers**, then restart the terminal and run `flutter pub get` again. This is a Windows file-system permission setting; it does not require virtualization, WSL2, Docker, or an Android Emulator.

## Run against a phone

On the phone, open **Settings → About phone** and tap **Build number** seven times. In **Developer options**, enable **USB debugging**, connect a data-capable USB cable, unlock the phone, and accept the computer authorization prompt.

From the repository root:

```powershell
adb devices -l
flutter devices
flutter run --device-id <device-id> --dart-define=API_BASE_URL=http://<computer-lan-ip>:3000/api/v1
```

Start the backend on the PC and use its private-LAN IPv4 address, not `localhost` or `127.0.0.1`. Keep the phone and PC on the same trusted Wi-Fi network and allow inbound port 3000 only on the Windows **Private** network profile. Before using this over a network, confirm the phone browser can open `http://<computer-lan-ip>:3000/api/v1/health`. Use the hosted HTTPS endpoint for remote tests and releases; Android cleartext HTTP is development-only.

If ADB says `unauthorized`, unlock the phone and approve its RSA dialog. If no device appears, try a data cable/port and install the handset manufacturer's Windows USB driver if it needs one. No emulator or virtualization is required.
