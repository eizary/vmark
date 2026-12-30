import { NameSet, toPascalCase, wrapNumbers } from "./common";

export function renderElixir(names: NameSet, values: number[], baseValue: number): string {
  const moduleName = toPascalCase(names.className);
  const table = names.table;
  const base = names.baseConst;
  const digest = names.digest;
  const helper = names.helper;
  const accumulator = names.accumulator;
  const weight = names.weight;
  const param = names.param;
  const body = wrapNumbers(values, 6, "    ");
  return `# ${names.comment}
defmodule ${moduleName} do
  @${table} [
${body}
  ]

  @${base} ${baseValue}

  def ${helper}(${param}) when is_integer(${param}) do
    divisor = if ${param} > 0, do: ${param}, else: 1
    rem(${digest}(), divisor)
  end

  defp ${digest} do
    Enum.reduce(@${table}, @${base}, fn ${weight}, ${accumulator} ->
      Bitwise.bxor(${accumulator} * 33, ${weight})
    end)
  end
end
`;
}
