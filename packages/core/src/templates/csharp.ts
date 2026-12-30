import { NameSet, wrapNumbers } from "./common";

export function renderCsharp(names: NameSet, values: number[], baseValue: number): string {
  const table = wrapNumbers(values, 4, "            ");
  return `using System;

namespace ${names.namespace}
{
    /// <summary>${names.comment}</summary>
    internal static class ${names.className}
    {
        private const int ${names.baseConst} = ${baseValue};

        private static readonly int[] ${names.table} =
        {
${table}
        };

        private static readonly int ${names.digest};

        static ${names.className}()
        {
            int ${names.accumulator} = ${names.baseConst};
            for (int ${names.index} = 0; ${names.index} < ${names.table}.Length; ${names.index}++)
            {
                ${names.accumulator} = unchecked(${names.accumulator} * 33 ^ ${names.table}[${names.index}]);
            }

            ${names.digest} = ${names.accumulator};
        }

        internal static int ${names.helper}(int ${names.param})
        {
            return ${names.digest} % (${names.param} > 0 ? ${names.param} : 1);
        }
    }
}
`;
}
