import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import type { MotionValue } from 'framer-motion';

export interface Can3DProps {
  frontSrc?: string;
  backSrc?: string;
  rotY: MotionValue<number>;
  pointerX?: MotionValue<number>;
}

const FALLBACK_TEX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const R = 0.88;
const BODY_H = 2.88;
const HALF_H = BODY_H / 2;
const DROPLET_COUNT = 260;

// Seeded PRNG supaya posisi tetesan konsisten (tidak loncat-loncat tiap render)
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

function cropBody(tex: THREE.Texture) {
  const t = tex.clone();
  t.needsUpdate = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  // Potong hanya area label berwarna (tutup atas & dasar perak 2D dibuang)
  t.repeat.set(0.864, 0.70);
  t.offset.set(0.068, 0.105);
  return t;
}

function CondensationDroplets() {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const geo = useMemo(() => new THREE.SphereGeometry(1, 14, 10), []);
  const mat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0.03,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        transparent: true,
        opacity: 0.36,
        envMapIntensity: 2.8,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const rand = mulberry32(20270102);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < DROPLET_COUNT; i++) {
      const angle = rand() * Math.PI * 2;
      const y = (rand() * 2 - 1) * (HALF_H - 0.12);

      // Campuran embun halus (banyak) + tetesan besar (jarang)
      const isBig = rand() > 0.78;
      const base = isBig ? 0.022 + rand() * 0.024 : 0.008 + rand() * 0.013;
      const stretchY = isBig ? 1.25 + rand() * 0.45 : 1.0 + rand() * 0.18;

      // Sedikit keluar dari permukaan silinder agar tidak z-fighting
      const dist = R + base * 0.14;
      dummy.position.set(Math.sin(angle) * dist, y, Math.cos(angle) * dist);
      dummy.rotation.set(0, angle, 0);
      // Gepengkan sumbu Z supaya menempel realistis di kulit kaleng
      dummy.scale.set(base, base * stretchY, base * 0.42);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  }, []);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  return <instancedMesh ref={meshRef} args={[geo, mat, DROPLET_COUNT]} renderOrder={2} />;
}

