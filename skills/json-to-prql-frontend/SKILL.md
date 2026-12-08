---
name: json-to-prql-frontend
description: Steps to build json-to-prql documents in a front end and show their validation errors. Use when a filter bar, data table, report or query builder in a web client has to produce a JSON query document from its state, send it to the server, or map the path of a validation error back to the control that produced it.
---

# Build json-to-prql documents in a front end

The front end turns the state of its controls into a **document**, a JSON query, and sends it to the server. The server owns the rest: the policy that limits the document, the PRQL, the SQL and the database. The browser holds the document and the rows that come back.

## 1. Install the types

Install `@json-to-prql/types` with the project's package manager: the types of the format and its lists as constants, with no runtime dependency.

Done when a value annotated `Document` passes the type check of the project.

## 2. Pair each control with its node

Call the Skill tool with "json-to-prql" to get the format. Then, for each control of the screen that changes the query (search box, filter, sort header, pager, grouping), write down the node of the document it produces.

Fill the option lists of the screen (operators, functions, aggregations, units) from the constants that `@json-to-prql/types` exports, so the screen offers exactly what the format accepts.

Done when every such control has its node written down, and no option list of the screen is a hand-written copy of a list of the format.

## 3. Derive the document from the state

Write one pure function from the state of the screen to the document **and** a map from the JSON Pointer of each node to the control that produced it. Both come out of the same pass, so they cannot drift apart.

```ts
import type { Document, Transform, ValidationError } from "@json-to-prql/types";

type QueryState = { search: string; country: string | null; page: number; pageSize: number };
type Built = { document: Document; controls: Map<string, string> };

export function build(state: QueryState): Built {
  const transforms: Transform[] = [];
  const controls = new Map<string, string>(); // JSON Pointer of a node -> id of its control
  const add = (control: string, transform: Transform) => {
    controls.set(`/transforms/${transforms.length}`, control);
    transforms.push(transform);
  };
  if (state.search !== "") {
    add("search", { filter: { field: "name", operator: "icontains", value: state.search } });
  }
  if (state.country !== null) {
    add("country", { filter: { field: "country", operator: "==", value: state.country } });
  }
  add("pagination", { take: state.pageSize, offset: state.page * state.pageSize });
  return { document: { source: "employees", transforms }, controls };
}

export function controlFor(error: ValidationError, controls: Map<string, string>): string | null {
  for (let path = error.path; path !== ""; path = path.slice(0, path.lastIndexOf("/"))) {
    const control = controls.get(path);
    if (control !== undefined) return control;
  }
  return null; // the document as a whole: show the message beside the form
}
```

- **An empty control adds no node.** The state decides whether a transform exists; the function never sends an empty list or a placeholder value.
- **What the user types goes only into `value`.** Table names, column names and operators come from the fixed lists of the screen.
- **The document carries the question only.** Tenant, user, permissions and row limits are added by the server from the session.

Done when a unit test passes the document of each representative state (empty, each control alone, every control together) through `validate` of `@json-to-prql/core`, installed as a development dependency, and gets an empty list every time.

## 4. Send the document

Send the document as the JSON body of the request, with the credentials of the session. The response is the rows, or the errors of step 5.

Keep the policy, `prqlc` and every piece of SQL on the server. A policy in the browser is a policy the user can edit, and PRQL written in the browser lacks the conditions the server adds, so it is not the query that runs.

Done when the request body is the document alone, and a search of the front-end source finds no import of `prqlc`, no policy object, no call to `toPrql` and no SQL text.

## 5. Show each error on its control

A back end that follows the `json-to-prql-backend` skill answers a rejected document with status 400 and a list of `{ code, path, message }`. For each error:

- **Control**: `controlFor(error, controls)`, with the map built for the document that was sent, kept with the request. An error path can point inside a node (`/transforms/1/filter/value`), which is why the lookup walks up.
- **Text**: the project's own message for `error.code`, from a table typed `Record<ErrorCode, string>` so a code without a message fails the type check. `error.message` is English text for developers.
- **No control** (`controlFor` returns `null`, as for the path `""`): show the message beside the form.

Any other failure status carries no path: show it beside the form too. A 422 means the document used a column or a function the server does not offer.

Done when a test gives an error at the path of each control's node, and one at a path inside it, and finds each on its control; and an error with the path `""` appears beside the form.

## 6. Validate in the browser (optional)

For feedback before the round trip, install `@json-to-prql/core` as a dependency and call `validate(document)` before sending. It returns the same list, so it feeds the code of step 5.

The browser validates the format only. The server validates the format and its policy, and stays the authority: it can still reject a document the browser accepted (`source_not_allowed`, `take_exceeds_limit`, ...).

Done when the errors of the browser and of the server go through the same function of step 5, and a document the browser accepted is still sent to a server that validates it again.
