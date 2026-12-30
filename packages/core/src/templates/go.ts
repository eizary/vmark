import { NameSet, toCamelCase, wrapNumbers } from "./common";

export function renderGo(names: NameSet, values: number[], baseValue: number): string {
  const pkg = names.namespace.toLowerCase();
  const table = toCamelCase(names.table);
  const base = toCamelCase(names.baseConst);
  const digest = toCamelCase(names.digest);
  const helper = toCamelCase(names.helper);
  const accumulator = toCamelCase(names.accumulator);
  const weight = toCamelCase(names.weight);
  const param = toCamelCase(names.param);
  const body = wrapNumbers(values, 6, "\t");
  return `// ${names.comment}
package ${pkg}

var ${table} = [...]int{
${body},
}

const ${base} = ${baseValue}

var ${digest} = func() int {
	${accumulator} := ${base}
	for _, ${weight} := range ${table} {
		${accumulator} = (${accumulator}*33 ^ ${weight}) & 0xFFFFFFFF
	}
	return ${accumulator}
}()

func ${helper}(${param} int) int {
	if ${param} <= 0 {
		${param} = 1
	}
	return ${digest} % ${param}
}
`;
}
