import { NameSet } from "./common";
import { renderC } from "./c";
import { renderCsharp } from "./csharp";
import { renderDart } from "./dart";
import { renderElixir } from "./elixir";
import { renderFsharp } from "./fsharp";
import { renderGo } from "./go";
import { renderGroovy } from "./groovy";
import { renderJava } from "./java";
import { renderKotlin } from "./kotlin";
import { renderLua } from "./lua";
import { renderObjectiveC } from "./objectivec";
import { renderPerl } from "./perl";
import { renderPhp } from "./php";
import { renderPython } from "./python";
import { renderR } from "./r";
import { renderRuby } from "./ruby";
import { renderRust } from "./rust";
import { renderScala } from "./scala";
import { renderSwift } from "./swift";
import { renderTypescript } from "./typescript";
import { renderVbnet } from "./vbnet";

export const LANGUAGES = [
  "csharp",
  "java",
  "python",
  "typescript",
  "go",
  "rust",
  "php",
  "ruby",
  "kotlin",
  "swift",
  "c",
  "dart",
  "scala",
  "groovy",
  "fsharp",
  "vbnet",
  "lua",
  "perl",
  "elixir",
  "r",
  "objectivec",
] as const;

export type WatermarkLanguage = (typeof LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<WatermarkLanguage, string> = {
  csharp: "C# / .NET",
  java: "Java",
  python: "Python",
  typescript: "TypeScript / JavaScript",
  go: "Go",
  rust: "Rust",
  php: "PHP",
  ruby: "Ruby",
  kotlin: "Kotlin / JVM",
  swift: "Swift",
  c: "C / C++",
  dart: "Dart / Flutter",
  scala: "Scala",
  groovy: "Groovy",
  fsharp: "F# / .NET",
  vbnet: "VB.NET",
  lua: "Lua",
  perl: "Perl",
  elixir: "Elixir",
  r: "R",
  objectivec: "Objective-C",
};

export const LANGUAGE_FILE_EXTENSIONS: Record<WatermarkLanguage, string[]> = {
  csharp: [".cs"],
  java: [".java"],
  python: [".py"],
  typescript: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"],
  go: [".go"],
  rust: [".rs"],
  php: [".php"],
  ruby: [".rb"],
  kotlin: [".kt", ".kts"],
  swift: [".swift"],
  c: [".c", ".h", ".cc", ".cpp", ".hpp"],
  dart: [".dart"],
  scala: [".scala"],
  groovy: [".groovy", ".gradle"],
  fsharp: [".fs", ".fsi", ".fsx"],
  vbnet: [".vb"],
  lua: [".lua"],
  perl: [".pl", ".pm"],
  elixir: [".ex", ".exs"],
  r: [".r"],
  objectivec: [".m", ".mm"],
};

const RENDERERS: Record<WatermarkLanguage, (names: NameSet, values: number[], base: number) => string> = {
  csharp: renderCsharp,
  java: renderJava,
  python: renderPython,
  typescript: renderTypescript,
  go: renderGo,
  rust: renderRust,
  php: renderPhp,
  ruby: renderRuby,
  kotlin: renderKotlin,
  swift: renderSwift,
  c: renderC,
  dart: renderDart,
  scala: renderScala,
  groovy: renderGroovy,
  fsharp: renderFsharp,
  vbnet: renderVbnet,
  lua: renderLua,
  perl: renderPerl,
  elixir: renderElixir,
  r: renderR,
  objectivec: renderObjectiveC,
};

export function renderCarrier(
  language: WatermarkLanguage,
  names: NameSet,
  values: number[],
  baseValue: number
): string {
  return RENDERERS[language](names, values, baseValue);
}

export function detectLanguageFromPath(path: string): WatermarkLanguage | null {
  const lower = path.toLowerCase();
  for (const language of LANGUAGES) {
    if (LANGUAGE_FILE_EXTENSIONS[language].some((extension) => lower.endsWith(extension))) {
      return language;
    }
  }
  return null;
}

export {
  renderC,
  renderCsharp,
  renderDart,
  renderElixir,
  renderFsharp,
  renderGo,
  renderGroovy,
  renderJava,
  renderKotlin,
  renderLua,
  renderObjectiveC,
  renderPerl,
  renderPhp,
  renderPython,
  renderR,
  renderRuby,
  renderRust,
  renderScala,
  renderSwift,
  renderTypescript,
  renderVbnet,
};
