# Rules of this repository

This repository holds agent skills for json-to-prql. A skill is a document an agent reads while it works in someone else's project, with no other knowledge of json-to-prql. Every rule below serves one aim: the agent takes the same path every time it reads the skill.

## Layout

```text
skills/<name>/SKILL.md            the skill: frontmatter, then steps or reference
skills/<name>/<TOPIC>.md          disclosed reference, reached from SKILL.md
skills/<name>/agents/openai.yaml  interface.display_name and interface.short_description
scripts/check.mjs                 the check behind `npm run check`
.claude-plugin/                   plugin and marketplace manifests; plugin.json lists every skill
```

## Order of a change

1. Edit the skill. For a new fact, find it first in the specification or a package README of [json-to-prql](https://github.com/json-to-prql/json-to-prql), or observe it by running the published library; write only what you verified.
2. Run a language snippet you added or changed once, against the published package, before you keep it. The check cannot run it.
3. Run `npm run check` until it passes.
4. Re-read the changed skill against the rules below and prune.

A new skill also gets its `agents/openai.yaml`, its line in `.claude-plugin/plugin.json` and its entry in `README.md`.

## Invocation

Every skill here is **model-invoked**: it keeps a `description`, so an agent reaches it on its own and another skill can call it. Frontmatter holds `name`, equal to the folder, and `description`.

The description is a **context pointer**. It is loaded on every turn of every project that installs the skill, so each word pays rent:

- Say what the material is, then "Use when" and one trigger for each distinct case the skill handles.
- Put the leading word first. Write each case once: a synonym is the same trigger paid twice.
- Address the model, in at most 1024 characters.

One skill reaches another by an explicit instruction: `Call the Skill tool with "<name>"`. A Markdown link stays inside its own skill folder.

## Single source of truth

- The document format lives in the `json-to-prql` skill and nowhere else. The other skills call it.
- The policy and the handling of a request live in `json-to-prql-backend`.
- What the reader's environment already shows stays there: the README and the types of an installed package, the output of `--help`. Write what looking would not reveal: the reason behind a rule, the gotcha no type confesses, the order of the work.

## Information hierarchy

Place each piece by how soon the agent needs it:

1. **Steps** in `SKILL.md`: what the agent does, in order.
2. **Reference** in `SKILL.md`: what every path through the skill consults.
3. **Disclosed reference** in a file beside it: what only some paths reach, such as one language or one topic.

A pointer to a disclosed file says when to read it ("read before writing a transform"), since its wording decides whether the agent goes. Keep a concept's definition, rules and caveats under one heading. `SKILL.md` stays within 120 lines; when it grows past that, disclose.

## Steps

Every step ends on a **completion criterion**: a sentence starting with "Done when" that the agent can check and that demands the whole job, such as "done when a request without the tenant filter in the document still returns only that tenant's rows". A criterion the agent cannot check is rewritten until it can.

A security rule sits inside the step it governs, with its reason beside it. An agent that knows the reason applies the rule to the case the skill did not foresee.

## Wording

- Use **leading words**: one precise term per concept (document, policy, principal key, relation), repeated as the same token everywhere.
- State the behaviour you want. Keep a prohibition only as a hard guardrail, next to the behaviour that replaces it.
- Delete a sentence that changes nothing in what the agent does. Delete a meaning that already appears elsewhere.
- Write in English, in plain sentences, with commas, colons and full stops as the only punctuation between clauses.

## Examples

Examples are the contract with the reader's agent, so the check runs them against the installed `@json-to-prql/core` and `prqlc`:

- A `json` block directly followed by a `prql` block, with no line between them: the library must produce exactly that PRQL from that document.
- `<!-- document -->` above a `json` block: the document must validate with no errors.
- `<!-- invalid: [{"code": "...", "path": "..."}] -->` above a `json` block: validation must report exactly those errors, in that order.
- `<!-- options: {...} -->` above any of them gives the options, policy included.
- Every `prql` block must compile with `prqlc`, for the target in its header or for PostgreSQL.

Every `json` block is one of the first three. Show a fragment of a document as inline code or in a `text` block. Snippets in a programming language stay minimal, because nothing reruns them.
