import React, { useMemo } from 'react';
import * as THREE from 'three';
import { ThreeEvent } from '@react-three/fiber';

interface BathroomMeshProps {
  sx: number;
  sy: number;
  sz: number;
  curtainState: 'expanded' | 'folded';
  color: string;
  emissive: string;
  emissiveIntensity: number;
  isHighlighted: boolean;
  edgeColor: string;
  onPointerOver: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut: (e: ThreeEvent<PointerEvent>) => void;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
  onPointerDown: (e: ThreeEvent<PointerEvent>) => void;
}

/**
 * Samples a closed rounded rectangle in the XZ plane uniformly by arc length,
 * returning base points and outward normals.
 */
function sampleRoundedRectPerimeter(
  width: number,
  depth: number,
  radius: number,
  numSamples: number
): Array<{ x: number; z: number; nx: number; nz: number; s: number }> {
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.min(radius, hw * 0.45, hd * 0.45);
  const straightX = Math.max(0.001, width - 2 * r);
  const straightZ = Math.max(0.001, depth - 2 * r);
  const arcLen = (Math.PI / 2) * r;

  // 8 segments clockwise starting at top-right straight end (+hw - r, -hd)
  type Seg =
    | { kind: 'line'; len: number; x0: number; z0: number; x1: number; z1: number; nx: number; nz: number }
    | { kind: 'arc'; len: number; cx: number; cz: number; a0: number; a1: number };

  const segs: Seg[] = [
    // Front (-Z) straight: left -> right
    { kind: 'line', len: straightX, x0: -hw + r, z0: -hd, x1: hw - r, z1: -hd, nx: 0, nz: -1 },
    // Front-right corner arc
    { kind: 'arc', len: arcLen, cx: hw - r, cz: -hd + r, a0: -Math.PI / 2, a1: 0 },
    // Right (+X) straight: front -> rear
    { kind: 'line', len: straightZ, x0: hw, z0: -hd + r, x1: hw, z1: hd - r, nx: 1, nz: 0 },
    // Rear-right corner arc
    { kind: 'arc', len: arcLen, cx: hw - r, cz: hd - r, a0: 0, a1: Math.PI / 2 },
    // Rear (+Z) straight: right -> left
    { kind: 'line', len: straightX, x0: hw - r, z0: hd, x1: -hw + r, z1: hd, nx: 0, nz: 1 },
    // Rear-left corner arc
    { kind: 'arc', len: arcLen, cx: -hw + r, cz: hd - r, a0: Math.PI / 2, a1: Math.PI },
    // Left (-X) straight: rear -> front
    { kind: 'line', len: straightZ, x0: -hw, z0: hd - r, x1: -hw, z1: -hd + r, nx: -1, nz: 0 },
    // Front-left corner arc
    { kind: 'arc', len: arcLen, cx: -hw + r, cz: -hd + r, a0: Math.PI, a1: (Math.PI * 3) / 2 },
  ];

  const totalLen = segs.reduce((acc, s) => acc + s.len, 0);
  const pts: Array<{ x: number; z: number; nx: number; nz: number; s: number }> = [];

  for (let i = 0; i <= numSamples; i++) {
    const targetS = (i / numSamples) * totalLen;
    let accum = 0;
    let seg = segs[segs.length - 1];
    let localS = 0;
    for (const cand of segs) {
      if (targetS <= accum + cand.len + 1e-6) {
        seg = cand;
        localS = Math.max(0, Math.min(cand.len, targetS - accum));
        break;
      }
      accum += cand.len;
    }

    const t = seg.len > 1e-6 ? localS / seg.len : 0;
    if (seg.kind === 'line') {
      pts.push({
        x: seg.x0 + (seg.x1 - seg.x0) * t,
        z: seg.z0 + (seg.z1 - seg.z0) * t,
        nx: seg.nx,
        nz: seg.nz,
        s: targetS,
      });
    } else {
      const ang = seg.a0 + (seg.a1 - seg.a0) * t;
      const nx = Math.cos(ang);
      const nz = Math.sin(ang);
      pts.push({
        x: seg.cx + nx * r,
        z: seg.cz + nz * r,
        nx,
        nz,
        s: targetS,
      });
    }
  }

  return pts;
}

/**
 * Builds a closed pleated (百褶) shower curtain wall BufferGeometry with 4 rounded corners.
 */
