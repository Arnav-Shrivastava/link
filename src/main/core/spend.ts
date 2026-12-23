import { z } from 'zod';
import type { Collection } from './store';

export const spendSchema = z.strictObject({
  /** A local date, such as 2026-12-23. */
  id: z.string(),
  usd: z.number().nonnegative(),
  calls: z.int().nonnegative(),
});
export type SpendDay = z.infer<typeof spendSchema>;

export interface SpendView {
  todayUsd: number;
  monthUsd: number;
}

const pad = (value: number) => String(value).padStart(2, '0');
export const localDay = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Adds up estimated costs and refuses new calls once a cap is reached. */
export class SpendGuard {
  constructor(
    private readonly days: Collection<SpendDay>,
    private readonly caps: () => { dailyCapUsd: number; monthlyCapUsd: number },
    private readonly now: () => Date = () => new Date(),
    private readonly onChange: () => void = () => undefined,
  ) {}

  get view(): SpendView {
    const today = localDay(this.now());
    return {
      todayUsd: this.days.get(today)?.usd ?? 0,
      monthUsd: this.days
        .all()
        .filter((day) => day.id.startsWith(today.slice(0, 7)))
        .reduce((sum, day) => sum + day.usd, 0),
    };
  }

  /** Called before every paid request. One request can still end a little above the cap. */
  check(): void {
    const { dailyCapUsd, monthlyCapUsd } = this.caps();
    const { todayUsd, monthUsd } = this.view;
    if (todayUsd >= dailyCapUsd) {
      throw new Error('Link has reached your daily spending cap. You can change it in Settings.');
    }
    if (monthUsd >= monthlyCapUsd) {
      throw new Error('Link has reached your monthly spending cap. You can change it in Settings.');
    }
  }

  add(usd: number): void {
    const id = localDay(this.now());
    const day = this.days.get(id);
    this.days.put({ id, usd: (day?.usd ?? 0) + usd, calls: (day?.calls ?? 0) + 1 });
    this.onChange();
  }
}
