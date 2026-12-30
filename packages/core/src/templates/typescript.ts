import { NameSet, wrapNumbers } from "./common";

export function renderTypescript(names: NameSet, values: number[], baseValue: number): string {
  const table = wrapNumbers(values, 4, "  ");
  return `/**
 * ${names.comment}
 */
const ${names.table}: readonly number[] = [
${table}
];

const ${names.baseConst} = ${baseValue};

const ${names.digest} = ${names.table}.reduce(
  (${names.accumulator}, ${names.weight}) => ((${names.accumulator} * 33) ^ ${names.weight}) >>> 0,
  ${names.baseConst}
);

export function ${names.helper}(${names.param}: number): number {
  return ${names.digest} % (${names.param} > 0 ? ${names.param} : 1);
}
`;
}
