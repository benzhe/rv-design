import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Edges } from '@react-three/drei';
import { ThreeEvent } from '@react-three/fiber';
import { Part } from '../../types/design';
import { getPanelPlanarAxes, getSocketPanelSpec } from '../../engine/kinematics';

interface SocketPanelMeshProps {
  part: Part;
  sx: number;
  sy: number;
  sz: number;
  emissive: string;
  emissiveIntensity: number;
  edgeColor: string;
  edgeOpacity: number;
  onPointerOver: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut: (e: ThreeEvent<PointerEvent>) => void;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
  onPointerDown: (e: ThreeEvent<PointerEvent>) => void;
}

function createRoundedRectGeometry(
  width: number,
  height: number,
  radius: number,
  depth: number
): THREE.ExtrudeGeometry {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw * 0.45, hh * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.0005,
    bevelSize: 0.0004,
    bevelSegments: 2,
    curveSegments: 10,
  });
  return geom;
}

export const SocketPanelMesh: React.FC<SocketPanelMeshProps> = ({
  part,
  sx,
  sy,
  sz,
  emissive,
  emissiveIntensity,
  edgeColor,
  edgeOpacity,
  onPointerOver,
  onPointerOut,
  onClick,
  onPointerDown,
}) => {
  const cfg = part.socket86Config;
  const tAxis = cfg?.thicknessAxis ?? 2;
  const baseSign = cfg?.faceSign ?? 1;
  const faceSign: 1 | -1 = cfg?.flipped
    ? baseSign === 1
      ? -1
      : 1
    : baseSign;
  const [uAxis, vAxis] = getPanelPlanarAxes(tAxis);

  const dims = [sx, sy, sz];
  const L = dims[uAxis];
  const H = dims[vAxis];
  const T = dims[tAxis];

  const { gbCount, dcCount } = getSocketPanelSpec(cfg);

  // Build right-handed orthonormal basis: local X = length (u), local Y = height (v), local Z = outward face normal
  const faceQuat = useMemo(() => {
    const uVec = new THREE.Vector3(0, 0, 0).setComponent(uAxis, 1);
    const vVec = new THREE.Vector3(0, 0, 0).setComponent(vAxis, 1);
    const nVec = new THREE.Vector3(0, 0, 0).setComponent(tAxis, faceSign);
    if (uVec.clone().cross(vVec).dot(nVec) < 0) {
      uVec.negate();
    }
    const mat = new THREE.Matrix4().makeBasis(uVec, vVec, nVec);
    return new THREE.Quaternion().setFromRotationMatrix(mat);
  }, [uAxis, vAxis, tAxis, faceSign]);

  const plateDepth = Math.min(0.0042, T * 0.45);
  const plateGeom = useMemo(
    () => createRoundedRectGeometry(L, H, 0.005, plateDepth),
    [L, H, plateDepth]
  );

  useEffect(() => {
    return () => {
      plateGeom.dispose();
    };
  }, [plateGeom]);

  // Back of faceplate aligns with -T/2; front surface sits at faceZ
  const plateBackZ = -T / 2;
  const faceZ = plateBackZ + plateDepth + 0.0005;

  // Layout modules along local X: GB 5-hole sockets on left, DC round sockets on right
  const gbPitch = 0.052;
  const dcPitch = 0.048;
  const totalSpan = gbCount * gbPitch + dcCount * dcPitch;
  const startX = -totalSpan / 2;

  const gbPositions: number[] = [];
  for (let i = 0; i < gbCount; i++) {
    gbPositions.push(startX + i * gbPitch + gbPitch / 2);
  }
  const dcPositions: number[] = [];
  for (let j = 0; j < dcCount; j++) {
    dcPositions.push(startX + gbCount * gbPitch + j * dcPitch + dcPitch / 2);
  }

  // Fallback dark charcoal if part still has legacy white color
  const plateColor = part.color === '#f1f5f9' ? '#22262c' : part.color;

  return (
    <group quaternion={faceQuat}>
      {/* Rounded-corner matte black faceplate */}
      <mesh
        geometry={plateGeom}
        position={[0, 0, plateBackZ]}
        castShadow
        receiveShadow
        onPointerOver={onPointerOver}
        onPointerOut={onPointerOut}
        onClick={onClick}
        onPointerDown={onPointerDown}
      >
        <meshStandardMaterial
          color={plateColor}
          roughness={0.48}
          metalness={0.22}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
        <Edges
          color={edgeColor}
          threshold={20}
          transparent
          opacity={Math.max(0.45, edgeOpacity)}
        />
      </mesh>

      {/* 国标5孔插口 (GB 10/16A 5-hole AC modules) */}
      {gbPositions.map((cx, idx) => (
        <group key={`gb-${idx}`} position={[cx, 0, faceZ]}>
          {/* Outer stepped bevel base */}
          <mesh position={[0, 0, 0.0011]} raycast={() => null}>
            <boxGeometry args={[0.041, 0.041, 0.0022]} />
            <meshStandardMaterial
              color="#2b3038"
              roughness={0.5}
              metalness={0.12}
            />
            <Edges color="#4b5563" threshold={15} transparent opacity={0.55} />
          </mesh>
          {/* Inner raised square face */}
          <mesh position={[0, 0, 0.0031]} raycast={() => null}>
            <boxGeometry args={[0.0365, 0.0365, 0.002]} />
            <meshStandardMaterial
              color="#323842"
              roughness={0.46}
              metalness={0.1}
            />
            <Edges color="#525b68" threshold={15} transparent opacity={0.5} />
          </mesh>

          {/* Upper 2-pin combo slots (flat + round combo) */}
          {([-1, 1] as const).map((s) => (
            <group
              key={`u2-${s}`}
              position={[s * 0.0068, 0.0092, 0.00415]}
            >
              <mesh raycast={() => null}>
                <boxGeometry args={[0.0024, 0.0064, 0.0007]} />
                <meshStandardMaterial color="#07090d" roughness={0.9} />
              </mesh>
              <mesh
                position={[s * 0.0014, 0, 0]}
                rotation={[Math.PI / 2, 0, 0]}
                raycast={() => null}
              >
                <cylinderGeometry args={[0.0023, 0.0023, 0.0007, 14]} />
                <meshStandardMaterial color="#07090d" roughness={0.9} />
              </mesh>
            </group>
          ))}

          {/* Center ground pin slot */}
          <mesh position={[0, -0.0005, 0.00415]} raycast={() => null}>
            <boxGeometry args={[0.0026, 0.0076, 0.0007]} />
            <meshStandardMaterial color="#07090d" roughness={0.9} />
          </mesh>

          {/* Lower 3-pin angled slots (八字孔) */}
          <mesh
            position={[-0.0066, -0.0102, 0.00415]}
            rotation={[0, 0, 0.52]}
            raycast={() => null}
          >
            <boxGeometry args={[0.0026, 0.008, 0.0007]} />
            <meshStandardMaterial color="#07090d" roughness={0.9} />
          </mesh>
          <mesh
            position={[0.0066, -0.0102, 0.00415]}
            rotation={[0, 0, -0.52]}
            raycast={() => null}
          >
            <boxGeometry args={[0.0026, 0.008, 0.0007]} />
            <meshStandardMaterial color="#07090d" roughness={0.9} />
          </mesh>
        </group>
      ))}

      {/* 取电口 (DC 12V/20A round socket modules) */}
      {dcPositions.map((cx, idx) => (
        <group key={`dc-${idx}`} position={[cx, 0, faceZ]}>
          {/* Outer matte black bezel ring */}
          <mesh
            position={[0, 0, 0.0022]}
            rotation={[Math.PI / 2, 0, 0]}
            raycast={() => null}
          >
            <cylinderGeometry args={[0.0182, 0.0192, 0.0044, 32]} />
            <meshStandardMaterial
              color="#252931"
              roughness={0.48}
              metalness={0.18}
            />
            <Edges color="#4b5563" threshold={25} transparent opacity={0.45} />
          </mesh>
          {/* Inner collar */}
          <mesh
            position={[0, 0, 0.0025]}
            rotation={[Math.PI / 2, 0, 0]}
            raycast={() => null}
          >
            <cylinderGeometry args={[0.013, 0.0136, 0.0046, 28]} />
            <meshStandardMaterial
              color="#1b1f26"
              roughness={0.5}
              metalness={0.15}
            />
          </mesh>
          {/* Metallic inner barrel rim */}
          <mesh
            position={[0, 0, 0.0026]}
            rotation={[Math.PI / 2, 0, 0]}
            raycast={() => null}
          >
            <cylinderGeometry args={[0.0114, 0.0114, 0.0048, 28]} />
            <meshStandardMaterial
              color="#a8b2be"
              roughness={0.28}
              metalness={0.82}
            />
          </mesh>
          {/* Deep dark circular cavity */}
          <mesh
            position={[0, 0, 0.0027]}
            rotation={[Math.PI / 2, 0, 0]}
            raycast={() => null}
          >
            <cylinderGeometry args={[0.0101, 0.0101, 0.005, 24]} />
            <meshStandardMaterial color="#06080c" roughness={0.95} />
          </mesh>
          {/* Copper/brass contact tab inside cavity */}
          <mesh position={[-0.0038, -0.0005, 0.0048]} raycast={() => null}>
            <boxGeometry args={[0.0044, 0.0052, 0.001]} />
            <meshStandardMaterial
              color="#b8895a"
              roughness={0.32}
              metalness={0.78}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};
