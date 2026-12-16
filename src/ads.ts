import { Capacitor } from '@capacitor/core';

/* Prawdziwe AdMob (Capacitor, Android/iOS). Na webie zwracamy {shown:false} — UI pokazuje wtedy
   zastępczy panel z przyciskiem „Pomiń”. ID jednostek pochodzą z konsoli AdMob projektu MineStars. */
export const ADMOB_APP_ID = 'ca-app-pub-5943911168758716~5763580761';
export const ADMOB_INTERSTITIAL_ID = 'ca-app-pub-5943911168758716/7653093768';
export const AD_FREQ_MS = 90000; // limit częstotliwości: maks. 1 interstitial na 90 s
export const HIDDEN_MS = 30000; // po zakupie gracz jest niewidoczny 30 s (serwerowy hiddenUntil)

type AdResult = { shown: boolean; reason: 'native' | 'web' | 'cooldown' | 'busy' | 'unavailable' };
let plugin: any = null;
let initialized = false;
let initPromise: Promise<boolean> | null = null;
let lastShownAt = 0;
let busy = false;

const isNative = () => Capacitor.isNativePlatform();
const loadPlugin = async () => {
  if (!plugin) { const m: any = await import('@capacitor-community/admob'); plugin = m.AdMob; }
  return plugin;
};

const preload = async () => {
  try { const AdMob = await loadPlugin(); await AdMob.prepareInterstitial({ adId: ADMOB_INTERSTITIAL_ID }); return true; }
  catch (e) { console.warn('[ads] preload interstitial:', e); return false; }
};

export const initAds = async (): Promise<boolean> => {
  if (!isNative()) return false;
  if (initialized) return true;
  if (!initPromise) {
    initPromise = (async () => {
      try {
        const AdMob = await loadPlugin();
        await AdMob.initialize({});
        initialized = true;
        try {
          const info = await AdMob.requestConsentInfo({});
          if (info && info.status === 'REQUIRED' && info.isConsentFormAvailable) await AdMob.showConsentForm();
        } catch (e) { /* brak formularza zgód (poza EOG) — nie blokuje reklam */ }
        await preload();
      } catch (e) { console.warn('[ads] initialize:', e); initialized = false; }
      finally { initPromise = null; }
      return initialized;
    })();
  }
  return initPromise;
};

export const adsCooldownLeft = () => Math.max(0, AD_FREQ_MS - (Date.now() - lastShownAt));
export const adsInterstitialId = () => ADMOB_INTERSTITIAL_ID;
export const adsAvailable = () => isNative();

/* Pokazuje interstitial po zakupie. Zwraca {shown:false} gdy: web, limit częstotliwości,
   brak wypełnienia / błąd SDK — wtedy klient pokazuje panel z przyciskiem „Pomiń”. */
export const showShopInterstitial = async (): Promise<AdResult> => {
  if (!isNative()) return { shown: false, reason: 'web' };
  if (busy) return { shown: false, reason: 'busy' };
  if (Date.now() - lastShownAt < AD_FREQ_MS) return { shown: false, reason: 'cooldown' };
  busy = true;
  try {
    if (!(await initAds())) return { shown: false, reason: 'unavailable' };
    const AdMob = await loadPlugin();
    await AdMob.prepareInterstitial({ adId: ADMOB_INTERSTITIAL_ID });
    await AdMob.showInterstitial();
    lastShownAt = Date.now();
    return { shown: true, reason: 'native' };
  } catch (e) {
    console.warn('[ads] interstitial:', e);
    return { shown: false, reason: 'unavailable' };
  } finally {
    busy = false;
    if (isNative()) setTimeout(() => { preload(); }, 1500); // przygotuj kolejną reklamę w tle
  }
};
