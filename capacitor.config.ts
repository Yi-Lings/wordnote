import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.shici.english',
  appName: '词笺',
  webDir: 'dist',
  backgroundColor: '#f8faf8',
  android: {
    allowMixedContent: false,
    backgroundColor: '#f8faf8',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      style: 'LIGHT',
      hidden: false,
      animation: 'NONE',
    },
  },
}

export default config
