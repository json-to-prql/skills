# Python

## Install

```sh
uv add json-to-prql prqlc
```

With pip: `pip install json-to-prql prqlc`. The import name is `json_to_prql`.

## From the request body to SQL

```python
from dataclasses import asdict

import prqlc
from json_to_prql import JsonToPrqlError, Options, to_prql

COMPILE = prqlc.CompileOptions(target="sql.postgres", signature_comment=False)


def options_for(tenant_id: int) -> Options:
    return {
        "policy": {
            "allowed_sources": [{"table": "employees", "columns": ["id", "name", "department_id"]}],
            "required_filters": [
                {
                    "table": "employees",
                    "filter": {"field": "tenant_id", "operator": "==", "value": tenant_id},
                },
            ],
            "max_take": 1000,
            "default_take": 100,
            "max_joins": 3,
        }
    }


def to_sql(body: str | bytes, tenant_id: int) -> tuple[int, object]:
    try:
        prql = to_prql(body, options_for(tenant_id))
    except JsonToPrqlError as error:
        return 400, [asdict(problem) for problem in error.errors]
    # A malformed policy raises JsonToPrqlOptionsError: let it reach the handler that answers 500.
    try:
        return 200, prqlc.compile(prql, options=COMPILE)
    except ValueError as error:  # prqlc raises a plain ValueError
        print(error)
        return 422, None
```

## What the types do not say

- Pass the request body as it arrived, `str` or `bytes`: a `str` is always read as JSON text. A decoded value (`dict`, `list`, ...) is accepted too. A body that is not JSON comes back as `invalid_document` at the path `""`.
- `prqlc.compile` raises a plain `ValueError` with the report of the compiler as its text.
- `JsonToPrqlOptionsError` and `JsonToPrqlError` do not inherit from each other: catching the second never hides the first.
- Each error is a frozen dataclass: `asdict` gives the `{code, path, message}` of the 400 body.
- `None` in the options is JSON `null`, and `null` is a value: leave a policy key out instead of setting it to `None`.
