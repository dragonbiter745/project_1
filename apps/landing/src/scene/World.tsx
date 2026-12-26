import { Suspense, memo, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { onScrollActivity } from '../lib/scroll';
import { getSim, takeSnapshot } from '../store/sim';
import { TOUCH, useUi, type Quality } from '../store/ui';
import { Animated } from './Animated';
import { CameraRig } from './CameraRig';
import { Effects } from './Effects';
import { frame } from './frame';
import { Interaction } from './Interaction';
import { Lighting } from './Lighting';
import { People } from './People';
import { breathe, prepareWorld } from './prepare';
import { Screens } from './Screens';
import { StaticWorld } from './StaticWorld';
import { Weather } from './Weather';

const DOWN: Record<Quality, Quality> = { high: 'medium', medium: 'low', low: 'low' };
const UP: Record<Quality, Quality> = { low: 'medium', medium: 'high', high: 'high' };
// SMAA keeps edges clean, so 1.5x on retina screens is indistinguishable from 2x at half the fill cost.
const DPR: Record<Quality, [number, number]> = { high: [1, 1.5], medium: [1, 1.25], low: [0.75, 1] };
/** Every density change reallocates the render targets, so there are three levels and they only go down. */
const DENSITY_STEP = 0.5;
/** Steady seconds-long samples needed before a computer is trusted with a heavier preset. */
const STEADY_SAMPLES = 5;

/**
 * Frame-rate driven tuning: pixel density moves first (barely visible), and the quality preset
 * only steps down once density is already at its floor and frames are still slow.
 */
function AdaptiveQuality({ density, setDensity }: { density: number; setDensity: (d: number) => void }) {
  const steady = useRef(0);
  const struggled = useRef(false);
  return (
    <PerformanceMonitor
      factor={1}
      onDecline={() => {
        steady.current = 0;
        struggled.current = true;
        if (density > 0) return setDensity(Math.max(0, density - DENSITY_STEP));
        const s = useUi.getState();
        if (s.autoQuality) s.set({ quality: DOWN[s.quality] });
      }}
      onIncline={() => {
        const s = useUi.getState();
        if (TOUCH || struggled.current || !s.autoQuality || s.quality === 'high' || ++steady.current < STEADY_SAMPLES) return;
        steady.current = 0;
        s.set({ quality: UP[s.quality] });
      }}
    />
  );
}

function SimDriver() {
  useEffect(() => {
    const sim = getSim();
    // Only the panels in explore mode read the snapshot.
    const publish = () => {
      if (useUi.getState().explore) useUi.setState({ snapshot: takeSnapshot(sim, useUi.getState().selection) });
    };
    const sync = () => {
      const s = useUi.getState();
      sim.speed = s.speed;
      sim.crowd = s.crowd;
    };
    sync();
    publish();
    const unsub = useUi.subscribe((s, prev) => {
      sync();
      if (s.explore && !prev.explore) publish();
    });
    const id = window.setInterval(publish, 250);
    return () => {
      unsub();
      window.clearInterval(id);
    };
  }, []);
  // Runs before every other frame callback so the scene reads one consistent tick.
  useFrame((_, dt) => {
    frame.t += dt;
    frame.alpha = getSim().advance(dt);
  }, -2);
  return null;
}

/** Every texture the scene's materials use. */
function sceneTextures(scene: THREE.Scene): Set<THREE.Texture> {
  const out = new Set<THREE.Texture>();
  scene.traverse((o) => {
    const material = (o as THREE.Mesh).material;
    for (const m of Array.isArray(material) ? material : material ? [material] : []) {
      for (const v of Object.values(m)) if (v instanceof THREE.CanvasTexture) out.add(v);
    }
  });
  return out;
}

/**
 * Holds back the first frame until the GPU has every shader and texture. Shaders compile in the
 * background and textures go up one at a time; drawing straight away would do both at once and freeze the page.
 */
function Warmup({ onDone }: { onDone: () => void }) {
  const { gl, scene, camera } = useThree();
  // Taking over the render loop (priority 1) without drawing keeps the canvas idle.
  useFrame(() => undefined, 1);
  useEffect(() => {
    let live = true;
    // Reading back compile logs forces the driver to finish each shader on the spot.
    gl.debug.checkShaderErrors = import.meta.env.DEV;
    const warm = async () => {
      for (const t of sceneTextures(scene)) {
        if (!live) return;
        gl.initTexture(t);
        await breathe();
      }
      if (!live) return;
      useUi.setState({ sceneProgress: 0.85 });
      // Shaders differ by where they draw: compile against an off-screen target like the effects chain uses.
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      gl.setRenderTarget(target);
      const compiled = gl.compileAsync(scene, camera);
      gl.setRenderTarget(null);
      await compiled;
      target.dispose();
    };
    // A failed warm-up only costs a slower first frame.
    warm()
      .catch(() => undefined)
      .then(() => live && onDone());
    return () => {
      live = false;
    };
  }, [gl, scene, camera, onDone]);
  return null;
}

/** Lifts the loading backdrop once real frames are on screen. */
function Reveal() {
  const drawn = useRef(0);
  useFrame(() => {
    if (++drawn.current === 3) useUi.setState({ sceneReady: true, sceneProgress: 1 });
  });
  return null;
}

/** Shadows from the moving crowd refresh every other frame (every third on Low): half the cost of the biggest pass. */
function ShadowCadence() {
  const gl = useThree((s) => s.gl);
  const quality = useUi((s) => s.quality);
  const n = useRef(0);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);
  useFrame(() => {
    n.current++;
    if (n.current % (quality === 'low' ? 3 : 2) === 0) gl.shadowMap.needsUpdate = true;
  });
  return null;
}

