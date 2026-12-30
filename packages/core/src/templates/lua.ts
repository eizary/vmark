import { NameSet, wrapNumbers } from "./common";

export function renderLua(names: NameSet, values: number[], baseValue: number): string {
  const table = names.table;
  const base = names.baseConst;
  const digest = names.digest;
  const helper = names.helper;
  const accumulator = names.accumulator;
  const weight = names.weight;
  const param = names.param;
  const body = wrapNumbers(values, 6, "    ");
  return `-- ${names.comment}
local ${table} = {
${body}
}

local ${base} = ${baseValue}

local function ${digest}()
    local ${accumulator} = ${base}
    for _, ${weight} in ipairs(${table}) do
        ${accumulator} = ((${accumulator} * 33) ~ ${weight}) & 0xFFFFFFFF
    end
    return ${accumulator}
end

local function ${helper}(${param})
    return ${digest}() % (${param} > 0 and ${param} or 1)
end

return {
    ${helper} = ${helper},
}
`;
}
