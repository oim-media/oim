/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type {
  SvgDocument,
  SvgGlobalAttributes,
  SvgLayerNode,
} from '../engine/svgDocumentModel';
import type { EditablePathCommand } from '../engine/pathEditor';
import type { NewDocumentOptions, ResizeCanvasOptions } from '../engine/canvasPresets';

export type StudioMode =
  | 'lettering'
  | 'icons'
  | 'textures'
  | 'xml'
  | 'agent';

export type LeftStudioTab = 'layers' | 'create' | 'xml';
export type RightPanelTab = 'inspector' | 'audit' | 'agent' | 'export';

export type EditorTool =
  | 'select'
  | 'node'
  | 'pen'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'polygon'
  | 'text';

export type CanvasBackdrop =
  | 'checkerboard'
  | 'dark'
  | 'light'
  | 'oim_light'
  | 'oim_dark'
  | 'oim_high_contrast';

export type LangCode = 'es' | 'en' | 'fr' | 'de' | 'pt' | 'it' | 'ja';

export const SUPPORTED_LANGS: { code: LangCode; label: string; native: string }[] = [
  { code: 'es', label: 'ES', native: 'Español' },
  { code: 'en', label: 'EN', native: 'English' },
  { code: 'fr', label: 'FR', native: 'Français' },
  { code: 'de', label: 'DE', native: 'Deutsch' },
  { code: 'pt', label: 'PT', native: 'Português' },
  { code: 'it', label: 'IT', native: 'Italiano' },
  { code: 'ja', label: 'JA', native: '日本語' },
];

export type OimColorRole =
  | 'none'
  | 'primary'
  | 'accent'
  | 'surface'
  | 'outline'
  | 'muted';

export interface LetteringConfig {
  activeLang: LangCode;
  textsByLang: Record<LangCode, string>;
  enabledLangs: LangCode[];
  fontId: string;
  fontSize: number;
  kerning: boolean;
  letterSpacing: number;
  lineHeight: number;
  align: 'left' | 'center' | 'right';
  curveMode: 'none' | 'arc' | 'wave';
  curveIntensity: number;
  fillMode: 'solid' | 'linear' | 'radial';
  fillColor: string;
  fillColor2: string;
  gradientAngle: number;
  strokeWidth: number;
  strokeColor: string;
  doubleStroke: boolean;
  innerStrokeWidth: number;
  innerStrokeColor: string;
  extrudeDepth: number;
  extrudeAngle: number;
  extrudeColor: string;
  padding: number;
}

export type IconRenderMode = 'outline' | 'solid';

export type IconPresetCategory =
  | 'geometric'
  | 'seal'
  | 'badge'
  | 'frame'
  | 'divider';

export interface IconDrawSegment {
  id: string;
  type: 'line' | 'rect' | 'circle' | 'polygon';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface IconConfig {
  gridSize: 24 | 32 | 64 | 128;
  presetId: string;
  category: IconPresetCategory;
  renderMode: IconRenderMode;
  strokeWidth: number;
  strokeColor: string;
  fillColor: string;
  accentColor: string;
  strokeColorRole: OimColorRole;
  fillColorRole: OimColorRole;
  sides: number;
  cornerRadius: number;
  innerScale: number;
  rotation: number;
  customSegments: IconDrawSegment[];
}

export type TexturePresetId =
  | 'none'
  | 'grain_35mm'
  | 'kraft_paper'
  | 'watercolor_ink'
  | 'halftone'
  | 'scanlines'
  | 'geometric_mesh'
  | 'emboss';

export interface TextureConfig {
  preset: TexturePresetId;
  intensity: number;
  scale: number;
  octaves: number;
  regionPaddingPct: number;
  tintColor: string;
  applyMode: 'filter' | 'pattern_overlay';
  seed: number;
}

export interface PipelineOptions {
  maxBytes: number;
  decimalPrecision: number;
  responsiveViewBox: boolean;
  enablePrefixIds: boolean;
  customPrefix?: string;
}

export interface NeutralizedItem {
  stage: 'xml_guard' | 'dompurify' | 'ast_cleaner';
  kind: 'tag' | 'attribute' | 'directive' | 'url';
  detail: string;
}

export interface AuditIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  category: 'security' | 'oim_contract' | 'safari_gpu' | 'lottie' | 'geometry';
  title: string;
  detail: string;
  autoFixable?: boolean;
}

export interface GpuCostReport {
  level: 'Bajo' | 'Medio' | 'Alto';
  score: number;
  turbulenceCount: number;
  displacementCount: number;
  maxBlurStdDev: number;
  maxOctaves: number;
  lightingCount: number;
}

export interface CompressionMetrics {
  rawBytes: number;
  optimizedBytes: number;
  savedPercent: number;
  deflateBase64Bytes: number;
}

export interface AuditReport {
  score: number;
  status: 'green' | 'amber' | 'red';
  issues: AuditIssue[];
  neutralized: NeutralizedItem[];
  gpuCost: GpuCostReport;
  metrics: CompressionMetrics;
  /** Real SVG path command nodes (M/L/H/V/C/S/Q/T/A/Z) */
  nodeCount: number;
  /** Count of cubic/quadratic Bezier curve commands (C/c/S/s/Q/q) */
  bezierCurveCount: number;
  /** Total XML DOM elements */
  domNodeCount: number;
  /** Number of visible drawable geometry shapes/strokes */
  pathCount: number;
  hasTextTags: boolean;
  lottieCompatible: boolean;
  lottieBlockers: string[];
  viewBox: { x: number; y: number; width: number; height: number } | null;
  prefixUsed: string;
}

export interface PipelineResult {
  ok: boolean;
  blockedReason?: string;
  rawXml: string;
  sanitizedXml: string;
  optimizedXml: string;
  prefixUsed: string;
  neutralized: NeutralizedItem[];
  audit: AuditReport;
}

