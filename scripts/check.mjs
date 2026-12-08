// Checks every skill of this repository. Run with `npm run check`.
//
// 1. Frontmatter of each `skills/<name>/SKILL.md`, its length, and its `agents/openai.yaml`.
// 2. Relative Markdown links and `Call the Skill tool with "<name>"` instructions resolve.
// 3. Prose rules.
// 4. Examples, against the installed `@json-to-prql/core` and `prqlc`:
//    - a `json` block directly followed by a `prql` block: `toPrql` reproduces the PRQL exactly;
//    - a `json` block after `<!-- document -->`: `validate` returns no errors;
//    - a `json` block after `<!-- invalid: [{"code": ..., "path": ...}] -->`: `validate` returns
//      exactly those errors;
//    - `<!-- options: {...} -->` before any of them gives the options;
//    - every `prql` block compiles to SQL.
// 5. Plugin manifests list what exists.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { toPrql, validate } from "@json-to-prql/core";
import prqlc from "prqlc";
import { parse as parseYaml } from "yaml";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const skillsDir = join(root, "skills");

const FRONTMATTER_KEYS = new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
  "disable-model-invocation",
]);
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_NAME = 64;
const MAX_DESCRIPTION = 1024;
const MAX_SKILL_LINES = 120;
const DEFAULT_TARGET = "sql.postgres";
const EM_DASH = String.fromCharCode(0x2014);
const IGNORED = new Set(["node_modules", ".git", ".worktrees", "package-lock.json"]);

const problems = [];
const counts = { skills: 0, links: 0, calls: 0, pairs: 0, documents: 0, invalid: 0, compiled: 0 };

function fail(file, message, line) {
  const where = relative(root, file) + (line === undefined ? "" : `:${line}`);
  problems.push(`${where}: ${message}`);
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (IGNORED.has(entry.name)) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value) {
  return typeof value === "string" && value.trim() !== "";
}

// ---------------------------------------------------------------------------------------------
// Skills: frontmatter, length, agents/openai.yaml
// ---------------------------------------------------------------------------------------------

