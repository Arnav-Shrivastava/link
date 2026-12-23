import {
  DEFAULT_SETTINGS,
  settingsSchema,
  type Settings,
  type SettingsPatch,
} from '../../shared/settings';
import { readJson, writeFileAtomic } from './json-file';

export class SettingsStore {
  #settings: Settings;

  constructor(private readonly path: string) {
    // An unreadable or edited file falls back to the defaults, which are the safest options.
    // Settings added since the file was saved take their defaults.
    const saved = readJson(path);
    const parsed = settingsSchema.safeParse(
      saved && typeof saved === 'object' ? { ...DEFAULT_SETTINGS, ...saved } : saved,
    );
    this.#settings = parsed.success ? parsed.data : DEFAULT_SETTINGS;
  }

  get current(): Settings {
    return this.#settings;
  }

  update(patch: SettingsPatch): Settings {
    const next = settingsSchema.parse({ ...this.#settings, ...patch });
    writeFileAtomic(this.path, `${JSON.stringify(next, null, 2)}\n`);
    this.#settings = next;
    return next;
  }
}
