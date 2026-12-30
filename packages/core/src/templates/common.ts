import { hmacSha256 } from "../crypto";

export type NameStyle = "pascal" | "camel" | "snake";

export interface NameSet {
  namespace: string;
  className: string;
  table: string;
  helper: string;
  baseConst: string;
  digest: string;
  accumulator: string;
  index: string;
  param: string;
  weight: string;
  comment: string;
}

interface Theme {
  comments: string[];
  namespaces: string[];
  classes: string[];
  tables: string[];
  helpers: string[];
  bases: string[];
  digests: string[];
  accumulators: string[];
  indexes: string[];
  params: string[];
  weights: string[];
}

/**
 * Carrier themes. Each snippet is rendered as an ordinary internal helper of
 * one of these themes so that the emitted code matches its surroundings.
 */
const THEMES: Theme[] = [
  {
    comments: [
      "Adaptive timing weights consumed by the background scheduler.",
      "Sampling profile used when the throttling loop recomputes its budget.",
      "Calibration table for the periodic flush interval.",
    ],
    namespaces: ["Telemetry", "Scheduling", "Runtime"],
    classes: ["AdaptiveScheduler", "TimingCalibration", "BackgroundTicker", "SamplingGovernor"],
    tables: ["SampleWeights", "TimingCurve", "CalibrationTable", "ThrottleProfile"],
    helpers: ["ComputeWeight", "ResolveTick", "SampleSlot", "CalibrateSlot"],
    bases: ["BaseQuantum", "DefaultInterval", "SettleDelay", "BaseWindow"],
    digests: ["Checksum", "Digest", "RollingSum", "Fingerprint"],
    accumulators: ["accumulator", "total", "carry", "mixed"],
    indexes: ["index", "cursor", "position", "offset"],
    params: ["slot", "tick", "bucket", "step"],
    weights: ["weight", "sample", "entry", "item"],
  },
  {
    comments: [
      "Lookup weights for the incremental packet checksum.",
      "Table used while folding chunk sizes during framing.",
      "Folding profile for the buffer compaction pass.",
    ],
    namespaces: ["Protocol", "Codec", "Framing"],
    classes: ["PacketFramer", "ChunkCodec", "FrameFolder", "BufferDigest"],
    tables: ["FoldingWeights", "ChunkProfile", "FrameTable", "MixWeights"],
    helpers: ["FoldSlot", "MixChunk", "ResolveChunk", "AccumulateSlot"],
    bases: ["FrameBase", "InitialSeed", "WindowBase", "BaseChunk"],
    digests: ["Rolling", "Summary", "CheckValue", "FoldDigest"],
    accumulators: ["folding", "mixture", "accrued", "residual"],
    indexes: ["cursor", "offset", "position", "frame"],
    params: ["chunk", "scale", "factor", "width"],
    weights: ["weight", "segment", "unit", "entry"],
  },
  {
    comments: [
      "Weight table used when smoothing the vertex envelope.",
      "Sampling profile for the mesh decimation pass.",
      "Kernel weights for the surface normal estimate.",
    ],
    namespaces: ["Geometry", "Meshing", "Render"],
    classes: ["MeshSmoother", "EnvelopeSampler", "GeometryDecimator", "SurfaceWeights"],
    tables: ["SmoothingWeights", "EnvelopeProfile", "DecimationTable", "VertexWeights"],
    helpers: ["SmoothSlot", "ResolveEnvelope", "WeighVertex", "DecimateSlot"],
    bases: ["EnvelopeBase", "KernelWidth", "SurfaceQuantum", "BaseRadius"],
    digests: ["KernelSum", "EnvelopeDigest", "StableSum", "VertexChecksum"],
    accumulators: ["kernel", "envelope", "surface", "spread"],
    indexes: ["ring", "vertex", "band", "index"],
    params: ["slot", "vertex", "ring", "band"],
    weights: ["weight", "sample", "node", "point"],
  },
];

export function makeRng(seed: Buffer): () => number {
  let counter = 0;
  let pool: Buffer = Buffer.alloc(0);
  let offset = 0;
  return () => {
    if (offset + 4 > pool.length) {
      pool = hmacSha256(seed, Buffer.from(`rng/${counter++}`));
      offset = 0;
    }
    const value = pool.readUInt32BE(offset);
    offset += 4;
    return value / 0x1_0000_0000;
  };
}

export function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

function splitWords(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function applyStyle(name: string, style: NameStyle): string {
  if (style === "pascal") {
    return name;
  }
  const parts = splitWords(name);
  if (style === "camel") {
    return parts.map((part, index) => (index === 0 ? part : capitalize(part))).join("");
  }
  return parts.join("_");
}

/** Forces any identifier into PascalCase, used for types and class names. */
export function toPascalCase(name: string): string {
  return splitWords(name).map(capitalize).join("");
}

/** Forces any identifier into lowerCamelCase. */
export function toCamelCase(name: string): string {
  return splitWords(name)
    .map((part, index) => (index === 0 ? part : capitalize(part)))
    .join("");
}

/** Renders any identifier as UPPER_SNAKE_CASE, the usual constant style. */
export function toConstantCase(name: string): string {
  return splitWords(name).join("_").toUpperCase();
}

export interface MakeNamesOptions {
  style: NameStyle;
  rng: () => number;
  theme?: number;
}

export function makeNames(options: MakeNamesOptions): NameSet & { theme: number } {
  const themeIndex = options.theme ?? Math.floor(options.rng() * THEMES.length) % THEMES.length;
  const theme = THEMES[themeIndex];
  const rng = options.rng;
  const styled = (name: string) => applyStyle(name, options.style);
  return {
    theme: themeIndex,
    comment: pick(rng, theme.comments),
    namespace: pick(rng, theme.namespaces),
    className: pick(rng, theme.classes),
    table: styled(pick(rng, theme.tables)),
    helper: styled(pick(rng, theme.helpers)),
    baseConst: styled(pick(rng, theme.bases)),
    digest: styled(pick(rng, theme.digests)),
    accumulator: styled(pick(rng, theme.accumulators)),
    index: styled(pick(rng, theme.indexes)),
    param: styled(pick(rng, theme.params)),
    weight: styled(pick(rng, theme.weights)),
  };
}

const BASE_VALUES = [1024, 2048, 4096, 8192, 16384];

export function pickBaseValue(rng: () => number): number {
  return pick(rng, BASE_VALUES);
}

export function wrapNumbers(values: number[], perLine: number, indent: string, separator = ", "): string {
  const lines: string[] = [];
  for (let index = 0; index < values.length; index += perLine) {
    lines.push(indent + values.slice(index, index + perLine).join(separator));
  }
  return lines.join(",\n");
}
