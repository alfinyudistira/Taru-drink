import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Environment } from '@react-three/drei';
import * as THREE from 'three';
import canLabel from '../assets/kala-can.webp';

function CanModel() {
  const meshRef = useRef<THREE.Mesh>(null);
  const texture = new THREE.TextureLoader().load(canLabel);

  // Rotasi otomatis lambat (opsional)
  useFrame((state, delta) => {
    if (meshRef.current) {
      meshRef.current.rotation.y += delta * 0.3;
    }
  });

  return (
    <mesh ref={meshRef} castShadow>
      {/* Silinder dengan tinggi dan radius yang sesuai */}
      <cylinderGeometry args={[1, 1, 2.8, 64]} />
      {/* Material dengan tekstur label */}
      <meshStandardMaterial map={texture} roughness={0.3} metalness={0.6} />
    </mesh>
  );
}

export default function Can3D() {
  return (
    <div style={{ width: '100%', height: '500px' }}>
      <Canvas shadows camera={{ position: [0, 0, 6], fov: 45 }}>
        <ambientLight intensity={0.5} />
        <directionalLight position={[5, 5, 5]} intensity={1} castShadow />
        <CanModel />
        <OrbitControls enableZoom={false} enablePan={false} />
        <Environment preset="city" />
      </Canvas>
    </div>
  );
}
