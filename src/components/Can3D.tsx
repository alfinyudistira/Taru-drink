import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import type { MotionValue } from 'framer-motion';

export interface Can3DProps {
  frontSrc?: string;
  backSrc?: string;
  preloadSrcs?: string[];
  rotY: MotionValue<number>;
  pointerX?: MotionValue<number>;
}

// Bentuk asli kaleng 330 ml TARU (sesuai kartu "Pilih kalengmu")
const R = 0.88;
const BODY_H = 2.88;
const HALF_H = BODY_H / 2;
const STATIC_DROPLETS = 220;
const DRIPPING_DROPS = 24;

const textureCache = new Map<string, THREE.Texture>();
const loader = new THREE.TextureLoader();

function setupCroppedTexture(raw: THREE.Texture) {
  const t = raw.clone();
  t.needsUpdate = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.repeat.set(0.864, 0.70);
  t.offset.set(0.068, 0.105);
  return t;
}

function loadCropped(url: string, onDone: (tex: THREE.Texture) => void) {
  const cached = textureCache.get(url);
  if (cached) {
    onDone(cached);
    return;
  }
  loader.load(
    url,
    (raw) => {
      const processed = setupCroppedTexture(raw);
      raw.dispose();
      textureCache.set(url, processed);
      onDone(processed);
    },
    undefined,
    () => {
      /* abaikan jika gagal */
    },
  );
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface DripState {
  angle: number;
  y: number;
  speed: number;
  size: number;
  phase: number;
}

function CondensationDroplets() {
  const staticRef = useRef<THREE.InstancedMesh>(null);
  const dripRef = useRef<THREE.InstancedMesh>(null);

  const geo = useMemo(() => new THREE.SphereGeometry(1, 14, 10), []);
  const mat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0.02,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.015,
        transparent: true,
        opacity: 0.44,
        envMapIntensity: 3.2,
        depthWrite: false,
      }),
    [],
  );

  const drips = useMemo<DripState[]>(() => {
    const rand = mulberry32(987654321);
    return Array.from({ length: DRIPPING_DROPS }, () => ({
      angle: rand() * Math.PI * 2,
      y: HALF_H - 0.14 - rand() * (BODY_H - 0.45),
      speed: 0.12 + rand() * 0.24,
      size: 0.022 + rand() * 0.02,
      phase: rand() * Math.PI * 2,
    }));
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const mesh = staticRef.current;
    if (!mesh) return;

    const rand = mulberry32(20270102);
    for (let i = 0; i < STATIC_DROPLETS; i++) {
      const angle = rand() * Math.PI * 2;
      const y = (rand() * 2 - 1) * (HALF_H - 0.1);
      const isBig = rand() > 0.8;
      const base = isBig ? 0.02 + rand() * 0.022 : 0.008 + rand() * 0.012;
      const stretchY = isBig ? 1.2 + rand() * 0.38 : 1.0 + rand() * 0.16;
      const dist = R + base * 0.14;

      dummy.position.set(Math.sin(angle) * dist, y, Math.cos(angle) * dist);
      dummy.rotation.set(0, angle, 0);
      dummy.scale.set(base, base * stretchY, base * 0.44);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [dummy]);

  useFrame((state, delta) => {
    const mesh = dripRef.current;
    if (!mesh) return;

    const dt = Math.min(0.05, delta);
    const t = state.clock.elapsedTime;

    for (let i = 0; i < drips.length; i++) {
      const d = drips[i];
      if (!d) continue;

      const pulse = 0.32 + 0.68 * Math.pow(Math.max(0, Math.sin(t * 0.95 + d.phase)), 2);
      d.y -= d.speed * pulse * dt;

      if (d.y < -HALF_H + 0.08) {
        d.y = HALF_H - 0.12;
        d.angle = (d.angle + 1.37) % (Math.PI * 2);
      }

      const wobbleAngle = d.angle + Math.sin(d.y * 9 + d.phase) * 0.012;
      const stretch = 1.48 + pulse * 0.56;
      const dist = R + d.size * 0.18;

      dummy.position.set(Math.sin(wobbleAngle) * dist, d.y, Math.cos(wobbleAngle) * dist);
      dummy.rotation.set(0, wobbleAngle, 0);
      dummy.scale.set(d.size * 0.9, d.size * stretch, d.size * 0.48);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  });

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  return (
    <>
      <instancedMesh ref={staticRef} args={[geo, mat, STATIC_DROPLETS]} renderOrder={2} />
      <instancedMesh ref={dripRef} args={[geo, mat, DRIPPING_DROPS]} renderOrder={3} />
    </>
  );
}

function CanModel({ frontSrc, backSrc, preloadSrcs, rotY, pointerX }: Can3DProps) {
  const group = useRef<THREE.Group>(null);
  const [frontMap, setFrontMap] = useState<THREE.Texture | null>(
    () => (frontSrc ? textureCache.get(frontSrc) ?? null : null),
  );
  const [backMap, setBackMap] = useState<THREE.Texture | null>(
    () => (backSrc ? textureCache.get(backSrc) ?? null : null),
  );

  useEffect(() => {
    if (!preloadSrcs?.length) return;
    for (const url of preloadSrcs) {
      if (url && !textureCache.has(url)) {
        loadCropped(url, () => {});
      }
    }
  }, [preloadSrcs]);

  useEffect(() => {
    let active = true;
    if (frontSrc) {
      loadCropped(frontSrc, (tex) => {
        if (active) setFrontMap(tex);
      });
    }
    return () => {
      active = false;
    };
  }, [frontSrc]);

  useEffect(() => {
    let active = true;
    if (backSrc) {
      loadCropped(backSrc, (tex) => {
        if (active) setBackMap(tex);
      });
    }
    return () => {
      active = false;
    };
  }, [backSrc]);

  const topGeo = useMemo(() => {
    const pts = [
      new THREE.Vector2(R, HALF_H - 0.01),
      new THREE.Vector2(0.865, HALF_H + 0.07),
      new THREE.Vector2(0.81, HALF_H + 0.19),
      new THREE.Vector2(0.73, HALF_H + 0.30),
      new THREE.Vector2(0.71, HALF_H + 0.35),
      new THREE.Vector2(0.745, HALF_H + 0.40),
      new THREE.Vector2(0.75, HALF_H + 0.45),
      new THREE.Vector2(0.72, HALF_H + 0.475),
      new THREE.Vector2(0.685, HALF_H + 0.45),
      new THREE.Vector2(0.67, HALF_H + 0.385),
      new THREE.Vector2(0.635, HALF_H + 0.375),
      new THREE.Vector2(0.0, HALF_H + 0.375),
    ];
    return new THREE.LatheGeometry(pts, 80);
  }, []);

  const bottomGeo = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, -HALF_H - 0.33),
      new THREE.Vector2(0.46, -HALF_H - 0.31),
      new THREE.Vector2(0.62, -HALF_H - 0.365),
      new THREE.Vector2(0.665, -HALF_H - 0.365),
      new THREE.Vector2(0.72, -HALF_H - 0.30),
      new THREE.Vector2(0.81, -HALF_H - 0.16),
      new THREE.Vector2(0.865, -HALF_H - 0.05),
      new THREE.Vector2(R, -HALF_H + 0.01),
    ];
    return new THREE.LatheGeometry(pts, 80);
  }, []);

  const chromeMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#e8e8e6',
        metalness: 0.94,
        roughness: 0.15,
        envMapIntensity: 1.65,
      }),
    [],
  );

  const rimMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#c2c2bf',
        metalness: 0.9,
        roughness: 0.25,
        envMapIntensity: 1.35,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      topGeo.dispose();
      bottomGeo.dispose();
      chromeMat.dispose();
      rimMat.dispose();
    };
  }, [topGeo, bottomGeo, chromeMat, rimMat]);

  useFrame((state, delta) => {
    if (!group.current) return;

    const dt = Math.min(1, delta * 8);
    const t = state.clock.elapsedTime;
    group.current.rotation.y = -THREE.MathUtils.degToRad(rotY.get());

    const px = pointerX ? pointerX.get() - 0.5 : 0;
    // Posisi lurus gagah dengan sedikit tilt halus mengikuti sentuhan/cursor
    group.current.rotation.x = THREE.MathUtils.lerp(
      group.current.rotation.x,
      0.035 + px * 0.05 + Math.sin(t * 0.9) * 0.012,
      dt,
    );
    group.current.rotation.z = THREE.MathUtils.lerp(
      group.current.rotation.z,
      px * 0.045 + Math.cos(t * 0.7) * 0.01,
      dt,
    );

    group.current.position.y = Math.sin(t * 1.35) * 0.035;
  });

  const lidY = HALF_H + 0.382;

  return (
    <group ref={group}>
      <mesh>
        <cylinderGeometry args={[R, R, BODY_H, 80, 1, true, -Math.PI / 2, Math.PI]} />
        <meshPhysicalMaterial
          map={frontMap}
          color={frontMap ? '#ffffff' : '#1f1f1f'}
          roughness={0.2}
          metalness={0.2}
          clearcoat={1.0}
          clearcoatRoughness={0.09}
          envMapIntensity={1.2}
        />
      </mesh>

      <mesh>
        <cylinderGeometry args={[R, R, BODY_H, 80, 1, true, Math.PI / 2, Math.PI]} />
        <meshPhysicalMaterial
          map={backMap}
          color={backMap ? '#ffffff' : '#1f1f1f'}
          roughness={0.2}
          metalness={0.2}
          clearcoat={1.0}
          clearcoatRoughness={0.09}
          envMapIntensity={1.2}
        />
      </mesh>

      <CondensationDroplets />

      <mesh geometry={topGeo} material={chromeMat} />
      <mesh geometry={bottomGeo} material={chromeMat} />

      <mesh position={[0, lidY, 0]} rotation={[-Math.PI / 2, 0, 0]} material={rimMat}>
        <ringGeometry args={[0.56, 0.625, 64]} />
      </mesh>
      <mesh position={[0, lidY + 0.004, -0.22]} rotation={[-Math.PI / 2, 0, 0]} material={rimMat}>
        <circleGeometry args={[0.17, 32]} />
      </mesh>
      <mesh position={[0, lidY + 0.015, 0.02]} material={chromeMat}>
        <cylinderGeometry args={[0.045, 0.055, 0.03, 24]} />
      </mesh>
      <group position={[0, lidY + 0.022, 0.14]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
          <torusGeometry args={[0.11, 0.022, 16, 36]} />
        </mesh>
        <mesh position={[0, 0, -0.11]} material={chromeMat}>
          <boxGeometry args={[0.15, 0.022, 0.18]} />
        </mesh>
      </group>
    </group>
  );
}

