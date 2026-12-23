import type { CapacitorConfig } from '@capacitor/cli';

// The phone apps: the page built by scripts/native.mjs, carried inside. See docs/apps.md.
// A trial build says what goes wrong and lets a computer look inside (scripts/apps/ask.mjs).
const trial = !!process.env.MEDVIND_TRIAL;

const config: CapacitorConfig = {
  loggingBehavior: trial ? 'production' : 'none',
  appId: 'io.github.djboy26.medvind',
  appName: 'Medvind',
  webDir: 'dist-app',
  backgroundColor: '#dfe5e9',
  zoomEnabled: false,
  android: { path: 'apps/android', minWebViewVersion: 111, webContentsDebuggingEnabled: trial },
  ios: { path: 'apps/ios', contentInset: 'never', scrollEnabled: false, webContentsDebuggingEnabled: trial },
  plugins: {
    SplashScreen: { launchAutoHide: false, launchShowDuration: 0, backgroundColor: '#13202c', showSpinner: false },
    SystemBars: { insetsHandling: 'css', style: 'LIGHT' },
  },
};
export default config;
