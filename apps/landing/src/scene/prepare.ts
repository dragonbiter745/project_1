import { TABLES } from '../data/layout';
import { isScrolling } from '../lib/scroll';
import { getSim } from '../store/sim';
import { TOUCH, useUi } from '../store/ui';
import { buildSteps } from './buildWorld';
import { materialSteps } from './materials';
import { qrMap, terrazzoMaps } from './textures';

/** The crowd walks in for this long before anyone sees it. */
const WARMUP_SECONDS = 75;
/** Well under a frame, so taps, scrolling and animations keep running while the court is built. */
const SLICE_MS = 6;

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Hands the thread back; on a phone it also stays out of the way until the finger has stopped scrolling. */
export async function breathe() {
  do await nextTask();
  while (TOUCH && isScrolling());
}

function* textureSteps(): Generator<void> {
  terrazzoMaps();
  yield;
  for (const t of TABLES) {
    qrMap(t.id);
    yield;
  }
}

function* warmupSteps(): Generator<void> {
  const sim = getSim();
  while (sim.time < WARMUP_SECONDS) {
    sim.step();
    yield;
  }
}

async function run(steps: Generator<void, unknown>) {
  let until = performance.now() + SLICE_MS;
  while (!steps.next().done) {
    if (performance.now() < until) continue;
    await breathe();
    until = performance.now() + SLICE_MS;
  }
  await breathe();
}

let ready: Promise<void> | null = null;

/** Geometry, textures and the opening crowd, all made in slivers of time before the scene mounts. */
export function prepareWorld(): Promise<void> {
  ready ??= (async () => {
    const jobs: Array<[Generator<void, unknown>, number]> = [
      [buildSteps(), 0.4],
      [materialSteps(), 0.55],
      [textureSteps(), 0.6],
      [warmupSteps(), 0.7],
    ];
    for (const [job, progress] of jobs) {
      await run(job);
      useUi.setState({ sceneProgress: progress });
    }
  })();
  return ready;
}
