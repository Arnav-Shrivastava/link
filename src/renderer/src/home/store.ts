import { create } from 'zustand';
import type { AssistantView, Page } from '../../../shared/assistant';
import type { Outcome } from '../../../shared/ipc';
import { IDLE_TASK, type TaskView } from '../../../shared/task';
import { link } from '../ui/link';

interface HomeState {
  page: Page;
  view: AssistantView | null;
  task: TaskView;
  notice: string | null;
}

export const useHome = create<HomeState>(() => ({
  page: 'Home',
  view: null,
  task: IDLE_TASK,
  notice: null,
}));

link.on('assistant', (view) => {
  useHome.setState({ view });
});
link.on('task', (task) => {
  useHome.setState({ task });
});
link.on('page', (page) => {
  useHome.setState({ page, notice: null });
});
void link.request('assistant:get').then((view) => {
  useHome.setState({ view });
});
void link.request('task:get').then((task) => {
  useHome.setState({ task });
});

export const showPage = (page: Page) => {
  useHome.setState({ page, notice: null });
};

/** Runs a request and shows its message if it did not work. Resolves to whether it did. */
export async function attempt(work: Promise<Outcome>): Promise<boolean> {
  try {
    const result = await work;
    useHome.setState({ notice: result.ok ? null : result.message });
    return result.ok;
  } catch {
    useHome.setState({ notice: 'That did not work. Check what you entered and try again.' });
    return false;
  }
}
