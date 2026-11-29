import { useStore } from '@/core/store';
import { speechStore, hush } from './speech';
import { Podrick } from './Podrick';
import { IconClose } from '@/ui/icons';

export function PodrickDock() {
  const s = useStore(speechStore);
  if (!s) return null;
  return (
    <div class={`podrick-dock ${s.dock === 'top' ? 'podrick-dock--top' : ''} ${s.compact ? 'podrick-dock--compact' : ''}`} aria-live="polite">
      <div class="podrick-dock__inner" key={s.id}>
        <Podrick pose={s.pose} size={84} />
        <div class="bubble">
          {s.dismissible && (
            <button class="iconbtn bubble__close" aria-label="Close" onClick={hush}><IconClose /></button>
          )}
          <div style={{ paddingRight: s.dismissible ? '24px' : '0' }}>{s.text}</div>
          {s.footer && <div class="tut-progress">{s.footer}</div>}
          {s.actions && (
            <div class="bubble__actions">
              {s.actions.map((a) => (
                <button class={`btn btn--small ${a.primary ? 'btn--primary' : ''}`} onClick={a.onClick}>{a.label}</button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