export default function Can3D(props: Can3DProps) {
  return (
    <div className="h-full w-full">
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0.08, 6.45], fov: 32 }}
        gl={{
          alpha: true,
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        style={{ background: 'transparent', width: '100%', height: '100%' }}
      >
        <ambientLight intensity={0.2} />
        <directionalLight position={[5.5, 7, 5]} intensity={2.5} color="#ffffff" />
        <directionalLight position={[-6.5, 2, 3]} intensity={1.15} color="#ffdcb5" />
        <directionalLight position={[0, -4.5, 3.5]} intensity={1.1} color="#f5f5f5" />
        <directionalLight position={[-2.5, 3, -6]} intensity={1.5} color="#e6f2ff" />

        <Environment resolution={256} frames={1}>
          <Lightformer form="rect" intensity={6.2} color="#ffffff" scale={[0.85, 12, 1]} position={[3.3, 1, 4.0]} target={[0, 0, 0]} />
          <Lightformer form="rect" intensity={4.5} color="#f0f6ff" scale={[0.6, 11, 1]} position={[-4.2, 1.5, 2.2]} target={[0, 0, 0]} />
          <Lightformer form="rect" intensity={0.05} color="#09090b" scale={[2.5, 12, 1]} position={[5.5, 0, -0.5]} target={[0, 0, 0]} />
          <Lightformer form="rect" intensity={0.05} color="#09090b" scale={[2.5, 12, 1]} position={[-5.5, 0, -1.0]} target={[0, 0, 0]} />
          <Lightformer form="ring" intensity={3.2} color="#ffffff" scale={5.8} position={[0, 6.5, 0]} rotation={[Math.PI / 2, 0, 0]} />
          <Lightformer form="rect" intensity={2.2} color="#e8e8e6" scale={[8, 8, 1]} position={[0, -4.8, 2.5]} rotation={[-Math.PI / 2.2, 0, 0]} />
          <Lightformer form="rect" intensity={3.0} color="#ffffff" scale={[1.2, 11, 1]} position={[1.5, 1, -5.2]} target={[0, 0, 0]} />
        </Environment>

        <CanModel {...props} />
      </Canvas>
    </div>
  );
}
