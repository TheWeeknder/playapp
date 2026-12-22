import type { MetaRepository } from '../data/repositories.js';
import { GLASS_LEVELS, type GlassLevel } from '../../shared/ipc.js';

const KEY = 'windowGlass';

/** "Window glass" (D47): Balanced unless the user picked another level; kept in the meta table. */
export class GlassSetting {
  private readonly meta: MetaRepository;

  constructor(meta: MetaRepository) {
    this.meta = meta;
  }

  get(): GlassLevel {
    const saved = this.meta.get(KEY);
    return GLASS_LEVELS.find((level) => level === saved) ?? 'balanced';
  }

  set(level: GlassLevel): GlassLevel {
    this.meta.set(KEY, level);
    return level;
  }
}
