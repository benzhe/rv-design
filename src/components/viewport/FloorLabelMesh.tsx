import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { ThreeEvent } from '@react-three/fiber';

interface FloorLabelMeshProps {
  text: string;
  subtext?: string;
  color: string;
  position: [number, number, number];
  widthM?: number;
  opacity?: number;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  onDoubleClick?: () => void;
}

/**
 * Renders crisp Chinese/ASCII text directly onto a flat 3D floor plane
 * using an offscreen high-DPI CanvasTexture (no floating HTML capsule).
 */
export const FloorLabelMesh: React.FC<FloorLabelMeshProps> = ({
  text,
  subtext,
  color,
  position,
  widthM = 1.5,
  opacity = 0.9,
  onClick,
  onDoubleClick,
}) => {
  const aspect = subtext ? 4.4 : 6.0;
  const heightM = widthM / aspect;

  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    const cw = 1024;
    const ch = Math.round(cw / aspect);
    canvas.width = cw;
    canvas.height = ch;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, cw, ch);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (subtext) {
        ctx.font =
          '700 84px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = color;
        ctx.fillText(text, cw / 2, ch * 0.37, cw - 40);

        ctx.font =
          '500 44px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
        ctx.globalAlpha = 0.78;
        ctx.fillText(subtext, cw / 2, ch * 0.76, cw - 40);
      } else {
        ctx.font =
          '700 88px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = color;
        ctx.fillText(text, cw / 2, ch * 0.5, cw - 40);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [text, subtext, color, aspect]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  return (
    <mesh
      position={position}
      rotation={[-Math.PI / 2, 0, 0]}
      raycast={onDoubleClick || onClick ? undefined : () => null}
      onClick={onClick}
      onDoubleClick={
        onDoubleClick
          ? (e) => {
              e.stopPropagation();
              onDoubleClick();
            }
          : undefined
      }
    >
      <planeGeometry args={[widthM, heightM]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={opacity}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
};
