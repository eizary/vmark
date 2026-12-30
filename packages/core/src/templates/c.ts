import { NameSet, wrapNumbers } from "./common";

export function renderC(names: NameSet, values: number[], baseValue: number): string {
  const table = names.table;
  const base = names.baseConst;
  const digest = names.digest;
  const helper = names.helper;
  const accumulator = names.accumulator;
  const index = names.index;
  const param = names.param;
  const body = wrapNumbers(values, 6, "    ");
  return `/* ${names.comment} */
#include <stddef.h>
#include <stdint.h>

static const uint32_t ${table}[] = {
${body},
};

static const uint32_t ${base} = ${baseValue}u;

static uint32_t ${digest}(void) {
    uint32_t ${accumulator} = ${base};
    for (size_t ${index} = 0; ${index} < sizeof(${table}) / sizeof(${table}[0]); ${index}++) {
        ${accumulator} = (${accumulator} * 33u) ^ ${table}[${index}];
    }
    return ${accumulator};
}

uint32_t ${helper}(uint32_t ${param}) {
    return ${digest}() % (${param} > 0 ? ${param} : 1u);
}
`;
}
