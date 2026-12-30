import { WatermarkPayload, encodePayload, issuedAtToMinutes } from "./codec";
import { hmacSha256 } from "./crypto";
import { parseKey } from "./keys";
import {
  LANGUAGES,
  WatermarkLanguage,
  detectLanguageFromPath,
  renderCarrier,
} from "./templates";
import { NameSet, NameStyle, makeNames, makeRng, pickBaseValue } from "./templates/common";

const NAME_STYLE: Record<WatermarkLanguage, NameStyle> = {
  csharp: "pascal",
  java: "camel",
  python: "snake",
  typescript: "camel",
  go: "camel",
  rust: "snake",
  php: "camel",
  ruby: "snake",
  kotlin: "camel",
  swift: "camel",
  c: "snake",
  dart: "camel",
  scala: "camel",
  groovy: "camel",
  fsharp: "camel",
  vbnet: "camel",
  lua: "snake",
  perl: "snake",
  elixir: "snake",
  r: "snake",
  objectivec: "snake",
};

const FILE_EXTENSION: Record<WatermarkLanguage, string> = {
  csharp: ".cs",
  java: ".java",
  python: ".py",
  typescript: ".ts",
  go: ".go",
  rust: ".rs",
  php: ".php",
  ruby: ".rb",
  kotlin: ".kt",
  swift: ".swift",
  c: ".c",
  dart: ".dart",
  scala: ".scala",
  groovy: ".groovy",
  fsharp: ".fs",
  vbnet: ".vb",
  lua: ".lua",
  perl: ".pl",
  elixir: ".ex",
  r: ".R",
  objectivec: ".m",
};

/** Languages whose source files conventionally use snake_case names. */
const SNAKE_FILE_LANGUAGES: WatermarkLanguage[] = [
  "python",
  "go",
  "rust",
  "ruby",
  "c",
  "dart",
  "lua",
  "perl",
  "elixir",
  "r",
  "objectivec",
];

export interface GenerateOptions {
  language: WatermarkLanguage;
  key: string | Buffer;
  /** Numeric project serial stored in the payload. */
  projectId: number;
  /** Numeric snippet serial stored in the payload. */
  snippetId: number;
  /** Per project issuance counter. */
  snippetSeq: number;
  issuedAt?: Date;
  /** Carrier style 0..2. Chosen deterministically when omitted. */
  variant?: number;
}

export interface GeneratedSnippet {
  language: WatermarkLanguage;
  variant: number;
  code: string;
  values: number[];
  payload: WatermarkPayload;
  tag: string;
  className: string;
  fileName: string;
}

function assertUint(value: number, max: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new Error(`${label} is out of range`);
  }
}

export function generateSnippet(options: GenerateOptions): GeneratedSnippet {
  const keyBytes = typeof options.key === "string" ? parseKey(options.key) : options.key;
  assertUint(options.projectId, 0xffffffff, "projectId");
  assertUint(options.snippetId, 0xffffffff, "snippetId");
  assertUint(options.snippetSeq, 0xffff, "snippetSeq");

  const issuedAt = options.issuedAt ?? new Date();
  const encoded = encodePayload(keyBytes, {
    version: 1,
    flags: 0,
    projectId: options.projectId,
    snippetId: options.snippetId,
    issuedAtMinutes: issuedAtToMinutes(issuedAt),
    snippetSeq: options.snippetSeq,
  });

  const variant =
    options.variant ?? parseInt(encoded.tag.slice(0, 2), 16) % 3;

  const rng = makeRng(
    hmacSha256(keyBytes, Buffer.from(`vmark/names/${options.language}/${options.snippetId}`))
  );
  const names = makeNames({ style: NAME_STYLE[options.language], rng, theme: variant });
  const baseValue = pickBaseValue(rng);
  const code = renderCarrier(options.language, names as NameSet, encoded.values, baseValue);

  const fileNameBase = SNAKE_FILE_LANGUAGES.includes(options.language)
    ? names.className.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase()
    : names.className;

  return {
    language: options.language,
    variant,
    code,
    values: encoded.values,
    payload: encoded.payload,
    tag: encoded.tag,
    className: names.className,
    fileName: `${fileNameBase}${FILE_EXTENSION[options.language]}`,
  };
}

export { LANGUAGES, detectLanguageFromPath };
export type { WatermarkLanguage };
