import React from 'react';
import { Html, Line } from '@react-three/drei';
import { FastenerAnnotation, MM_TO_M, Vec3 } from '../../types/design';

interface FastenerBadgesProps {
  fasteners: FastenerAnnotation[];
  partPositionsMm: Map<string, Vec3>;
  selectedPartId: string | null;
  visible: boolean;
}

/**
 * Pure annotation overlay for Fasteners (固定件 — 仅标注，不绘制实体).
 */
export const FastenerBadges: React.FC<FastenerBadgesProps> = ({
  fasteners,
  partPositionsMm,
  selectedPartId,
  visible,
}) => {
  if (!visible) return null;

  return (
    <group>
      {fasteners.map((f) => {
        const posA = partPositionsMm.get(f.partAId);
        if (!posA) return null;

        const isRelated =
          selectedPartId === f.partAId ||
          (f.partBId && selectedPartId === f.partBId);

        if (f.kind === 'van') {
          const p: [number, number, number] = [
            posA[0] * MM_TO_M,
            posA[1] * MM_TO_M,
            posA[2] * MM_TO_M,
          ];
          return (
            <Html
              key={f.id}
              position={p}
              center
              style={{ pointerEvents: 'none' }}
            >
              <div
                className={`px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap border shadow transition ${
                  isRelated
                    ? 'bg-rose-600/95 border-rose-300 text-white scale-105'
                    : 'bg-slate-900/80 border-rose-500/50 text-rose-300'
                }`}
              >
                🔒 {isRelated ? f.label : '固定车体'}
              </div>
            </Html>
          );
        }

        // kind === 'link'
        if (!f.partBId) return null;
        const posB = partPositionsMm.get(f.partBId);
        if (!posB) return null;

        // Only draw link lines & labels for the currently selected part to avoid visual clutter
        if (!isRelated) return null;

        const pA: [number, number, number] = [
          posA[0] * MM_TO_M,
          posA[1] * MM_TO_M,
          posA[2] * MM_TO_M,
        ];
        const pB: [number, number, number] = [
          posB[0] * MM_TO_M,
          posB[1] * MM_TO_M,
          posB[2] * MM_TO_M,
        ];
        const mid: [number, number, number] = [
          (pA[0] + pB[0]) / 2,
          (pA[1] + pB[1]) / 2,
          (pA[2] + pB[2]) / 2,
        ];

        return (
          <group key={f.id}>
            <Line
              points={[pA, pB]}
              color="#34d399"
              lineWidth={1.5}
              dashed
              dashSize={0.04}
              gapSize={0.025}
            />
            <Html position={mid} center style={{ pointerEvents: 'none' }}>
              <div className="px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-400/60 text-[10px] text-emerald-200 whitespace-nowrap shadow">
                🔩 {f.label}
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
};
