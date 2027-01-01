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
    return new THREE.LatheGeometry(pts, 72);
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
    return new THREE.LatheGeometry(pts, 72);
  }, []);

  const brushedAluminum = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ebeae6',
        metalness: 0.94,
        roughness: 0.19,
        envMapIntensity: 1.35,
      }),
    [],
  );

  const rimAluminum = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#d4d3cf',
        metalness: 0.9,
        roughness: 0.28,
        envMapIntensity: 1.15,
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
      0.075 + px * 0.05,
      dt,
    );
    group.current.rotation.z = THREE.MathUtils.lerp(
      group.current.rotation.z,
      px * 0.04,
      dt,
    );

    // Gerakan mengambang halus
    group.current.position.y = Math.sin(state.clock.elapsedTime * 1.4) * 0.035;
  });

  if (!maps) return null;

  const lidY = HALF_H + 0.382;

  return (
    <group ref={group}>
      {/* Badan label depan */}
      <mesh>
        <cylinderGeometry args={[R, R, BODY_H, 72, 1, true, -Math.PI / 2, Math.PI]} />
        <meshPhysicalMaterial
          map={maps.front}
          roughness={0.26}
          metalness={0.14}
          clearcoat={0.78}
          clearcoatRoughness={0.15}
          envMapIntensity={0.85}
        />
      </mesh>

      {/* Badan label belakang */}
      <mesh>
        <cylinderGeometry args={[R, R, BODY_H, 72, 1, true, Math.PI / 2, Math.PI]} />
        <meshPhysicalMaterial
          map={maps.back}
          roughness={0.26}
          metalness={0.14}
          clearcoat={0.78}
          clearcoatRoughness={0.15}
          envMapIntensity={0.85}
        />
      </mesh>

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
          toneMappingExposure: 1.08,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        style={{ background: 'transparent', width: '100%', height: '100%' }}
      >
        {/* Pencahayaan studio */}
        <ambientLight intensity={0.45} />
        <directionalLight position={[5, 8, 6]} intensity={1.9} color="#fffaf0" />
        <directionalLight position={[-6, 3, 4]} intensity={0.95} color="#ffd8b0" />
        <directionalLight position={[0, -3, -6]} intensity={0.65} color="#fff2e0" />

        {/* Environment studio prosedural (tanpa file HDR eksternal) */}
        <Environment resolution={256} frames={1}>
          <Lightformer
            form="rect"
            intensity={3.5}
            color="#ffffff"
            scale={[2.5, 10, 1]}
            position={[4, 2, 4]}
            target={[0, 0, 0]}
          />
          <Lightformer
            form="rect"
            intensity={2.2}
            color="#ffe6c8"
            scale={[3, 8, 1]}
            position={[-4, 1, 3]}
            target={[0, 0, 0]}
          />
          <Lightformer
            form="ring"
            intensity={2.4}
            color="#ffffff"
            scale={6}
            position={[0, 6, 0]}
            rotation={[Math.PI / 2, 0, 0]}
          />
          <Lightformer
            form="rect"
            intensity={1.6}
            color="#ffffff"
            scale={[4, 10, 1]}
            position={[0, 0, -5]}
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