function buildPleatedCurtainGeometry(
  sx: number,
  sy: number,
  sz: number,
  trayH: number,
  railH: number,
  folded: boolean
): THREE.BufferGeometry {
  const cornerR = Math.min(0.14, sx * 0.28, sz * 0.28);
  const approxPerim = 2 * (sx + sz);
  // Tighter pleats when folded (30mm) vs expanded (44mm)
  const pleatStep = folded ? 0.03 : 0.044;
  const numPleats = Math.max(20, Math.round(approxPerim / pleatStep));
  const numSamples = numPleats * 4;
  const pleatAmp = folded ? 0.015 : 0.013;

  // Inset base path slightly by pleatAmp so outer peaks stay flush within [sx, sz]
  const pts = sampleRoundedRectPerimeter(
    Math.max(0.1, sx - pleatAmp * 2),
    Math.max(0.1, sz - pleatAmp * 2),
    Math.max(0.03, cornerR - pleatAmp),
    numSamples
  );

  const yBottom = -sy / 2 + trayH;
  const yTop = sy / 2 - railH;

  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= numSamples; i++) {
    const p = pts[i];
    // Triangular-blended accordion wave for crisp pleated curtain look
    const phase = (i / numSamples) * numPleats * Math.PI * 2;
    const wave = Math.sin(phase) + 0.16 * Math.sin(3 * phase);
    const px = p.x + p.nx * (pleatAmp * wave);
    const pz = p.z + p.nz * (pleatAmp * wave);

    // Bottom vertex (2*i), Top vertex (2*i + 1)
    positions.push(px, yBottom, pz);
    positions.push(px, yTop, pz);
  }

  for (let i = 0; i < numSamples; i++) {
    const b0 = i * 2;
    const t0 = i * 2 + 1;
    const b1 = (i + 1) * 2;
    const t1 = (i + 1) * 2 + 1;

    indices.push(b0, b1, t1);
    indices.push(b0, t1, t0);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a rounded-rectangle ExtrudeGeometry (for the shower tray & ceiling curtain rail).
 */
function buildRoundedRectExtrudeGeometry(
  sx: number,
  sz: number,
  thickness: number,
  solid = true
): THREE.BufferGeometry {
  const hw = sx / 2;
  const hd = sz / 2;
  const r = Math.min(0.14, hw * 0.45, hd * 0.45);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  // Note: Three.js r175 ExtrudeGeometry skips top/bottom cap triangles when bevelEnabled is false.
  // Passing bevelEnabled: true with 0 thickness/size generates solid top & bottom caps cleanly.
  const geom = new THREE.ExtrudeGeometry(
    shape,
    solid
      ? {
          depth: thickness,
          bevelEnabled: true,
          bevelThickness: 0,
          bevelSize: 0,
          bevelSegments: 1,
          curveSegments: 16,
        }
      : {
          depth: thickness,
          bevelEnabled: false,
          curveSegments: 16,
        }
  );
  // Rotate from XY extrusion to XZ horizontal tray (extruding upward along +Y)
  geom.rotateX(-Math.PI / 2);
  return geom;
}

export const BathroomMesh: React.FC<BathroomMeshProps> = ({
  sx,
  sy,
  sz,
  curtainState,
  color,
  emissive,
  emissiveIntensity,
  isHighlighted,
  edgeColor,
  onPointerOver,
  onPointerOut,
  onClick,
  onPointerDown,
}) => {
  const trayH = 0.055;
  const trayInnerInset = 0.045;
  const railH = 0.028;

  const isFolded = curtainState === 'folded';
  const curtainW = isFolded ? sx / 2 : sx;
  const curtainD = sz;
  // In folded mode, curtain occupies the upper half of width (x in [-sx/2, 0], centered at -sx/4)
  const curtainOffsetX = isFolded ? -sx / 4 : 0;

  const curtainGeom = useMemo(
    () =>
      buildPleatedCurtainGeometry(
        curtainW,
        sy,
        curtainD,
        trayH,
        railH,
        isFolded
      ),
    [curtainW, sy, curtainD, isFolded]
  );

  // Full-size waterproof shower tray base (unchanged in folded mode!)
  const trayOuterGeom = useMemo(
    () => buildRoundedRectExtrudeGeometry(sx, sz, trayH),
    [sx, sz]
  );

  const trayInnerGeom = useMemo(
    () =>
      buildRoundedRectExtrudeGeometry(
        Math.max(0.1, sx - trayInnerInset * 2),
        Math.max(0.1, sz - trayInnerInset * 2),
        0.012
      ),
    [sx, sz]
  );

  // Full-size ceiling guide track (open ring so interior & shower tray remain visible from above)
  const railGeom = useMemo(
    () => buildRoundedRectExtrudeGeometry(sx, sz, railH, false),
    [sx, sz]
  );

  return (
    <group>
      {/* Bottom waterproof shower tray outer rim (always full bathroom size) */}
      <mesh
        geometry={trayOuterGeom}
        position={[0, -sy / 2, 0]}
        castShadow
        receiveShadow
        onPointerOver={onPointerOver}
        onPointerOut={onPointerOut}
        onClick={onClick}
        onPointerDown={onPointerDown}
      >
        <meshStandardMaterial
          color="#141417"
          roughness={0.55}
          metalness={0.12}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>

      {/* Recessed shower tray inner basin */}
      <mesh
        geometry={trayInnerGeom}
        position={[0, -sy / 2 + trayH - 0.008, 0]}
        receiveShadow
        raycast={() => null}
      >
        <meshStandardMaterial
          color="#09090b"
          roughness={0.72}
          metalness={0.06}
        />
      </mesh>

      {/* Floor drain grille inside tray */}
      <mesh
        position={[0, -sy / 2 + trayH + 0.005, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        raycast={() => null}
      >
        <circleGeometry args={[0.048, 24]} />
        <meshStandardMaterial color="#3f3f46" roughness={0.35} metalness={0.75} />
      </mesh>

      {/* Top ceiling curtain track ring (always full bathroom size) */}
      <mesh
        geometry={railGeom}
        position={[0, sy / 2 - railH, 0]}
        castShadow
        onPointerOver={onPointerOver}
        onPointerOut={onPointerOut}
        onClick={onClick}
        onPointerDown={onPointerDown}
      >
        <meshStandardMaterial
          color="#94a3b8"
          roughness={0.35}
          metalness={0.65}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>

      {/* Pleated shower curtain wall (full width when expanded, half width x full depth when folded) */}
      <mesh
        geometry={curtainGeom}
        position={[curtainOffsetX, 0, 0]}
        castShadow
        receiveShadow
        onPointerOver={onPointerOver}
        onPointerOut={onPointerOut}
        onClick={onClick}
        onPointerDown={onPointerDown}
      >
        <meshStandardMaterial
          color={color}
          roughness={0.78}
          metalness={0.04}
          transparent
          opacity={0.9}
          side={THREE.DoubleSide}
          emissive={isHighlighted ? edgeColor : emissive}
          emissiveIntensity={isHighlighted ? 0.2 : emissiveIntensity}
        />
      </mesh>
    </group>
  );
};
