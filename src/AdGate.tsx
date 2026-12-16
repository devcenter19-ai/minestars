import { useEffect, useState } from 'react';
import { showShopInterstitial } from './ads';

/* Panel po zakupie: próbuje pokazać prawdziwy interstitial AdMob (Capacitor),
   a na webie / przy braku wypełnienia lub limicie częstotliwości pokazuje
   zastępcze okno z przyciskiem „POMIŃ”. Niewidzialność gracza liczy serwer. */
export function AdGateOverlay({ seconds, onFinish, onSkip }: { seconds: number; onFinish: () => void; onSkip: () => void }) {
  const [left, setLeft] = useState(seconds);
  const [phase, setPhase] = useState<'loading' | 'native' | 'fallback'>('loading');
  const [reason, setReason] = useState('');
  useEffect(() => { setLeft(seconds); }, [seconds]);
  useEffect(() => {
    let live = true;
    showShopInterstitial()
      .then(r => { if (!live) return; if (r.shown) { setPhase('native'); setReason('native'); } else { setPhase('fallback'); setReason(r.reason); } })
      .catch(() => { if (live) { setPhase('fallback'); setReason('unavailable'); } });
    return () => { live = false; };
  }, []);
  useEffect(() => { if (left <= 0) return; const t = window.setInterval(() => setLeft(v => Math.max(0, v - 1)), 1000); return () => window.clearInterval(t); }, [left > 0]);
  useEffect(() => { if (left <= 0) onFinish(); }, [left <= 0]);
  if (left <= 0) return null;
  const skip = () => { onSkip(); };
  const pct = Math.max(0, Math.min(100, ((seconds - left) / Math.max(1, seconds)) * 100));
  const info = <>Po zakupie jesteś chwilowo niewidoczny na mapie i czacie — wracasz do świata za <b>{left} s</b>.</>;
  let body;
  if (phase === 'loading') body = <><b>REKLAMA</b><p>Ładowanie reklamy AdMob…</p><p>{info}</p><span className="ad-bar"><i style={{ width: pct + '%' }} /></span></>;
  else if (phase === 'native') body = <><b>REKLAMA</b><p>Reklama AdMob (interstitial) została wyświetlona.</p><p>{info}</p><span className="ad-bar"><i style={{ width: pct + '%' }} /></span></>;
  else body = <><b>REKLAMA</b><p>{reason === 'cooldown' ? 'Limit częstotliwości reklam — kolejna reklama za chwilę.' : 'Reklama jest chwilowo niedostępna (brak wypełnienia).'}</p><p>Możesz pominąć okno reklamy. Niewidzialność na mapie i czacie nadal obowiązuje do 30 s.</p><p>{info}</p><span className="ad-bar"><i style={{ width: pct + '%' }} /></span><button type="button" className="inv-close ad-skip" onClick={skip}>POMIŃ</button></>;
  return <div className="ad-overlay" role="status" aria-label="Okno po zakupie"><div className="ad-box">{body}</div></div>;
}
