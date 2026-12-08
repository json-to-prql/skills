# JavaScript and TypeScript

## Install

```sh
npm install @json-to-prql/core prqlc
```

## From the request body to SQL

```ts
import { JsonToPrqlError, toPrql, type Options, type ValidationError } from "@json-to-prql/core";
import prqlc from "prqlc";

function optionsFor(tenantId: number): Options {
  return {
    policy: {
      allowed_sources: [{ table: "employees", columns: ["id", "name", "department_id"] }],
      required_filters: [
        { table: "employees", filter: { field: "tenant_id", operator: "==", value: tenantId } },
      ],
      max_take: 1000,
      default_take: 100,
      max_joins: 3,
    },
  };
}

type Outcome =
  | { status: 200; sql: string }
  | { status: 400; errors: ValidationError[] }
  | { status: 422 };

export function toSql(body: unknown, tenantId: number): Outcome {
  let prql: string;
  try {
    prql = toPrql(body, optionsFor(tenantId));
  } catch (error) {
    if (error instanceof JsonToPrqlError) return { status: 400, errors: error.errors };
    throw error; // JsonToPrqlOptionsError: the policy code is wrong
  }

  const compileOptions = new prqlc.CompileOptions();
  compileOptions.target = "sql.postgres";
  compileOptions.signature_comment = false;
  try {
    return { status: 200, sql: prqlc.compile(prql, compileOptions) as string };
  } catch (error) {
    console.error(JSON.parse((error as Error).message).inner[0].reason);
    return { status: 422 };
  }
}
```

## What the types do not say

- `body` is the decoded JSON value or the JSON text. A string is always read as JSON text, so a body that is not JSON comes back as `invalid_document` at the path `""`.
- `prqlc.compile` throws a plain `Error` whose `message` is JSON: the reasons are in `inner[].reason`.
- `JsonToPrqlOptionsError` is a separate class from `JsonToPrqlError`. Let it reach the handler that answers 500.
- Annotate the policy function with `Options`, as above, so a misspelled policy key fails the type check before it fails at run time.
