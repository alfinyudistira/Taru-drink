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

// Proporsi sleek tall beverage can (ramping & elegan)
const R = 0.72;
const BODY_H = 3.05;
const HALF_H = BODY_H / 2;
const STATIC_DROPLETS = 220;
const DRIPPING_DROPS = 26;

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
        metalness: 0.1,
        clearcoat: 1.0,
        clearcoatRoughness: 0.015,
        transparent: true,
        opacity: 0.44,
        envMapIntensity: 3.4,
        depthWrite: false,
      }),
    [],
  );

  const drips = useMemo<DripState[]>(() => {
    const rand = mulberry32(987654321);
    return Array.from({ length: DRIPPING_DROPS }, () => ({
      angle: rand() * Math.PI * 2,
      y: HALF_H - 0.14 - rand() * (BODY_H - 0.4),
      speed: 0.13 + rand() * 0.25,
      size: 0.018 + rand() * 0.018,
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
      const base = isBig ? 0.016 + rand() * 0.019 : 0.007 + rand() * 0.01;
      const stretchY = isBig ? 1.25 + rand() * 0.4 : 1.0 + rand() * 0.15;
      const dist = R + base * 0.16;

      dummy.position.set(Math.sin(angle) * dist, y, Math.cos(angle) * dist);
      dummy.rotation.set(0, angle, 0);
      dummy.scale.set(base, base * stretchY, base * 0.46);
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

      const pulse = 0.3 + 0.7 * Math.pow(Math.max(0, Math.sin(t * 0.95 + d.phase)), 2);
      d.y -= d.speed * pulse * dt;

      if (d.y < -HALF_H + 0.08) {
        d.y = HALF_H - 0.12;
        d.angle = (d.angle + 1.37) % (Math.PI * 2);
      }

      const wobbleAngle = d.angle + Math.sin(d.y * 10 + d.phase) * 0.012;
      const stretch = 1.5 + pulse * 0.6;
      const dist = R + d.size * 0.2;

      dummy.position.set(Math.sin(wobbleAngle) * dist, d.y, Math.cos(wobbleAngle) * dist);
      dummy.rotation.set(0, wobbleAngle, 0);
      dummy.scale.set(d.size * 0.88, d.size * stretch, d.size * 0.5);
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

  // Bahu atas & chime aluminium sleek can
  const topGeo = useMemo(() => {
    const pts = [
      new THREE.Vector2(R, HALF_H - 0.01),
      new THREE.Vector2(0.705, HALF_H + 0.06),
      new THREE.Vector2(0.655, HALF_H + 0.16),
      new THREE.Vector2(0.585, HALF_H + 0.27),
      new THREE.Vector2(0.565, HALF_H + 0.315),
      new THREE.Vector2(0.60, HALF_H + 0.36),
      new THREE.Vector2(0.605, HALF_H + 0.405),
      new THREE.Vector2(0.58, HALF_H + 0.43),
      new THREE.Vector2(0.55, HALF_H + 0.405),
      new THREE.Vector2(0.535, HALF_H + 0.345),
      new THREE.Vector2(0.505, HALF_H + 0.335),
      new THREE.Vector2(0.0, HALF_H + 0.335),
    ];
    return new THREE.LatheGeometry(pts, 80);
  }, []);

  // Dasar bawah melengkung sleek can
  const bottomGeo = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, -HALF_H - 0.28),
      new THREE.Vector2(0.36, -HALF_H - 0.26),
      new THREE.Vector2(0.50, -HALF_H - 0.31),
      new THREE.Vector2(0.535, -HALF_H - 0.31),
      new THREE.Vector2(0.58, -HALF_H - 0.25),
      new THREE.Vector2(0.655, -HALF_H - 0.13),
      new THREE.Vector2(0.705, -HALF_H - 0.04),
      new THREE.Vector2(R, -HALF_H + 0.01),
    ];
    return new THREE.LatheGeometry(pts, 80);
  }, []);

  // Aluminium krom kontras tinggi
  const chromeMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#e6e6e4',
        metalness: 0.96,
        roughness: 0.14,
        envMapIntensity: 1.75,
      }),
    [],
  );

  const rimMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#b8b8b5',
        metalness: 0.92,
        roughness: 0.26,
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
    // Pose heroik agak miring & hidup
    group.current.rotation.x = THREE.MathUtils.lerp(
      group.current.rotation.x,
      0.06 + px * 0.05 + Math.sin(t * 0.9) * 0.015,
      dt,
    );
    group.current.rotation.z = THREE.MathUtils.lerp(
      group.current.rotation.z,
      -0.075 + px * 0.06 + Math.cos(t * 0.7) * 0.012,
      dt,
    );

    group.current.position.y = Math.sin(t * 1.3) * 0.04;
  });

  const lidY = HALF_H + 0.342;

  return (
    <group ref={group}>
      <mesh>
        <cylinderGeometry args={[R, R, BODY_H, 80, 1, true, -Math.PI / 2, Math.PI]} />
        <meshPhysicalMaterial
          map={frontMap}
          color={frontMap ? '#ffffff' : '#1f1f1f'}
          roughness={0.2}
          metalness={0.22}
          clearcoat={1.0}
          clearcoatRoughness={0.09}
          envMapIntensity={1.25}
        />
      </mesh>

      <mesh>
        <cylinderGeometry args={[R, R, BODY_H, 80, 1, true, Math.PI / 2, Math.PI]} />
        <meshPhysicalMaterial
          map={backMap}
          color={backMap ? '#ffffff' : '#1f1f1f'}
          roughness={0.2}
          metalness={0.22}
          clearcoat={1.0}
          clearcoatRoughness={0.09}
          envMapIntensity={1.25}
        />
      </mesh>

      <CondensationDroplets />

      <mesh geometry={topGeo} material={chromeMat} />
      <mesh geometry={bottomGeo} material={chromeMat} />

      <mesh position={[0, lidY, 0]} rotation={[-Math.PI / 2, 0, 0]} material={rimMat}>
        <ringGeometry args={[0.45, 0.505, 64]} />
      </mesh>
      <mesh position={[0, lidY + 0.004, -0.18]} rotation={[-Math.PI / 2, 0, 0]} material={rimMat}>
        <circleGeometry args={[0.14, 32]} />
      </mesh>
      <mesh position={[0, lidY + 0.014, 0.02]} material={chromeMat}>
        <cylinderGeometry args={[0.038, 0.046, 0.028, 24]} />
      </mesh>
      <group position={[0, lidY + 0.02, 0.115]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
          <torusGeometry args={[0.09, 0.018, 16, 36]} />
        </mesh>
        <mesh position={[0, 0, -0.09]} material={chromeMat}>
          <boxGeometry args={[0.125, 0.018, 0.15]} />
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
        camera={{ position: [0, 0.12, 6.2], fov: 32 }}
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
        {/* Ambient rendah supaya sisi gelap tetap dramatis */}
        <ambientLight intensity={0.18} />
        <directionalLight position={[5.5, 7, 5]} intensity={2.6} color="#ffffff" />
        <directionalLight position={[-6.5, 2, 3]} intensity={1.15} color="#ffdcb5" />
        <directionalLight position={[0, -4.5, 3.5]} intensity={0.95} color="#f5f5f5" />
        <directionalLight position={[-2.5, 3, -6]} intensity={1.5} color="#e6f2ff" />

        {/* Studio contrast: strip kilap tajam + negative fill gelap di samping */}
        <Environment resolution={256} frames={1}>
          {/* Garis kilap vertikal utama (kiri-depan) */}
          <Lightformer form="rect" intensity={6.5} color="#ffffff" scale={[0.75, 12, 1]} position={[3.2, 1, 4.0]} target={[0, 0, 0]} />
          {/* Strip rim tajam sisi kiri */}
          <Lightformer form="rect" intensity={4.8} color="#f0f6ff" scale={[0.55, 11, 1]} position={[-4.2, 1.5, 2.2]} target={[0, 0, 0]} />
          {/* Dark flags di samping agar silinder terlihat dalam & berdimensi */}
          <Lightformer form="rect" intensity={0.05} color="#09090b" scale={[2.5, 12, 1]} position={[5.5, 0, -0.5]} target={[0, 0, 0]} />
          <Lightformer form="rect" intensity={0.05} color="#09090b" scale={[2.5, 12, 1]} position={[-5.5, 0, -1.0]} target={[0, 0, 0]} />
          {/* Softbox atas */}
          <Lightformer form="ring" intensity={3.2} color="#ffffff" scale={5.5} position={[0, 6.5, 0]} rotation={[Math.PI / 2, 0, 0]} />
          {/* Pantulan tipis bawah supaya dasar krom tidak hitam pekat tapi tetap berdimensi */}
          <Lightformer form="rect" intensity={1.8} color="#e8e8e6" scale={[7, 7, 1]} position={[0, -4.8, 2.5]} rotation={[-Math.PI / 2.2, 0, 0]} />
          {/* Back rim */}
          <Lightformer form="rect" intensity={3.2} color="#ffffff" scale={[1.2, 11, 1]} position={[1.5, 1, -5.2]} target={[0, 0, 0]} />
        </Environment>

        <CanModel {...props} />
      </Canvas>
    </div>
  );
}
