import { registerGame } from '@/core/registry';
import { PLANNED } from './_planned';

// Placeholders first (keeps room order), then each game's own def.ts replaces its placeholder.
PLANNED.forEach(registerGame);
const defs = import.meta.glob('./*/def.ts', { eager: true }) as Record<string, { default: import('@/core/registry').GameDef }>;
Object.values(defs).forEach((m) => registerGame(m.default));
