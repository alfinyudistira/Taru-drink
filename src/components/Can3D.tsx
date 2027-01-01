import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import type { MotionValue } from 'framer-motion';

export interface Can3DProps {
  frontSrc?: string;
  backSrc?: string;
  rotY: MotionValue<number>;
  pointerX?: MotionValue<number>;
}

function cropBody(tex: THREE.Texture) {
  const t = tex.clone();
  t.needsUpdate = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  // Ambil hanya bagian badan label (tutup atas & dasar kaleng dari gambar dibuang)
  t.repeat.set(0.88, 0.66);
  t.offset.set(0.06, 0.16);
  return t;
}

function CanModel({ frontSrc, backSrc, rotY, pointerX }: Can3DProps) {
  const group = useRef<THREE.Group>(null);
  const textures = useTexture([frontSrc || 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', backSrc || 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=']);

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

  const metalMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#d8d4cd',
        metalness: 0.82,
        roughness: 0.26,
      }),
    [],
  );

  const darkMetalMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#8b8781',
        metalness: 0.75,
        roughness: 0.35,
      }),
    [],
  );

  useFrame((_, delta) => {
    if (!group.current) return;

    // Rotasi Y mengikuti rotY dari Can.tsx (0 = depan, 180 = belakang)
    group.current.rotation.y = -THREE.MathUtils.degToRad(rotY.get());

    // Sedikit tilt X/Z mengikuti pointer agar terasa 3D
    const px = pointerX ? pointerX.get() - 0.5 : 0;
    group.current.rotation.x = THREE.MathUtils.lerp(
      group.current.rotation.x,
      0.06 + px * 0.06,
      Math.min(1, delta * 8),
    );
    group.current.rotation.z = THREE.MathUtils.lerp(
      group.current.rotation.z,
      px * 0.04,
      Math.min(1, delta * 8),
    );
  });

  if (!maps) return null;

  const R = 0.9;
  const bodyH = 2.95;

  return (
    <group ref={group}>
      {/* Setengah silinder depan */}
      <mesh>
        <cylinderGeometry args={[R, R, bodyH, 48, 1, true, -Math.PI / 2, Math.PI]} />
        <meshPhysicalMaterial
          map={maps.front}
          roughness={0.32}
          metalness={0.12}
          clearcoat={0.55}
          clearcoatRoughness={0.22}
        />
      </mesh>

      {/* Setengah silinder belakang */}
      <mesh>
        <cylinderGeometry args={[R, R, bodyH, 48, 1, true, Math.PI / 2, Math.PI]} />
        <meshPhysicalMaterial
          map={maps.back}
          roughness={0.32}
          metalness={0.12}
          clearcoat={0.55}
          clearcoatRoughness={0.22}
        />
      </mesh>

      {/* Bahu atas logam */}
      <mesh position={[0, bodyH / 2 + 0.11, 0]} material={metalMat}>
        <cylinderGeometry args={[0.72, R, 0.22, 48]} />
      </mesh>

      {/* Bibir atas logam */}
      <mesh position={[0, bodyH / 2 + 0.25, 0]} material={metalMat}>
        <cylinderGeometry args={[0.68, 0.72, 0.08, 48]} />
      </mesh>

      {/* Lekukan tutup atas */}
      <mesh
        position={[0, bodyH / 2 + 0.295, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={darkMetalMat}
      >
        <ringGeometry args={[0.32, 0.52, 48]} />
      </mesh>

      {/* Tarikan/pull tab kecil di tutup */}
      <mesh
        position={[0, bodyH / 2 + 0.305, 0.04]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={darkMetalMat}
      >
        <ringGeometry args={[0.1, 0.2, 32]} />
      </mesh>

      {/* Dasar bawah logam */}
      <mesh position={[0, -bodyH / 2 - 0.12, 0]} material={metalMat}>
        <cylinderGeometry args={[R, 0.74, 0.24, 48]} />
      </mesh>

      {/* Bibir dasar bawah */}
      <mesh position={[0, -bodyH / 2 - 0.27, 0]} material={metalMat}>
        <cylinderGeometry args={[0.74, 0.68, 0.06, 48]} />
      </mesh>
    </group>
  );
}

export default function Can3D(props: Can3DProps) {
  return (
    <div className="h-full w-full">
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0.35, 5.8], fov: 35 }}
        gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
        style={{ background: 'transparent', width: '100%', height: '100%' }}
      >
        <ambientLight intensity={1.15} />
        <directionalLight position={[4, 7, 6]} intensity={2.2} />
        <directionalLight position={[-5, 3, 4]} intensity={1.1} color="#ffd9a8" />
        <directionalLight position={[0, -4, -4]} intensity={0.6} color="#8a5a3a" />

        <Suspense fallback={null}>
          <CanModel {...props} />
        </Suspense>
      </Canvas>
    </div>
  );
}
