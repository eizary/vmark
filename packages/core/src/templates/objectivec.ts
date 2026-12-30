import { NameSet, wrapNumbers } from "./common";

export function renderObjectiveC(names: NameSet, values: number[], baseValue: number): string {
  const table = names.table;
  const base = names.baseConst;
  const digest = names.digest;
  const helper = names.helper;
  const accumulator = names.accumulator;
  const index = names.index;
  const param = names.param;
  const body = wrapNumbers(values, 6, "    ");
  return `// ${names.comment}
#include <stddef.h>
#include <stdint.h>

static const int32_t ${table}[] = {
${body}
};

static const int32_t ${base} = ${baseValue};

static int32_t ${digest}(void) {
    int32_t ${accumulator} = ${base};
    for (size_t ${index} = 0; ${index} < sizeof(${table}) / sizeof(${table}[0]); ${index}++) {
        ${accumulator} = (${accumulator} * 33) ^ ${table}[${index}];
    }
    return ${accumulator};
}

int32_t ${helper}(int32_t ${param}) {
    return ${digest}() % (${param} > 0 ? ${param} : 1);
}
`;
}