export interface OimExportMetadata {
  id: string;
  projectId: string;
  isOutline: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  fillColorRole: OimColorRole;
  strokeColorRole: OimColorRole;
  trimStart: number;
  trimEnd: number;
  trimDuration: number;
  decorative: boolean;
  alt: Partial<Record<LangCode, string>>;
}

/**
 * Strict OIM shape payload obeying Outline vs Own-Style separation:
 * fillColor/strokeColor/strokeWidth/strokeColorRole ONLY present when isOutline is true.
 */
export interface OimShapePayload {
  id: string;
  type: 'svg';
  x: number;
  y: number;
  width: number;
  height: number;
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  strokeColorRole?: string;
  svgRawXml: string;
  svgRawXmlByLang?: Partial<Record<LangCode, string>>;
  mediaPropioPorIdioma?: Partial<Record<LangCode, boolean>>;
  trimStart?: number;
  trimEnd?: number;
  trimDuration?: number;
  alt?: Partial<Record<LangCode, string>>;
  decorative?: boolean;
}

export interface OimBatchDesignPayload {
  project_id: string;
  creates: OimShapePayload[];
}

export interface OimPluginLoadMessage {
  type: 'OIM_SVG_LOAD';
  layerId?: string;
  svg: string;
  svgByLang?: Partial<Record<LangCode, string>>;
  isOutline?: boolean;
  alt?: Partial<Record<LangCode, string>>;
  decorative?: boolean;
}

export interface OimPluginCommitMessage {
  type: 'OIM_SVG_COMMIT';
  layerId?: string;
  svg: string;
  svgByLang?: Partial<Record<LangCode, string>>;
  viewBox: { width: number; height: number };
  meta: {
    isOutline: boolean;
    hasFilters: boolean;
    playerUnsupportedRemoved?: string[];
    bytesRaw: number;
    bytesDeflateB64: number;
    alt?: Partial<Record<LangCode, string>>;
    decorative: boolean;
  };
}

export interface AgentToolLogEntry {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  resultSummary: string;
  snapshotDataUrl?: string;
  timestamp: number;
  status: 'ok' | 'error';
}

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: number;
  toolLogs?: AgentToolLogEntry[];
  snapshots?: { dataUrl: string; caption: string; edgeIssues: string[] }[];
}

export interface OimStudioBridgeAPI {
  version: string;
  // Atomic document graph commands (delta/patch)
  getDocument: () => Promise<SvgDocument>;
  newDocument: (options?: NewDocumentOptions) => Promise<{ ok: boolean; svg: string; document: SvgDocument }>;
  resizeCanvas: (
    options: ResizeCanvasOptions
  ) => Promise<{
    ok: boolean;
    svg: string;
    document: SvgDocument;
    viewBox: { minX: number; minY: number; width: number; height: number };
  }>;
  setGlobalAttributes: (attrs: Partial<SvgGlobalAttributes>) => Promise<{ ok: boolean; svg: string }>;
  addLayer: (spec: Partial<SvgLayerNode> & { kind: SvgLayerNode['kind'] }) => Promise<{ ok: boolean; id: string; svg: string }>;
  patchLayer: (id: string, patch: Partial<SvgLayerNode>) => Promise<{ ok: boolean; svg: string }>;
  updatePathNodes: (id: string, commands: EditablePathCommand[]) => Promise<{ ok: boolean; svg: string }>;
  setPivot: (id: string, cx: number, cy: number) => Promise<{ ok: boolean; svg: string }>;
  deleteLayer: (id: string) => Promise<{ ok: boolean; svg: string }>;
  loadSvg: (xml: string) => Promise<PipelineResult>;
  setVectorText: (
    id: string,
    textByLang: Partial<Record<LangCode, string>>,
    style?: Partial<LetteringConfig>
  ) => Promise<{ svgRawXml: string; svgRawXmlByLang: Partial<Record<LangCode, string>>; audit: AuditReport }>;
  applyTexture: (layerIdOrConfig: string | Partial<TextureConfig>, preset?: TexturePresetId) => Promise<PipelineResult>;
  normalizeCanonical: (padding?: number) => Promise<PipelineResult>;
  renderSnapshotPng: (
    scale?: number,
    background?: 'checkerboard' | 'dark' | 'light'
  ) => Promise<{ dataUrl: string; width: number; height: number; edgeWarnings: string[] }>;
  exportCleanSvg: () => Promise<{ svg: string; svgByLang: Partial<Record<LangCode, string>>; audit: AuditReport }>;
  // Backward-compatible OIM_SVG_FORGE aliases
  getState: () => Promise<Record<string, unknown>>;
  generateLettering: (config: Partial<LetteringConfig>) => Promise<{
    svgRawXml: string;
    svgRawXmlByLang: Partial<Record<LangCode, string>>;
    audit: AuditReport;
  }>;
  normalizeViewBox: (padding?: number) => Promise<PipelineResult>;
  audit: () => Promise<AuditReport>;
  rasterizePng: (
    width?: number,
    height?: number,
    background?: 'checkerboard' | 'dark' | 'light'
  ) => Promise<{ dataUrl: string; width: number; height: number; edgeWarnings: string[] }>;
  exportOimPayload: () => Promise<{
    valid: boolean;
    errors: string[];
    payload: OimShapePayload;
    batchDesign: OimBatchDesignPayload;
  }>;
}

export type OimForgeBridgeAPI = OimStudioBridgeAPI;

declare global {
  interface Window {
    OIM_SVG_STUDIO?: OimStudioBridgeAPI;
    OIM_SVG_FORGE?: OimStudioBridgeAPI;
  }
}
