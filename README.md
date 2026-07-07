# OpenTofu / Terraform Plan Highlight

Syntax highlighting and folding for the **text** output of `tofu plan` / `terraform plan`
(the no-color variety, e.g. `tofu plan -no-color > plan.txt`).

## What it does

- **Highlighting** (TextMate grammar `source.tofu-plan`):
  - Resource action headers — `# aws_x.y will be imported / created / destroyed / updated in-place`
    — colored by action (import / add = green / destroy = red / change = orange, theme-dependent).
  - Change markers `+` / `-` / `~` / `-/+` / `<=` at the start of changed lines, scoped to
    diff colors (`markup.inserted` / `markup.deleted` / `markup.changed`).
  - Attribute keys, `=`, strings (with `${...}` interpolation), numbers, `true`/`false`/`null`,
    `->` arrows, `jsonencode(...)` and other function calls, and `(known after apply)` /
    `(sensitive value)` / `(forces replacement)` annotations.
  - `Plan: N to import, ...` summary line.
- **Folding** (a brace-matched `FoldingRangeProvider`, see `extension.js`): every nested
  `{ ... }`, `[ ... ]`, and `jsonencode( ... )` block folds. Each resource also folds under
  its `# ... will be ...` header line — including `~ ... updated in-place` blocks, which
  plain indentation folding can't group (tofu prints the `~` marker in the gutter, so the
  resource line shares the header's indentation). Use **Fold All** (`⌘K ⌘0`) /
  **Unfold All** (`⌘K ⌘J`), or fold by level (`⌘K ⌘1..9`).
- **Doc links** (a `DocumentLinkProvider`, see `extension.js`): ⌘-click a resource type
  (`aws_elastic_beanstalk_environment`, in either the `# ... will be ...` header or the
  `resource "..." {` line) to open its provider registry docs, like the OpenTofu/Terraform
  extensions do in `.tf` files. The type's first segment is the provider; `resource`/`data`
  picks the resources/data-source doc category. Non-`hashicorp` providers can be added to the
  `PROVIDER_NAMESPACE` map in `extension.js` (unknowns default to `hashicorp/<name>`).
  - The **registry is chosen from the plan header**: a plan that starts with `OpenTofu used
    the selected providers ...` links to `search.opentofu.org`; one that starts with
    `Terraform used ...` links to `registry.terraform.io` (which also uses the `data-sources`
    category spelling instead of OpenTofu's `datasources`). Defaults to OpenTofu if neither
    brand appears in the first 60 lines.

## File association

Files named `*.tfplan.txt`, `tfplan*.txt`, or `tofu-plan*.txt` are recognized automatically.

For other names (e.g. `plan.txt`, `staging.plan.txt`), either:

- pick the language manually: **⇧⌘P → Change Language Mode → OpenTofu Plan**, or
- map a glob in your workspace `.vscode/settings.json`:
  ```json
  { "files.associations": { "**/*.plan.txt": "tofu-plan" } }
  ```

> `.tfplan` (without `.txt`) is intentionally **not** associated: that extension is
> conventionally the *binary* plan file from `tofu plan -out=plan.tfplan`. Capture the text
> form with `-no-color` and a `.txt` name — e.g. `tofu plan -no-color > plan.tfplan.txt`.

## Colors

Colors come from your **active color theme**, not from this extension. Tokens are tagged with
the standard diff scopes (`markup.inserted` / `markup.deleted` / `markup.changed`), which
nearly every theme renders as green / red / orange — matching `tofu`'s own terminal output,
in both light and dark themes, with nothing to configure.

To pin exact colors regardless of theme, add scoped rules to your `settings.json` (adjust to
taste):

```json
"editor.tokenColorCustomizations": {
  "textMateRules": [
    { "scope": ["markup.inserted.action.tofu-plan", "markup.inserted.marker.tofu-plan"], "settings": { "foreground": "#3fb950" } },
    { "scope": ["markup.deleted.action.tofu-plan", "markup.deleted.marker.tofu-plan"], "settings": { "foreground": "#f85149" } },
    { "scope": ["markup.changed.action.tofu-plan", "markup.changed.marker.tofu-plan"], "settings": { "foreground": "#d29922" } }
  ]
}
```

Tip: **⇧⌘P → Developer: Inspect Editor Tokens and Scopes** shows the scope under the cursor,
so you can target any token precisely.

## ANSI-colored captures

A plan captured **with** ANSI colors (e.g. piped without `-no-color`) is not handled by this
grammar — the raw escape codes show as noise. View those with an ANSI-rendering extension
(e.g. *ANSI Colors* / *"Show file as raw ANSI"*) instead, or regenerate with `-no-color`.

## Install

From the VS Code Marketplace or [Open VSX](https://open-vsx.org):

- **VS Code:** search **"OpenTofu / Terraform Plan Highlight"** in the Extensions view (⇧⌘X),
  or run `code --install-extension aryairani.tofu-plan-highlight`.
- **VSCodium / Cursor / Windsurf** (Open VSX): search the same name, or grab a `.vsix` from
  the [Releases](https://github.com/aryairani/tofu-plan-highlight/releases) page and
  **Extensions → … → Install from VSIX**.

## Development

```sh
git clone https://github.com/aryairani/tofu-plan-highlight
ln -s "$(pwd)/tofu-plan-highlight" ~/.vscode/extensions/tofu-plan-highlight
```

It then loads as an unpacked extension from `~/.vscode/extensions/`. After editing any file,
run **Developer: Reload Window** (`⇧⌘P`) to pick up changes. Build a shareable package with
`vsce package` (produces `tofu-plan-highlight-<version>.vsix`).
