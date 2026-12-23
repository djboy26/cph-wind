import type { CapacitorConfig } from '@capacitor/cli';

// The phone apps: the page built by scripts/native.mjs, carried inside. See docs/apps.md.
const config: CapacitorConfig = {
  appId: 'io.github.djboy26.medvind',
  appName: 'Medvind',
  webDir: 'dist-app',
  backgroundColor: '#dfe5e9',
  zoomEnabled: false,
  android: { path: 'apps/android', minWebViewVersion: 111 },
  ios: { path: 'apps/ios', contentInset: 'never', scrollEnabled: false },
  plugins: {
    SplashScreen: { launchAutoHide: false, launchShowDuration: 0, backgroundColor: '#13202c', showSpinner: false },
    SystemBars: { insetsHandling: 'css', style: 'LIGHT' },
  },
};
export default config;
