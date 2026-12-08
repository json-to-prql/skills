---
name: json-to-prql-backend
description: Steps to receive a json-to-prql document in a back end and run it safely, from policy to PRQL to SQL. Use when adding or changing a server endpoint that accepts a JSON query document in JavaScript, TypeScript, Python or Rust, when writing or reviewing its policy (allowed tables and columns, tenant filters, row limits), or when compiling the PRQL with prqlc for a SQL dialect.
---

# Receive json-to-prql documents in a back end

The client sends a **document**: a JSON query. The server turns it into PRQL under a **policy**, compiles the PRQL to SQL with `prqlc`, and runs the SQL. The document is untrusted input, written by whoever controls the client; everything that limits it is server code.

To read or write a document (tests, fixtures, a rejected request), call the Skill tool with "json-to-prql".

## 1. Find the language and the database

Read the one file for the language of the project, and only that one:

- `package.json`: [JAVASCRIPT.md](JAVASCRIPT.md), for JavaScript and TypeScript.
- `pyproject.toml` or `requirements.txt`: [PYTHON.md](PYTHON.md).
- `Cargo.toml`: [RUST.md](RUST.md).

A project in another language has no library to install: tell the user and stop.

Find the SQL database and the driver the project already uses, and take its row in [Dialects](#dialects).

Done when you can name the language file, the driver, the `prqlc` target and the value of `allow_backslashes`.

## 2. Install

Run the install command of the language file with the project's package manager. Done when a file that imports the library and `prqlc` builds or runs in the project.

## 3. Write the policy

Write one function from the authenticated session to the options, in server code. No field of the request reaches it: a policy the client can influence is a policy the client writes.

| Policy key                             | Set it to                                                              | Reason                                                                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `allowed_sources`                      | Every table the endpoint serves, each as `{ "table", "columns" }`      | Without it a document reads any table. Without `columns`, a document with no `select` returns every column of the table       |
| `required_filters`                     | One per table whose rows belong to a tenant or a user, with the value taken from the session | The filter is added after every occurrence of the table (root, joins, subqueries, `let`, set operations), so no document reads another tenant's rows |
| `max_take`, `default_take`             | The largest page, and the page a document with no `take` gets          | Without them a document returns the whole table. `default_take` is at most `max_take`                                         |
| `max_joins`                            | The most joins a screen of the product needs                           | It bounds the cost of one query to the database                                                                              |
| `allow_raw_prql`, `allow_inline_data`  | Leave both out: they are off by default                                | Raw PRQL can name any table and removes every guarantee of the policy. Inline data lets the client bring rows of its own      |
| `allow_backslashes`                    | `true` only where [Dialects](#dialects) says so                        | Where a backslash escapes the next character of a SQL string, it changes the value and can swallow the closing quote          |

- **Tables are matched exactly**, segment by segment: a policy for `public.employees` does not cover `employees`. Write each table in `allowed_sources` and in `required_filters` with the same spelling; every other spelling is then rejected with `source_not_allowed`.
- **`columns` is enforced by `prqlc`**: the library adds a `select` of the allowed columns after the table, and `prqlc` then refuses any other column. A required filter runs before that `select`, so it can use a column the document cannot see (`tenant_id` below).
- Also available: `clamp_take: true` lowers a `take` above `max_take` instead of rejecting it; `allowed_functions` lists the functions and aggregation types a document may use; `max_depth` is the deepest JSON nesting, 64 by default.

<!-- options: {"policy":{"allowed_sources":[{"table":"employees","columns":["id","name","department_id"]},{"table":"departments","columns":["id","title"]}],"required_filters":[{"table":"employees","filter":{"field":"tenant_id","operator":"==","value":42}}],"max_take":1000,"default_take":100,"max_joins":3}} -->
```json
{
  "source": "employees",
  "transforms": [
    { "join": "departments", "on": [{ "left": "department_id", "right": "id" }] },
    { "select": ["employees.name", "departments.title"] }
  ]
}
```
```prql
from employees
filter this.tenant_id == 42
select {this.id, this.name, this.department_id}
join departments = (
  from departments
  select {this.id, this.title}
) (this.department_id == that.id)
select {employees.name, departments.title}
take 100
```

Done when every table the endpoint serves is in `allowed_sources` with its `columns`, every table with tenant or user rows has a required filter, and a test that builds the options for two sessions gets two different filter values.

## 4. Generate the PRQL

Call `to_prql` (`toPrql` in JavaScript) with the request body and the options: one call validates the document against the format and the policy, and returns the PRQL. Follow the function of the language file.

Done when a test shows both: the PRQL of a document with no filter and no `take` contains the tenant filter and `take <default_take>`, as above; and a document that names a table outside the policy is rejected like this one:

<!-- options: {"policy":{"allowed_sources":[{"table":"employees","columns":["id","name"]}]}} -->
<!-- invalid: [{"code":"source_not_allowed","path":"/source"}] -->
```json
{ "source": "salaries" }
```

## 5. Compile to SQL

Compile the PRQL with `prqlc`, with the target of the database from [Dialects](#dialects).

`prqlc` refuses the PRQL of a valid document when it uses a column outside `columns`, an unqualified column after a join, or a function the dialect lacks. That is a mistake of the client, reported without a JSON path.

Done when the SQL of the test document of step 4 has the tenant condition in its `WHERE` and the row limit, and a document that selects a column outside `columns` fails to compile.

## 6. Run the SQL

Give the SQL text to the driver as it is: the values are already written in it, so there are no parameters to bind. Connect with a database role that can only read the tables of the policy: the library writes PRQL and nothing else, so the database's own permissions still decide what a statement may touch.

Done when, against a database that holds rows of two tenants:

- a request whose document carries no tenant filter returns only the rows of the session's tenant;
- a document with no `take` returns at most `default_take` rows;
- a document that names another table, or a column outside `columns`, returns no rows of it.

## 7. Answer the errors

| Failure                                         | Meaning                                              | Response                                                                  |
| ----------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------- |
| The library reports validation errors           | The document breaks the format or the policy         | 400, with the list `[{ "code", "path", "message" }]` as the body, unchanged: the front end maps each `path` to a control |
| The library rejects the options                 | The policy function is wrong: a server bug           | 500. Log it and fix the policy code                                       |
| `prqlc` refuses the PRQL                        | A column or function the client may not use          | 422, with a message of the project's own. Log the text of `prqlc`         |
| The database refuses the SQL                    | A column that does not exist, or a type mismatch     | The project's usual handling of a failed query                            |

Done when a test of the endpoint gets a 400 with `invalid_document` at `/transforms/0/take` for the body `{"source": "<an allowed table>", "transforms": [{"take": 0}]}`, a 422 for a column outside `columns`, and the SQL never appears in a response.

## Dialects

| Database                                                                        | `prqlc` target                                           | `allow_backslashes` |
| ------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------- |
| PostgreSQL with `standard_conforming_strings` on, SQLite, DuckDB, SQL Server    | `sql.postgres`, `sql.sqlite`, `sql.duckdb`, `sql.mssql`  | may be `true`       |
| MySQL, BigQuery, ClickHouse, Snowflake                                          | `sql.mysql`, `sql.bigquery`, `sql.clickhouse`, `sql.snowflake` | leave it out        |

For a database outside this table, use the target `prqlc` offers for it and leave `allow_backslashes` out.
