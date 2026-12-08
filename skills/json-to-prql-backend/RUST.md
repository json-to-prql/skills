# Rust

## Install

```sh
cargo add json-to-prql serde_json prqlc
```

The crate is `json_to_prql` in code.

## From the request body to SQL

```rust
use json_to_prql::{Error, ValidationError, to_prql_str};
use prqlc::sql::Dialect;
use prqlc::{Options, Target};
use serde_json::{Value, json};

pub enum Outcome {
    Sql(String),
    Invalid(Value),  // 400: the list of { code, path, message }
    Refused(String), // 422: the report of prqlc, for the log
}

fn options_for(tenant_id: i64) -> Value {
    json!({
        "policy": {
            "allowed_sources": [{ "table": "employees", "columns": ["id", "name", "department_id"] }],
            "required_filters": [
                { "table": "employees", "filter": { "field": "tenant_id", "operator": "==", "value": tenant_id } }
            ],
            "max_take": 1000,
            "default_take": 100,
            "max_joins": 3
        }
    })
}

pub fn to_sql(body: &str, tenant_id: i64) -> Result<Outcome, Error> {
    let options = options_for(tenant_id).to_string();
    let prql = match to_prql_str(body, Some(&options)) {
        Ok(prql) => prql,
        Err(Error::InvalidDocument(errors)) => {
            let list = errors.iter().map(ValidationError::to_json).collect();
            return Ok(Outcome::Invalid(Value::Array(list)));
        }
        Err(error) => return Err(error), // Error::InvalidOptions: the policy code is wrong
    };
    let dialect = Options::default()
        .with_target(Target::Sql(Some(Dialect::Postgres)))
        .no_signature();
    match prqlc::compile(&prql, &dialect) {
        Ok(sql) => Ok(Outcome::Sql(sql)),
        Err(error) => Ok(Outcome::Refused(error.to_string())),
    }
}
```

## What the types do not say

- `to_prql_str` takes the body and the options as JSON text; `to_prql` takes both as `&serde_json::Value`. A body that is not JSON comes back as `invalid_document` at the path `""`.
- `ValidationError::to_json` gives the `{ code, path, message }` of the 400 body. `code.as_str()` is the stable text of a code.
- The target of `prqlc` is a variant of `prqlc::sql::Dialect` (`Postgres`, `MySql`, `SQLite`, `MsSql`, `DuckDb`, ...).
- `null` in the options is a value: leave a policy key out instead of setting it to `null`.
- `max_depth` also bounds the recursion of the library: input nested deeper is reported as `depth_exceeded` without being read. Keep the default or lower it.
