import { NameSet, toConstantCase, wrapNumbers } from "./common";

export function renderRust(names: NameSet, values: number[], baseValue: number): string {
  const table = toConstantCase(names.table);
  const base = toConstantCase(names.baseConst);
  const digest = names.digest;
  const helper = names.helper;
  const accumulator = names.accumulator;
  const weight = names.weight;
  const param = names.param;
  const body = wrapNumbers(values, 6, "    ");
  return `// ${names.comment}

const ${table}: &[u32] = &[
${body},
];

const ${base}: u32 = ${baseValue};

fn ${digest}() -> u32 {
    let mut ${accumulator} = ${base};
    for ${weight} in ${table} {
        ${accumulator} = ${accumulator}.wrapping_mul(33) ^ *${weight};
    }
    ${accumulator}
}

pub fn ${helper}(${param}: u32) -> u32 {
    let divisor = if ${param} > 0 { ${param} } else { 1 };
    ${digest}() % divisor
}
`;
}
