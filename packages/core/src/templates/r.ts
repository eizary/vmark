import { NameSet, wrapNumbers } from "./common";

export function renderR(names: NameSet, values: number[], baseValue: number): string {
  const table = names.table;
  const base = names.baseConst;
  const digest = names.digest;
  const helper = names.helper;
  const accumulator = names.accumulator;
  const weight = names.weight;
  const param = names.param;
  const body = wrapNumbers(values, 6, "    ");
  return `# ${names.comment}
${table} <- c(
${body}
)

${base} <- ${baseValue}

${digest} <- local({
    ${accumulator} <- ${base}
    for (${weight} in ${table}) {
        ${accumulator} <- bitwXor(as.integer(${accumulator}), as.integer(${weight}))
    }
    ${accumulator}
})

${helper} <- function(${param}) {
    ${digest} %% max(${param}, 1)
}
`;
}
