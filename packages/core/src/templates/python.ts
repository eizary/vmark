import { NameSet, toConstantCase, wrapNumbers } from "./common";

export function renderPython(names: NameSet, values: number[], baseValue: number): string {
  const table = toConstantCase(names.table);
  const base = toConstantCase(names.baseConst);
  const body = wrapNumbers(values, 4, "    ");
  return `"""${names.comment}"""

_${table} = (
${body},
)

_${base} = ${baseValue}


def _${names.helper}(value: int) -> int:
    ${names.accumulator} = _${base}
    for ${names.weight} in _${table}:
        ${names.accumulator} = (${names.accumulator} * 33 ^ ${names.weight}) & 0xFFFFFFFF
    return ${names.accumulator} % (value if value > 0 else 1)
`;
}
