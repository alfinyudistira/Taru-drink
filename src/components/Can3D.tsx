import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import frontCan from '../assets/kala-can.webp';
import backCan from '../assets/kala-can-back.webp';

function makeLabelTexture(tex: THREE.Texture) {
  const t = tex.clone();
  t.needsUpdate = true;
  t.colorSpace = THREE.SRGBColorSpace;
  // Crop hanya area badan label (buang tutup atas & dasar kaleng)
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.repeat.set(0.84, 0.68);
  t.offset.set(0.08, 0.13);
  return t;
}

function CanModel() {
  const group = useRef<THREE.Group>(null);
  const [frontTex, backTex] = useTexture([frontCan, backCan]);

  const frontLabel = useMemo(() => makeLabelTexture(frontTex), [frontTex]);
  const backLabel = useMemo(() => makeLabelTexture(backTex), [backTex]);

  // Putar pelan / bisa diganti drag
  useFrame((_, delta) => {
    if (group.current) {
      group.current.rotation.y += delta * 0.25;
    }
  });

  const bodyH = 2.2;
  const capH = 0.22;
  const radius = 0.92;

  const metalMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#d8d4cd',
        metalness: 0.85,
        roughness: 0.28,
      }),
    []
  );

  return (
    <group ref={group} position={[0, 0, 0]}>
      {/* Badan depan (setengah silinder) */}
      <mesh position={[0, 0, 0]}>
        <cylinderGeometry args={[radius, radius, bodyH, 48, 1, true, 0, Math.PI]} />
        <meshStandardMaterial map={frontLabel} roughness={0.45} metalness={0.15} />
      </mesh>

      {/* Badan belakang (setengah silinder) */}
      <mesh position={[0, 0, 0]}>
        <cylinderGeometry args={[radius, radius, bodyH, 48, 1, true, Math.PI, Math.PI]} />
        <meshStandardMaterial map={backLabel} roughness={0.45} metalness={0.15} />
      </mesh>

      {/* Tutup atas logam */}
      <mesh position={[0, bodyH / 2 + capH / 2, 0]} material={metalMat}>
        <cylinderGeometry args={[radius * 0.96, radius, capH, 48]} />
      </mesh>

      {/* Dasar bawah logam */}
      <mesh position={[0, -bodyH / 2 - capH / 2, 0]} material={metalMat}>
        <cylinderGeometry args={[radius, radius * 0.96, capH, 48]} />
      </mesh>
    </group>
  );
}

export default function Can3D() {
  return (
    <div style={{ width: '100%', height: '100%' }}>
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0, 5.2], fov: 38 }}
        gl={{ alpha: true, antialias: true }}
        style={{ background: 'transparent' }}
      >
        <ambientLight intensity={0.9} />
        <directionalLight position={[4, 6, 5]} intensity={1.6} />
        <directionalLight position={[-4, 2, -3]} intensity={0.8} color="#ffd9a8" />
        <CanModel />
      </Canvas>
    </div>
  );
}
