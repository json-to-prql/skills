# Sources

Where the rows of a pipeline come from: the value of `source`, and the relation given to `join`, `append`, `union`, `intersect` and `remove`.

| JSON                                                         | PRQL                            |
| ------------------------------------------------------------ | ------------------------------- |
| `"employees"`                                                | `from employees`                |
| `"public.employees"`                                         | `from public.employees`         |
| `"dw.sales.orders"`                                          | `from dw.sales.orders`          |
| `{ "table": "employees", "schema": "public", "alias": "e" }` | `from e = public.employees`     |
| `{ "table": "orders", "schema": "sales", "database": "dw" }` | `from dw.sales.orders`          |
| `{ "ref": "high_earners", "alias": "h" }`                    | `from h = high_earners`         |
| `{ "records": [{ "id": 1, "name": "Ana" }] }`                | `from [{id = 1, name = "Ana"}]` |
| `{ "columns": ["id", "name"], "data": [[1, "Ana"]] }`        | `from [{id = 1, name = "Ana"}]` |

## Tables

- A string is split on dots into one to three segments: `[database.][schema.]table`.
- In the object form each key is one segment, so a table whose name contains a dot is written `{ "table": "v1.events", "schema": "raw" }`. `database` needs `schema`.
- `alias` is accepted on `table` and `ref` when they are the source of a pipeline. A relation given to `join` takes its alias from the `join` transform; the set operations take none.
- Relation aliases are unique within a pipeline (`duplicate_name`).

## `let` and `ref`

Each item of the root key `let` is `{ "name", "source", "transforms"? }`: a named relation, a CTE in SQL. It is used through `{ "ref": name }`.

```json
{
  "let": [
    {
      "name": "high_earners",
      "source": "employees",
      "transforms": [{ "filter": { "field": "salary", "operator": ">", "value": 10000 } }]
    }
  ],
  "source": { "ref": "high_earners" }
}
```
```prql
let high_earners = (
  from employees
  filter this.salary > 10000
)

from high_earners
```

- A `let` may `ref` only the ones before it in the list; the main query may `ref` any. Anything else is `unknown_ref`.
- Names are unique (`duplicate_name`).
- A string or `table` never refers to a `let`. A table without schema named like a `let` of the document is `duplicate_name`: write `{ "ref": name }`.

## Queries as relations

Wherever a relation is expected, a query `{ "source", "transforms"? }` is a subquery:

```json
{
  "source": { "table": "employees", "alias": "e" },
  "transforms": [
    {
      "join": {
        "source": "departments",
        "transforms": [{ "filter": { "field": "active", "operator": "==", "value": true } }]
      },
      "alias": "d",
      "side": "left",
      "on": [{ "left": "department_id", "right": "id" }]
    },
    { "select": ["e.name", "d.title"] }
  ]
}
```
```prql
from e = employees
join side:left d = (
  from departments
  filter this.active == true
) (this.department_id == that.id)
select {e.name, d.title}
```

## Inline data

`records` and `columns`/`data` carry the rows inside the document. They are rejected with `inline_data_disabled` unless the back end enables `allow_inline_data`.

- `records`: at least one record, every record with the same non-empty set of keys. The columns come out sorted by the Unicode code point of their names; to choose the order, use `columns`/`data`.
- `columns`/`data`: distinct column names, and exactly one value per column in every row.
- A value is a string, a number, a boolean, `null`, or `{ "date" }`, `{ "time" }`, `{ "timestamp" }`.

<!-- options: {"policy":{"allow_inline_data":true}} -->
```json
{
  "source": { "columns": ["id", "name"], "data": [[1, "Ana"], [2, "Bia"]] }
}
```
```prql
from [{id = 1, name = "Ana"}, {id = 2, name = "Bia"}]
```
