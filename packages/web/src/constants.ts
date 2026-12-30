export const LANGUAGES = [
  { value: "csharp", label: "C# / .NET", extension: ".cs" },
  { value: "java", label: "Java", extension: ".java" },
  { value: "python", label: "Python", extension: ".py" },
  { value: "typescript", label: "TypeScript / JavaScript", extension: ".ts" },
  { value: "go", label: "Go", extension: ".go" },
  { value: "rust", label: "Rust", extension: ".rs" },
  { value: "php", label: "PHP", extension: ".php" },
  { value: "ruby", label: "Ruby", extension: ".rb" },
  { value: "kotlin", label: "Kotlin / JVM", extension: ".kt" },
  { value: "swift", label: "Swift", extension: ".swift" },
  { value: "c", label: "C / C++", extension: ".c" },
  { value: "dart", label: "Dart / Flutter", extension: ".dart" },
  { value: "scala", label: "Scala", extension: ".scala" },
  { value: "groovy", label: "Groovy", extension: ".groovy" },
  { value: "fsharp", label: "F# / .NET", extension: ".fs" },
  { value: "vbnet", label: "VB.NET", extension: ".vb" },
  { value: "lua", label: "Lua", extension: ".lua" },
  { value: "perl", label: "Perl", extension: ".pl" },
  { value: "elixir", label: "Elixir", extension: ".ex" },
  { value: "r", label: "R", extension: ".R" },
  { value: "objectivec", label: "Objective-C", extension: ".m" },
];

export function languageLabel(value: string | null | undefined): string {
  return LANGUAGES.find((item) => item.value === value)?.label ?? value ?? "unknown";
}

export function formatDate(value: string | null | undefined): string {
  if (!value) {
    return "-";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const pad = (input: number) => String(input).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
