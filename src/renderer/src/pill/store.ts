import { create } from 'zustand';
import { IDLE_TASK, type TaskView } from '../../../shared/task';
import { link } from '../ui/link';

interface PillState {
  task: TaskView;
  listening: boolean;
  transcribing: boolean;
  /** A problem with the microphone or a request, shown until the next command. */
  notice: string | null;
}

export const usePill = create<PillState>(() => ({
  task: IDLE_TASK,
  listening: false,
  transcribing: false,
  notice: null,
}));

link.on('task', (task) => {
  usePill.setState({ task });
});
void link.request('task:get').then((task) => {
  usePill.setState({ task });
});
