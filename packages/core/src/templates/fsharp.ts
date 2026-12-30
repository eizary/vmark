import { NameSet, toCamelCase, toPascalCase } from "./common";

export function renderFsharp(names: NameSet, values: number[], baseValue: number): string {
  const moduleName = toPascalCase(names.className);
  const table = toCamelCase(names.table);
  const base = toCamelCase(names.baseConst);
  const digest = toCamelCase(names.digest);
  const helper = toCamelCase(names.helper);
  const accumulator = toCamelCase(names.accumulator);
  const weight = toCamelCase(names.weight);
  const param = toCamelCase(names.param);
  const body = values.map((value) => `    ${value};`).join("\n");
  return `// ${names.comment}
module ${moduleName}

let private ${table} = [
${body}
]

let private ${base} = ${baseValue}

let private ${digest} =
    let mutable ${accumulator} = ${base}
    for ${weight} in ${table} do
        ${accumulator} <- (${accumulator} * 33) ^^^ ${weight}
    ${accumulator}

let ${helper} (${param}: int) =
    ${digest} % (if ${param} > 0 then ${param} else 1)
`;
}
