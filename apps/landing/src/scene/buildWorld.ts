import type * as THREE from 'three';
import { SHOP_SLOTS } from '../data/layout';
import { SHOP_BY_ID } from '../data/shops';
import { Batch } from './batch';
import { buildCampus } from './build/campus';
import { buildCourtyard, buildHall } from './build/hall';
import { buildFurniture, buildStations } from './build/furniture';
import { buildShop, type ShopFx } from './build/shops';
import type { MatKey } from './materials';

interface StaticWorld {
  /** The hall, courtyard and plaza: inside the sun's shadow frustum. */
  meshes: Array<{ key: MatKey; geometry: THREE.BufferGeometry }>;
  /** The campus around it: outside the shadow frustum, so it skips the shadow passes entirely. */
  campus: Array<{ key: MatKey; geometry: THREE.BufferGeometry }>;
  fx: Array<{ shopId: string; fx: ShopFx }>;
}

let built: StaticWorld | null = null;

/** Builds the merged static hall in small steps; the caller decides when to pause between them. */
export function* buildSteps(): Generator<void, StaticWorld> {
  if (built) return built;
  const b = new Batch();
  buildHall(b);
  yield;
  buildCourtyard(b);
  yield;
  const fx: StaticWorld['fx'] = [];
  for (const slot of SHOP_SLOTS) {
    fx.push({ shopId: slot.shopId, fx: buildShop(b, slot, SHOP_BY_ID[slot.shopId]!) });
    yield;
  }
  buildFurniture(b);
  yield;
  buildStations(b);
  yield;
  const c = new Batch();
  buildCampus(c);
  yield;
  const meshes = yield* b.build();
  const campus = yield* c.build();
  built = { meshes, campus, fx };
  return built;
}

/** The static hall, built once per page. `prepareWorld` normally has it ready long before the scene asks. */
export function staticWorld(): StaticWorld {
  const steps = buildSteps();
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
