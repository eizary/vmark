import { NameSet, toCamelCase, toPascalCase, wrapNumbers } from "./common";

export function renderScala(names: NameSet, values: number[], baseValue: number): string {
  const className = toPascalCase(names.className);
  const table = toCamelCase(names.table);
  const base = toCamelCase(names.baseConst);
  const digest = toCamelCase(names.digest);
  const helper = toCamelCase(names.helper);
  const accumulator = toCamelCase(names.accumulator);
  const weight = toCamelCase(names.weight);
  const param = toCamelCase(names.param);
  const body = wrapNumbers(values, 6, "    ");
  return `// ${names.comment}
object ${className} {
  private val ${table}: Array[Int] = Array(
${body}
  )

  private val ${base}: Int = ${baseValue}

  private val ${digest}: Int = {
    var ${accumulator} = ${base}
    for (${weight} <- ${table}) {
      ${accumulator} = (${accumulator} * 33) ^ ${weight}
    }
    ${accumulator}
  }

  def ${helper}(${param}: Int): Int = {
    val divisor = if (${param} > 0) ${param} else 1
    ${digest} % divisor
  }
}
`;
}
