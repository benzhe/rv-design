import {
  Annotation,
  DEFAULT_ANNOTATION_FONT_SIZE,
  MAX_ANNOTATION_FONT_SIZE,
  MeasureAnnotation,
  MIN_ANNOTATION_FONT_SIZE,
  Part,
  VanBounds,
  Vec3,
} from '../types/design';
import { computeShortestDistanceMm, MeasureResult } from './measure';

export interface ResolvedMeasureAnnotation {
  annotation: MeasureAnnotation;
  measure: MeasureResult;
  /** Original measured point A (mm) */
  pointAMm: Vec3;
  /** Original measured point B (mm) */
  pointBMm: Vec3;
  /** Original midpoint (mm) */
  origMidMm: Vec3;
  /** Unit vector along the dimension line (pointA -> pointB) */
  axisDir: Vec3;
  /** Half length of the measured segment (mm) */
  halfLenMm: number;
  /** Signed axial offset of the label along axisDir from dimMidMm (mm) */
  axialOffsetMm: number;
  /** Shifted dimension line endpoint A (mm) */
  dimAMm: Vec3;
  /** Shifted dimension line endpoint B (mm) */
  dimBMm: Vec3;
  /** Shifted dimension line midpoint (mm) */
  dimMidMm: Vec3;
  /** Label badge 3D position on the dimension line axis (mm) */
  labelPosMm: Vec3;
  /** Whether CAD extension lines should be drawn */
  hasExtensionLines: boolean;
  /** Optional axial extension segment if label is slid outside [dimA, dimB] */
  axisExtension: [Vec3, Vec3] | null;
  /** Formatted text lines to display in badge */
  lines: string[];
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function vec3Len(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

export function round1Vec3(v: Vec3): Vec3 {
  return [
    Math.round(v[0] * 10) / 10 + 0,
    Math.round(v[1] * 10) / 10 + 0,
    Math.round(v[2] * 10) / 10 + 0,
  ];
}

export function resolveMeasureAnnotation(
  annotation: MeasureAnnotation,
  partsById: Map<string, Part>,
  van: VanBounds
): ResolvedMeasureAnnotation | null {
  const measure = computeShortestDistanceMm(
    annotation.targetA,
    annotation.targetB,
    partsById,
    van
  );
  if (!measure) return null;

  const { pointAMm, pointBMm } = measure;
  const origMidMm: Vec3 = [
    (pointAMm[0] + pointBMm[0]) / 2,
    (pointAMm[1] + pointBMm[1]) / 2,
    (pointAMm[2] + pointBMm[2]) / 2,
  ];
  const seg = subVec3(pointBMm, pointAMm);
  const segLen = vec3Len(seg);
  const axisDir: Vec3 =
    segLen > 1e-3
      ? [seg[0] / segLen, seg[1] / segLen, seg[2] / segLen]
      : [1, 0, 0];
  const halfLenMm = segLen / 2;

  const dimAMm = addVec3(pointAMm, annotation.lineOffsetMm);
  const dimBMm = addVec3(pointBMm, annotation.lineOffsetMm);
  const dimMidMm = addVec3(origMidMm, annotation.lineOffsetMm);

  // Constrain label strictly onto the dimension line axis
  const axialOffsetMm =
    Math.round(
      (annotation.labelOffsetMm[0] * axisDir[0] +
        annotation.labelOffsetMm[1] * axisDir[1] +
        annotation.labelOffsetMm[2] * axisDir[2]) *
        10
    ) / 10 +
    0;

  const labelPosMm: Vec3 = [
    dimMidMm[0] + axisDir[0] * axialOffsetMm,
    dimMidMm[1] + axisDir[1] * axialOffsetMm,
    dimMidMm[2] + axisDir[2] * axialOffsetMm,
  ];

  let axisExtension: [Vec3, Vec3] | null = null;
  if (axialOffsetMm > halfLenMm + 2) {
    axisExtension = [dimBMm, labelPosMm];
  } else if (axialOffsetMm < -halfLenMm - 2) {
    axisExtension = [dimAMm, labelPosMm];
  }

  const namePart = annotation.name.trim();
  const prefix = annotation.customPrefix?.trim();
  const titleParts = [namePart, prefix].filter(Boolean);
  const titleStr = titleParts.length > 0 ? `${titleParts.join(' · ')} ` : '';
  const mainLine = `${titleStr}${measure.distanceMm} mm${
    measure.isTouchingOrOverlapping ? ' (接触/重叠)' : ''
  }`;
  const lines = [mainLine];
  if (annotation.showDelta) {
    lines.push(
      `ΔX ${measure.deltaMm[0]} · ΔY ${measure.deltaMm[1]} · ΔZ ${measure.deltaMm[2]}`
    );
  }

  return {
    annotation,
    measure,
    pointAMm,
    pointBMm,
    origMidMm,
    axisDir,
    halfLenMm,
    axialOffsetMm,
    dimAMm,
    dimBMm,
    dimMidMm,
    labelPosMm,
    hasExtensionLines: vec3Len(annotation.lineOffsetMm) > 2,
    axisExtension,
    lines,
  };
}

export function normalizeAnnotationFontSize(size?: number): number {
  if (typeof size !== 'number' || !Number.isFinite(size)) {
    return DEFAULT_ANNOTATION_FONT_SIZE;
  }
  return Math.round(
    Math.max(MIN_ANNOTATION_FONT_SIZE, Math.min(MAX_ANNOTATION_FONT_SIZE, size))
  );
}

export interface AnnotationBadgeDescriptor {
  id: string;
  positionMm: Vec3;
  lines: string[];
  color: string;
  fontSizePx: number;
  isMeasure: boolean;
}

export function getVisibleAnnotationBadges(
  annotations: Annotation[],
  partsById: Map<string, Part>,
  van: VanBounds,
  fontSizePx?: number
): AnnotationBadgeDescriptor[] {
  const resolvedFontSizePx = normalizeAnnotationFontSize(fontSizePx);
  const result: AnnotationBadgeDescriptor[] = [];
  for (const ann of annotations) {
    if (!ann.visible) continue;
    if (ann.kind === 'measure') {
      const resolved = resolveMeasureAnnotation(ann, partsById, van);
      if (!resolved) continue;
      result.push({
        id: ann.id,
        positionMm: resolved.labelPosMm,
        lines: resolved.lines,
        color: ann.color,
        fontSizePx: resolvedFontSizePx,
        isMeasure: true,
      });
    } else {
      const lines = (ann.name || '文本标注').split('\n');
      result.push({
        id: ann.id,
        positionMm: ann.labelPosMm,
        lines,
        color: ann.color,
        fontSizePx: resolvedFontSizePx,
        isMeasure: false,
      });
    }
  }
  return result;
}

export const ANNOTATION_COLOR_PRESETS = [
  '#e879f9', // fuchsia
  '#38bdf8', // sky
  '#fbbf24', // amber
  '#34d399', // emerald
  '#fb7185', // rose
  '#f8fafc', // white
];
