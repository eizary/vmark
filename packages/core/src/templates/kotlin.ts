import { NameSet, toCamelCase, toConstantCase, toPascalCase, wrapNumbers } from "./common";

export function renderKotlin(names: NameSet, values: number[], baseValue: number): string {
  const className = toPascalCase(names.className);
  const table = toCamelCase(names.table);
  const base = toConstantCase(names.baseConst);
  const digest = toCamelCase(names.digest);
  const helper = toCamelCase(names.helper);
  const accumulator = toCamelCase(names.accumulator);
  const weight = toCamelCase(names.weight);
  const param = toCamelCase(names.param);
  const body = wrapNumbers(values, 6, "        ");
  return `// ${names.comment}
internal object ${className} {
    private val ${table} = longArrayOf(
${body},
    )

    private const val ${base} = ${baseValue}L

    private val ${digest}: Long = run {
        var ${accumulator} = ${base}
        for (${weight} in ${table}) {
            ${accumulator} = (${accumulator} * 33) xor ${weight}
        }
        ${accumulator}
    }

    fun ${helper}(${param}: Long): Long {
        val divisor = if (${param} > 0) ${param} else 1L
        return ${digest} % divisor
    }
}
`;
}