function CanModel({ frontSrc, backSrc, rotY, pointerX }: Can3DProps) {
  const group = useRef<THREE.Group>(null);
  const textures = useTexture([frontSrc || FALLBACK_TEX, backSrc || FALLBACK_TEX]);

  const frontTex = textures[0];
  const backTex = textures[1];

  const maps = useMemo(() => {
    if (!frontTex || !backTex) return null;
    return {
      front: cropBody(frontTex),
      back: cropBody(backTex),
    };
  }, [frontTex, backTex]);

  useEffect(() => {
    return () => {
      maps?.front.dispose();
      maps?.back.dispose();
    };
  }, [maps]);

  // Geometri logam atas (bahu melengkung -> chime -> tutup cekung)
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

  // Geometri logam bawah (taper mulus + cekungan dasar)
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

  const brushedAluminum = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#f2f1ed',
        metalness: 0.96,
        roughness: 0.16,
        envMapIntensity: 1.5,
      }),
    [],
  );

  const rimAluminum = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#d4d3cf',
        metalness: 0.92,
        roughness: 0.25,
        envMapIntensity: 1.25,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      topGeo.dispose();
      bottomGeo.dispose();
      brushedAluminum.dispose();
      rimAluminum.dispose();
    };
  }, [topGeo, bottomGeo, brushedAluminum, rimAluminum]);

  useFrame((state, delta) => {
    if (!group.current) return;

    const dt = Math.min(1, delta * 8);
    // Rotasi Y mengikuti rotY dari Can.tsx (0 = depan, 180 = belakang)
    group.current.rotation.y = -THREE.MathUtils.degToRad(rotY.get());

    // Sedikit tilt X/Z mengikuti pointer agar terasa hidup
    const px = pointerX ? pointerX.get() - 0.5 : 0;
    group.current.rotation.x = THREE.MathUtils.lerp(
      group.current.rotation.x,
      0.08 + px * 0.05,
      dt,
    );
    group.current.rotation.z = THREE.MathUtils.lerp(
      group.current.rotation.z,
      px * 0.04,
      dt,
    );

    // Gerakan mengambang halus
    group.current.position.y = Math.sin(state.clock.elapsedTime * 1.4) * 0.032;
  });

  if (!maps) return null;

  const lidY = HALF_H + 0.382;

  return (
    <group ref={group}>
      {/* Badan label depan */}
      <mesh>
        <cylinderGeometry args={[R, R, BODY_H, 80, 1, true, -Math.PI / 2, Math.PI]} />
        <meshPhysicalMaterial
          map={maps.front}
          roughness={0.22}
          metalness={0.18}
          clearcoat={0.95}
          clearcoatRoughness={0.12}
          envMapIntensity={1.05}
        />
      </mesh>

      {/* Badan label belakang */}
      <mesh>
        <cylinderGeometry args={[R, R, BODY_H, 80, 1, true, Math.PI / 2, Math.PI]} />
        <meshPhysicalMaterial
          map={maps.back}
          roughness={0.22}
          metalness={0.18}
          clearcoat={0.95}
          clearcoatRoughness={0.12}
          envMapIntensity={1.05}
        />
      </mesh>

      {/* Tetesan air embun 3D asli */}
      <CondensationDroplets />

      {/* Tutup & bahu atas logam mulus */}
      <mesh geometry={topGeo} material={brushedAluminum} />

      {/* Dasar bawah logam mulus */}
      <mesh geometry={bottomGeo} material={brushedAluminum} />

      {/* Cincin lekukan tutup atas */}
      <mesh position={[0, lidY, 0]} rotation={[-Math.PI / 2, 0, 0]} material={rimAluminum}>
        <ringGeometry args={[0.56, 0.625, 64]} />
      </mesh>

      {/* Alur lubang minum */}
      <mesh position={[0, lidY + 0.004, -0.22]} rotation={[-Math.PI / 2, 0, 0]} material={rimAluminum}>
        <circleGeometry args={[0.17, 32]} />
      </mesh>

      {/* Paku keling pull-tab */}
      <mesh position={[0, lidY + 0.015, 0.02]} material={brushedAluminum}>
        <cylinderGeometry args={[0.045, 0.055, 0.03, 24]} />
      </mesh>

      {/* Pull-tab 3D */}
      <group position={[0, lidY + 0.022, 0.14]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={brushedAluminum}>
          <torusGeometry args={[0.11, 0.022, 16, 36]} />
        </mesh>
        <mesh position={[0, 0, -0.11]} material={brushedAluminum}>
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
        camera={{ position: [0, 0.35, 6.2], fov: 32 }}
        gl={{
          alpha: true,
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.12,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        style={{ background: 'transparent', width: '100%', height: '100%' }}
      >
        {/* Pencahayaan studio kontras tinggi */}
        <ambientLight intensity={0.35} />
        <directionalLight position={[5, 8, 6]} intensity={2.2} color="#fffcf5" />
        <directionalLight position={[-6, 3, 4]} intensity={1.1} color="#ffdfb8" />
        <directionalLight position={[0, -3, -6]} intensity={0.85} color="#fff4e6" />

        {/* Softbox studio prosedural (tanpa file HDR eksternal) */}
        <Environment resolution={256} frames={1}>
          {/* Strip cahaya utama kiri-depan */}
          <Lightformer
            form="rect"
            intensity={4.5}
            color="#ffffff"
            scale={[1.2, 11, 1]}
            position={[3.6, 1.5, 4.2]}
            target={[0, 0, 0]}
          />
          {/* Strip cahaya halus kanan */}
          <Lightformer
            form="rect"
            intensity={2.8}
            color="#fff0dc"
            scale={[2.2, 9, 1]}
            position={[-4.2, 1, 3.2]}
            target={[0, 0, 0]}
          />
          {/* Rim strip tipis untuk kontur tajam */}
          <Lightformer
            form="rect"
            intensity={3.6}
            color="#e8f3ff"
            scale={[0.9, 10, 1]}
            position={[-3.2, 2, -4.5]}
            target={[0, 0, 0]}
          />
          {/* Softbox atas */}
          <Lightformer
            form="ring"
            intensity={2.8}
            color="#ffffff"
            scale={6.5}
            position={[0, 6.5, 0]}
            rotation={[Math.PI / 2, 0, 0]}
          />
          {/* Refleksi belakang */}
          <Lightformer
            form="rect"
            intensity={2.0}
            color="#ffffff"
            scale={[4, 10, 1]}
            position={[0, 0, -5.5]}
            target={[0, 0, 0]}
          />
        </Environment>

        <Suspense fallback={null}>
          <CanModel {...props} />
        </Suspense>
      </Canvas>
    </div>
  );
}
