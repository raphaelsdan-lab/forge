import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.macroai.app',
  appName: 'Forge',
  webDir: 'dist',
  android: {
    backgroundColor: '#000000',
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      // Texte clair sur fond sombre + variables CSS --safe-area-inset-*
      style: 'DARK',
      insetsHandling: 'css',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_macroai',
      iconColor: '#34D399',
    },
    CapacitorSQLite: {
      androidIsEncryption: false,
    },
  },
};

export default config;
