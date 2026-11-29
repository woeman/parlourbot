import { useEffect } from 'preact/hooks';
import { TopBar } from '@/ui/TopBar';
import { Podrick } from '@/podrick/Podrick';
import { RELEASES, hasUnseenNews, markNewsSeen } from './changelog';
import './release.css';

/** A small dot for links to the changelog while its newest entries are unseen on this device. */
export function NewsDot() {
  return hasUnseenNews() ? <span class="news-dot" role="img" aria-label="New" title="Something has changed" /> : null;
}

/** What's new in the house, from CHANGELOG.md. */
export function Changelog() {
  useEffect(() => { markNewsSeen(); }, []);
  return (
    <div class="screen">
      <TopBar title="What’s new" backTo="settings" />
      <main class="content content--narrow stack">
        <div class="podrick-says">
          <Podrick pose="read" size={88} />
          <div class="bubble">The ledger of changes. Newest at the top, where the bad news usually goes.</div>
        </div>
        {RELEASES.map((r) => (
          <section class="panel cl-release" aria-labelledby={`cl-${r.version}`}>
            <h2 id={`cl-${r.version}`}>
              {r.unreleased ? 'Coming soon' : `Version ${r.version}`}
              {r.date && <span class="cl-release__date">{r.date}</span>}
              {r.unreleased && <span class="cl-release__tag">In the workshop</span>}
            </h2>
            {r.unreleased && <p class="muted small" style={{ margin: '0' }}>Being built now. Some of it may already be in the house.</p>}
            {r.groups.map((g) => (
              <div class="cl-group">
                {g.title && <h3>{g.title}</h3>}
                <ul>{g.items.map((i) => <li>{i}</li>)}</ul>
              </div>
            ))}
          </section>
        ))}
        <p class="center"><a class="link-on-bg" href="#/credits">Licences and credits</a></p>
      </main>
    </div>
  );
}
