import type { CapacitorConfig } from '@capacitor/cli';

/* Adres API dla aplikacji (opcjonalnie): ustaw VITE_API_URL przy buildzie, np.
   VITE_API_URL=https://api.twojadomena.pl npm run build && npx cap sync android
   Wtedy front łączy się z tym serwerem (HTTP/WS) i wpisujemy jego host do allowNavigation. */
const apiUrl = (process.env.VITE_API_URL || '').replace(/\/+$/, '');
let apiHost: string | null = null;
try { if (apiUrl) apiHost = new URL(apiUrl).hostname; } catch {}

const config: CapacitorConfig = {
  appId: 'pl.minestars.app',
  appName: 'MineStars',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    ...(apiUrl ? { cleartext: apiUrl.startsWith('http://') } : {}),
    allowNavigation: [...new Set([...(apiHost ? [apiHost] : []), ...(process.env.CAP_ALLOW_NAVIGATION || '').split(',').map(v => v.trim()).filter(Boolean)])],
  },
  plugins: {
    AdMob: {
      // Prawdziwe jednostki AdMob są ustawione w src/ads.ts oraz android/app/src/main/res/values/strings.xml.
    },
  },
};

export default config;