/** Memoised: pausing the canvas or changing its density must not re-render the court. */
const Scene = memo(function Scene({ density, setDensity }: { density: number; setDensity: (d: number) => void }) {
  const [warm, setWarm] = useState(false);
  const onWarm = useCallback(() => setWarm(true), []);
  return (
    <>
      <color attach="background" args={['#d6dee4']} />
      {warm && <AdaptiveQuality density={density} setDensity={setDensity} />}
      <SimDriver />
      <Suspense fallback={null}>
        <Lighting />
        <StaticWorld />
        <Screens />
        <Animated />
        <People />
        <Interaction />
        <Weather />
        <CameraRig />
        <ShadowCadence />
        {warm ? (
          <>
            <Effects />
            <Reveal />
          </>
        ) : (
          <Warmup onDone={onWarm} />
        )}
      </Suspense>
    </>
  );
});

/** On a phone the page and the court share one small GPU: while the page is moving, the page gets all of it. */
function usePageMoving(): boolean {
  const [moving, setMoving] = useState(false);
  useEffect(() => (TOUCH ? onScrollActivity(setMoving) : undefined), []);
  return moving;
}

export default function World() {
  const quality = useUi((s) => s.quality);
  const visible = useUi((s) => s.heroVisible);
  const explore = useUi((s) => s.explore);
  const moving = usePageMoving();
  const [density, setDensity] = useState(1);
  const [prepared, setPrepared] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    prepareWorld().then(() => setPrepared(true), setError);
  }, []);
  if (error) throw error;
  if (!prepared) return null;

  const [lo, hi] = DPR[quality];
  return (
    <Canvas
      shadows
      flat
      dpr={Math.min(Math.max(lo, window.devicePixelRatio), lo + (hi - lo) * density)}
      frameloop={visible && (explore || !moving) ? 'always' : 'never'}
      // Pointer positions are read relative to the canvas, so its page offset is not worth tracking on scroll.
      resize={{ scroll: false }}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: 40, near: 0.1, far: 1200, position: [19, 17, 23] }}
      onPointerMissed={() => useUi.getState().select(null)}
    >
      <Scene density={density} setDensity={setDensity} />
    </Canvas>
  );
}
