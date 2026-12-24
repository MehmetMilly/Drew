import type { CapacitorConfig } from '@capacitor/cli';

// The Android app is the same page in a shell: `npm run android` builds and copies it in.
const config: CapacitorConfig = {
  appId: 'com.drewgame.app',
  appName: 'Drew',
  webDir: 'dist',
  backgroundColor: '#B4DDEE',
  android: { allowMixedContent: false },
};
export default config;
