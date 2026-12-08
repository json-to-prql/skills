# json-to-prql skills

Agent skills that teach a coding agent (Claude Code, Codex, Cursor and others) to integrate [json-to-prql](https://github.com/json-to-prql/json-to-prql) in a project.

json-to-prql turns a JSON query document, built by a front end, into [PRQL](https://prql-lang.org) text; the back end compiles that PRQL to SQL with `prqlc`. With these skills installed, an agent knows the document format, how to build documents from the state of a user interface, and how to receive them in a back end behind a policy: allowed tables and columns, tenant filters and row limits.

## Install

```sh
npx skills add json-to-prql/skills
```

To install some of the skills, name them. The front-end and back-end skills both call `json-to-prql`, so keep it in the list:

```sh
npx skills add json-to-prql/skills --skill json-to-prql json-to-prql-backend
```

In Claude Code, the repository also installs as a plugin:

```text
/plugin marketplace add json-to-prql/skills
/plugin install json-to-prql@json-to-prql
```

## Skills

All three are model-invoked: the agent reaches for them when the task matches, and you can also name one in a prompt.

- [`json-to-prql`](skills/json-to-prql/SKILL.md): the document format. Sources, transforms, conditions, expressions, functions and the validation errors.
- [`json-to-prql-frontend`](skills/json-to-prql-frontend/SKILL.md): build documents from the state of a user interface, send them, and show each validation error on the control that produced it.
- [`json-to-prql-backend`](skills/json-to-prql-backend/SKILL.md): receive documents in JavaScript, TypeScript, Python or Rust. Write the policy, generate the PRQL, compile it to SQL with `prqlc`, run it and answer errors.

## Update

```sh
npx skills update
```

## Develop

```sh
npm ci
npm run check
```

The check runs every example of every skill against the published `@json-to-prql/core` and compiles the PRQL with `prqlc`. The rules for writing a skill are in [AGENTS.md](AGENTS.md).

## License

MIT