const skillNames = existsSync(skillsDir)
  ? readdirSync(skillsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  : [];

if (skillNames.length === 0) fail(skillsDir, "no skill found");

for (const name of skillNames) {
  counts.skills += 1;
  const folder = join(skillsDir, name);
  const skillFile = join(folder, "SKILL.md");
  if (!existsSync(skillFile)) {
    fail(folder, "SKILL.md is missing");
    continue;
  }
  const text = readFileSync(skillFile, "utf8");
  const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  if (lines > MAX_SKILL_LINES) {
    fail(skillFile, `${lines} lines; the limit is ${MAX_SKILL_LINES}: disclose reference into a file beside it`);
  }

  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (match === null) {
    fail(skillFile, "frontmatter is missing: the file starts with a `---` block");
  } else {
    let data;
    try {
      data = parseYaml(match[1]);
    } catch (error) {
      fail(skillFile, `frontmatter is not valid YAML: ${error.message.split("\n")[0]}`);
    }
    if (data !== undefined && !isObject(data)) {
      fail(skillFile, "frontmatter is not a mapping");
    } else if (data !== undefined) {
      for (const key of Object.keys(data)) {
        if (!FRONTMATTER_KEYS.has(key)) fail(skillFile, `unknown frontmatter key "${key}"`);
      }
      if (data.name !== name) {
        fail(skillFile, `frontmatter name ${JSON.stringify(data.name)} is not the folder name "${name}"`);
      }
      if (!SKILL_NAME.test(name) || name.length > MAX_NAME) {
        fail(skillFile, `skill name "${name}" is not lowercase words joined by hyphens, at most ${MAX_NAME} characters`);
      }
      if (!isText(data.description)) {
        fail(skillFile, "frontmatter description is missing");
      } else if (data.description.length > MAX_DESCRIPTION) {
        fail(skillFile, `description has ${data.description.length} characters; the limit is ${MAX_DESCRIPTION}`);
      }
    }
  }

  const agentFile = join(folder, "agents", "openai.yaml");
  if (!existsSync(agentFile)) {
    fail(folder, "agents/openai.yaml is missing");
    continue;
  }
  let agent;
  try {
    agent = parseYaml(readFileSync(agentFile, "utf8"));
  } catch (error) {
    fail(agentFile, `not valid YAML: ${error.message.split("\n")[0]}`);
    continue;
  }
  const face = isObject(agent) ? agent.interface : undefined;
  for (const key of ["display_name", "short_description"]) {
    if (!isObject(face) || !isText(face[key])) fail(agentFile, `interface.${key} is missing`);
  }
}

// ---------------------------------------------------------------------------------------------
// Markdown: blocks, links, skill calls
// ---------------------------------------------------------------------------------------------

const files = walk(root);
const markdownFiles = files.filter((file) => file.endsWith(".md"));

// Splits a Markdown file into fenced blocks and the prose around them.
function readMarkdown(file) {
  const lines = readFileSync(file, "utf8").split("\n");
  const blocks = [];
  const prose = [];
  let open = null;
  lines.forEach((line, index) => {
    if (open === null) {
      const start = /^(\s*)(`{3,})([\w-]*)\s*$/.exec(line);
      if (start === null) {
        prose.push({ text: line, line: index + 1 });
        return;
      }
      open = { indent: start[1], fence: start[2], language: start[3], line: index + 1, body: [] };
      return;
    }
    if (line.trim().startsWith(open.fence) && /^`+$/.test(line.trim())) {
      blocks.push({ ...open, end: index + 1, text: open.body.map((item) => `${item}\n`).join("") });
      open = null;
      return;
    }
    open.body.push(line.startsWith(open.indent) ? line.slice(open.indent.length) : line.trimStart());
  });
  if (open !== null) fail(file, "code block is never closed", open.line);
  return { lines, blocks, prose };
}

const LINK = /\[[^\]\n]*\]\(([^)\s]+)\)/g;
const SKILL_CALL = /call the skill tool with\s+["“]([^"”]+)["”]/gi;

for (const file of markdownFiles) {
  const { prose } = readMarkdown(file);
  const owner = relative(skillsDir, file).split(sep);
  const skillFolder = !owner[0].startsWith("..") && owner.length > 1 ? join(skillsDir, owner[0]) : null;

  for (const { text, line } of prose) {
    for (const call of text.matchAll(SKILL_CALL)) {
      if (/^<.*>$/.test(call[1])) continue; // a placeholder in a rule, not an instruction
      counts.calls += 1;
      if (!skillNames.includes(call[1])) fail(file, `the Skill tool is called with "${call[1]}", which is not a skill here`, line);
    }

    for (const link of text.replace(/`[^`\n]*`/g, "").matchAll(LINK)) {
      const target = link[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) continue;
      counts.links += 1;
      const path = resolve(dirname(file), decodeURIComponent(target.split("#")[0]));
      if (!existsSync(path)) {
        fail(file, `link to "${target}" does not resolve`, line);
      } else if (skillFolder !== null && !path.startsWith(skillFolder + sep)) {
        fail(file, `link to "${target}" leaves the skill folder: call the Skill tool with the other skill instead`, line);
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Prose rules
// ---------------------------------------------------------------------------------------------

for (const file of files) {
  if (statSync(file).size > 1_000_000) continue;
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, index) => {
      if (line.includes(EM_DASH)) fail(file, "em-dash: write a colon, a comma or two sentences", index + 1);
    });
}

// ---------------------------------------------------------------------------------------------
// Examples
// ---------------------------------------------------------------------------------------------

// The comments directly above a block: `<!-- options: {...} -->`, `<!-- document -->`,
// `<!-- invalid: [...] -->`.
function markersAbove(file, lines, block) {
  const markers = {};
  for (let index = block.line - 2; index >= 0; index -= 1) {
    const match = /^\s*<!--\s*(options|document|invalid)(?::\s*(.+?))?\s*-->\s*$/.exec(lines[index]);
    if (match === null) break;
    if (match[1] === "document") {
      markers.document = true;
      continue;
    }
    try {
      markers[match[1]] = JSON.parse(match[2] ?? "");
    } catch {
      fail(file, `the "${match[1]}" comment does not hold valid JSON`, index + 1);
    }
  }
  return markers;
}

function compile(file, block, target) {
  const options = new prqlc.CompileOptions();
  options.signature_comment = false;
  if (!/^prql target:/.test(block.text)) options.target = target;
  try {
    prqlc.compile(block.text, options);
    counts.compiled += 1;
  } catch (error) {
    let reason = String(error.message);
    try {
      reason = JSON.parse(reason).inner.map((item) => item.reason).join("; ");
    } catch {}
    fail(file, `the PRQL does not compile: ${reason}`, block.line);
  }
}

function sameErrors(actual, expected) {
  return (
    Array.isArray(expected) &&
    actual.length === expected.length &&
    actual.every((item, index) => item.code === expected[index]?.code && item.path === expected[index]?.path)
  );
}

for (const file of markdownFiles) {
  const { lines, blocks } = readMarkdown(file);
  blocks.forEach((block, index) => {
    const before = blocks[index - 1];
    const after = blocks[index + 1];

    if (block.language === "prql") {
      if (before?.language !== "json" || before.end + 1 !== block.line) {
        fail(file, "a prql block comes directly after the json block of its document, with no line between", block.line);
      }
      compile(file, block, DEFAULT_TARGET);
      return;
    }
    if (block.language !== "json") return;

    const markers = markersAbove(file, lines, block);
    const paired = after?.language === "prql" && block.end + 1 === after.line;
    const kinds = [paired, markers.document === true, markers.invalid !== undefined].filter(Boolean).length;
    if (kinds !== 1) {
      fail(
        file,
        "a json block is exactly one of: followed directly by its prql block, marked `<!-- document -->`, or marked `<!-- invalid: [...] -->`",
        block.line,
      );
      return;
    }

    let document;
    try {
      document = JSON.parse(block.text);
    } catch (error) {
      fail(file, `the json block is not valid JSON: ${error.message}`, block.line);
      return;
    }

    let errors;
    try {
      errors = validate(document, markers.options);
    } catch (error) {
      fail(file, `the options are rejected: ${error.message}`, block.line);
      return;
    }
    const found = JSON.stringify(errors.map(({ code, path }) => ({ code, path })));

    if (markers.invalid !== undefined) {
      counts.invalid += 1;
      if (!sameErrors(errors, markers.invalid)) {
        fail(file, `the errors differ from the comment; the library reports ${found}`, block.line);
      }
      return;
    }
    if (errors.length > 0) {
      fail(file, `the document is invalid; the library reports ${found}`, block.line);
      return;
    }
    if (markers.document === true) {
      counts.documents += 1;
      return;
    }
    counts.pairs += 1;
    const prql = toPrql(document, markers.options);
    if (prql !== after.text) {
      fail(file, `the PRQL differs from what the library produces:\n${prql.replace(/^/gm, "    ")}`, after.line);
    }
  });
}

if (counts.pairs === 0) fail(skillsDir, "no json and prql example found");

// ---------------------------------------------------------------------------------------------
// Plugin manifests
// ---------------------------------------------------------------------------------------------

function readJson(file) {
  if (!existsSync(file)) {
    fail(file, "file is missing");
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    fail(file, `not valid JSON: ${error.message}`);
    return undefined;
  }
}

const pluginFile = join(root, ".claude-plugin", "plugin.json");
const marketplaceFile = join(root, ".claude-plugin", "marketplace.json");
const plugin = readJson(pluginFile);
const marketplace = readJson(marketplaceFile);

if (plugin !== undefined) {
  if (!isText(plugin.name)) fail(pluginFile, "name is missing");
  const listed = Array.isArray(plugin.skills) ? plugin.skills : [];
  const expected = skillNames.map((name) => `./skills/${name}`);
  if (JSON.stringify([...listed].sort()) !== JSON.stringify(expected)) {
    fail(pluginFile, `skills must list exactly ${JSON.stringify(expected)}`);
  }
}
if (marketplace !== undefined && plugin !== undefined) {
  const entries = Array.isArray(marketplace.plugins) ? marketplace.plugins : [];
  if (!entries.some((entry) => entry.name === plugin.name)) {
    fail(marketplaceFile, `plugins has no entry named "${plugin.name}"`);
  }
}

// ---------------------------------------------------------------------------------------------

if (problems.length > 0) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} problem(s)`);
  process.exit(1);
}

console.log(
  [
    `${counts.skills} skills`,
    `${counts.links} links`,
    `${counts.calls} skill calls`,
    `${counts.pairs} json and prql examples reproduced`,
    `${counts.documents} documents valid`,
    `${counts.invalid} invalid documents with the expected errors`,
    `${counts.compiled} prql blocks compiled`,
  ].join("\n"),
);
