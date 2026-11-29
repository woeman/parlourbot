type Fn = (event: string, data?: unknown) => void;
const subs = new Set<Fn>();
/** Event a running tutorial listens for to show a hint inside the current step (data: the hint text). */
export const TUTORIAL_HINT_EVENT = '__tutorial-hint';
/** Event a game may emit when the player does something wrong in a lesson (Podrick wags a finger; data: optional line). */
export const TUTORIAL_WRONG_EVENT = '__tutorial-wrong';
export const tutorialBus = {
  emit(event: string, data?: unknown) {
    subs.forEach((f) => f(event, data));
  },
  on(fn: Fn) {
    subs.add(fn);
    return () => subs.delete(fn);
  },
};
