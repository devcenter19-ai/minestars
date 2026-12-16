import React, { useState } from 'react';
import ReactDOM from 'react-dom/client';
import { AdGateOverlay } from '../src/AdGate';

/* Harness smoke-testu: montuje prawdziwy AdGateOverlay (web → fallback z „POMIŃ”). */
function Harness() {
  const [open, setOpen] = useState(true);
  const [events, setEvents] = useState<string[]>([]);
  (window as any).__adEvents = events;
  return (
    <div>
      {open ? (
        <AdGateOverlay
          seconds={30}
          onFinish={() => { setEvents(e => [...e, 'finish']); (window as any).__adFinished = true; setOpen(false); }}
          onSkip={() => { setEvents(e => [...e, 'skip']); (window as any).__adSkipped = true; setOpen(false); }}
        />
      ) : <div id="closed">closed</div>}
    </div>
  );
}
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><Harness /></React.StrictMode>);
