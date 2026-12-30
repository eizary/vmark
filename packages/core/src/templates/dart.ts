import { NameSet, toCamelCase, wrapNumbers } from "./common";

export function renderDart(names: NameSet, values: number[], baseValue: number): string {
  const table = toCamelCase(names.table);
  const base = toCamelCase(names.baseConst);
  const digest = toCamelCase(names.digest);
  const helper = toCamelCase(names.helper);
  const accumulator = toCamelCase(names.accumulator);
  const weight = toCamelCase(names.weight);
  const param = toCamelCase(names.param);
  const body = wrapNumbers(values, 6, "  ");
  return `// ${names.comment}
const List<int> ${table} = <int>[
${body},
];

const int ${base} = ${baseValue};

final int ${digest} = () {
  var ${accumulator} = ${base};
  for (final ${weight} in ${table}) {
    ${accumulator} = (${accumulator} * 33 ^ ${weight}) & 0xFFFFFFFF;
  }
  return ${accumulator};
}();

int ${helper}(int ${param}) {
  return ${digest} % (${param} > 0 ? ${param} : 1);
}
`;
}
