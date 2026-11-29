import './art.css';
import { useEffect, useState } from 'preact/hooks';
import { Podrick } from '@/podrick/Podrick';
import { IconClose } from '@/ui/icons';
import { useArtChain } from './probe';
import { scenePath } from './paths';

let dismissed = false;

/** A small notice when the device is offline. Everything still works; Podrick merely feels obliged to mention it. */
export function OfflineBanner() {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const [hidden, setHidden] = useState(dismissed);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  if (online || hidden) return null;
  return <OfflineNotice onClose={() => { dismissed = true; setHidden(true); }} />;
}

function OfflineNotice({ onClose }: { onClose: () => void }) {
  const bg = useArtChain([scenePath('offline')]);
  return (
    <div class="offline" role="status">
      {bg && <img class="offline__bg" src={bg} alt="" aria-hidden="true" />}
      <Podrick pose="umbrella" size={64} label="" />
      <p><strong>Offline.</strong> Every game still works. Unlike the guttering.</p>
      <button class="iconbtn bubble__close" aria-label="Close" onClick={onClose}><IconClose /></button>
    </div>
  );
}
