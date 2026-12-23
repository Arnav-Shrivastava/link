import { PAGES, type Page } from '../../../shared/assistant';
import { Onboarding } from '../settings/Onboarding';
import { SettingsPage } from '../settings/SettingsApp';
import { save, useSettings } from '../settings/store';
import { Button } from '../ui/button';
import { Mark } from '../ui/mark';
import { Activity } from './Activity';
import { Chat } from './Chat';
import { Home } from './Home';
import { Integrations } from './Integrations';
import { MemoryPage } from './MemoryPage';
import { Routines } from './Routines';
import { Study } from './Study';
import { showPage, useHome } from './store';

const money = (usd: number) => (usd > 0 && usd < 0.01 ? 'under $0.01' : `$${usd.toFixed(2)}`);

export function App() {
  const settings = useSettings((state) => state.view);
  const { page, view, notice } = useHome();
  if (!settings || !view) return null;
  if (!settings.settings.onboarded) return <Onboarding view={settings} />;

  const content: Record<Page, React.ReactNode> = {
    Home: <Home />,
    Chat: <Chat />,
    Memory: <MemoryPage />,
    Study: <Study />,
    Routines: <Routines />,
    Integrations: <Integrations />,
    Activity: <Activity />,
    Settings: <SettingsPage view={settings} />,
  };

  return (
    <div className="flex h-full">
      <nav
        aria-label="Main"
        className="flex w-48 shrink-0 flex-col border-r border-line bg-sunken p-3"
      >
        <div className="mb-5 flex items-center gap-2.5 px-2 pt-2 text-lg font-semibold">
          <Mark />
          Link
        </div>
        {PAGES.map((name) => (
          <button
            key={name}
            type="button"
            aria-current={name === page ? 'page' : undefined}
            onClick={() => {
              showPage(name);
            }}
            className={`rounded-lg px-3 py-2 text-left text-sm font-medium transition duration-150 ${name === page ? 'bg-raised text-text' : 'text-muted hover:text-text'}`}
          >
            {name}
          </button>
        ))}
        <p className="mt-auto px-3 pb-1 text-xs leading-relaxed text-muted tabular-nums">
          Estimated OpenAI cost
          <br />
          {money(view.spend.todayUsd)} today
          <br />
          {money(view.spend.monthUsd)} this month
        </p>
      </nav>
      <main className="min-w-0 flex-1 overflow-y-auto px-9 py-8">
        {settings.settings.paused && (
          <div className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-warn bg-raised px-4 py-3 text-sm">
            <p>Link is paused. Reminders wait, and nothing runs.</p>
            <Button onClick={() => void save({ paused: false })}>Resume</Button>
          </div>
        )}
        {(view.problem ?? notice) && (
          <p
            role="alert"
            className="mb-6 rounded-xl border border-danger px-4 py-3 text-sm text-danger"
          >
            {view.problem ?? notice}
          </p>
        )}
        {content[page]}
      </main>
    </div>
  );
}
