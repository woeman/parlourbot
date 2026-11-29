type Fn = (event: string, data?: unknown) => void;
const subs = new Set<Fn>();
export const tutorialBus = {
  emit(event: string, data?: unknown) {
    subs.forEach((f) => f(event, data));
  },
  on(fn: Fn) {
    subs.add(fn);
    return () => subs.delete(fn);
  },
};
