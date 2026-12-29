const { origin } = require('./server.cjs')
const server = origin(process.env.EXPO_PUBLIC_API_URL)
module.exports = {
  name: 'NEXBOARD',
  slug: 'nexboard',
  scheme: 'nexboard',
  version: '1.0.1',
  icon: './icon.png',
  userInterfaceStyle: 'light',
  extra: { server },
  ios: { bundleIdentifier: 'app.nexboard.mobile', supportsTablet: true },
  android: {
    package: 'app.nexboard.mobile',
    versionCode: 2,
    softwareKeyboardLayoutMode: 'resize',
    allowBackup: false,
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    ['expo-splash-screen', { image: './icon.png', imageWidth: 140, backgroundColor: '#1C2526' }],
    ['expo-build-properties', { android: { usesCleartextTraffic: server.startsWith('http:') } }],
  ],
}
