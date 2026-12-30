import { NameSet, toCamelCase, toConstantCase, toPascalCase, wrapNumbers } from "./common";

export function renderGroovy(names: NameSet, values: number[], baseValue: number): string {
  const className = toPascalCase(names.className);
  const table = toConstantCase(names.table);
  const base = toConstantCase(names.baseConst);
  const digest = toCamelCase(names.digest);
  const helper = toCamelCase(names.helper);
  const accumulator = toCamelCase(names.accumulator);
  const weight = toCamelCase(names.weight);
  const param = toCamelCase(names.param);
  const body = wrapNumbers(values, 6, "        ");
  return `// ${names.comment}
class ${className} {
    private static final List<Integer> ${table} = [
${body}
    ]

    private static final int ${base} = ${baseValue}

    private static int ${digest}() {
        int ${accumulator} = ${base}
        for (int ${weight} : ${table}) {
            ${accumulator} = (${accumulator} * 33) ^ ${weight}
        }
        return ${accumulator}
    }

    static int ${helper}(int ${param}) {
        return ${digest}() % (${param} > 0 ? ${param} : 1)
    }
}
`;
}
