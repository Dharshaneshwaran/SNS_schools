class Env {
  // Must be THIS computer's LAN IP (not 127.0.0.1 - the phone can't use that).
  // Check with `ipconfig` -> IPv4 Address, then rebuild the app.
  // Phone and computer must be on the SAME Wi-Fi/hotspot network.
  static const String apiBaseUrl = "http://172.20.10.8:5000";
  // In a real app, these might be loaded from a config file or --dart-define
  static const String demoUserEmail = "teacher@sns-erp.local";
  static const String demoUserPassword = "ChangeMe123!";
}
