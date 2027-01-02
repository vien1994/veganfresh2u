import type { health as native } from './healthSource';

/** Browsers have no Health Connect. Nothing past `status` is reached. */
const no = () => Promise.reject(new Error('Health Connect is only on Android'));
export const health: typeof native = {
  status: () => Promise.resolve('none'), granted: () => Promise.resolve([]), ask: () => Promise.resolve(false), openSettings: no, install: no,
  steps: no, weights: no, workouts: no, heart: no, sleep: no,
};
