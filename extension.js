// Folding for `tofu plan` / `terraform plan` text output.
//
// Indentation folding can't group a changed resource under its `# ... will be
// updated in-place` header, because tofu prints the change marker in the gutter
// (`  ~ resource {`) so the resource line has the same leading indentation (2) as
// the `#` header — they look like siblings. This provider folds by matching
// brackets instead (marker-agnostic), and additionally folds each resource under
// its `#` header so the whole block collapses to a single summary line.

const vscode = require("vscode");

/** A `#` resource action header, e.g. `# aws_x.y will be updated in-place`. */
const HEADER_RE = /^\s*#\s.*(?:will be\b|must be replaced\b)/;

// --- Doc links -------------------------------------------------------------
//
// cmd+click a resource type (e.g. `aws_elastic_beanstalk_environment`) to open
// its provider registry docs, like the OpenTofu/Terraform extensions do in `.tf`
// files. The type's first segment is the provider; the rest is the doc page.
//   aws_elastic_beanstalk_environment
//     -> .../hashicorp/aws/latest/docs/resources/elastic_beanstalk_environment
//
// Which registry to link is chosen from the plan header (`OpenTofu used the
// selected providers ...` vs `Terraform used ...`). The two registries differ in
// host/path and in the data-source category slug (both verified against their
// APIs): OpenTofu uses `datasources`, Terraform uses `data-sources`.
const REGISTRY = {
  opentofu: { base: "https://search.opentofu.org/provider", dataSources: "datasources" },
  terraform: { base: "https://registry.terraform.io/providers", dataSources: "data-sources" },
};

/** Provider short name -> registry `namespace/name`. Unknowns default to `hashicorp/<name>`. */
const PROVIDER_NAMESPACE = {
  aws: "hashicorp/aws",
  google: "hashicorp/google",
  "google-beta": "hashicorp/google-beta",
  azurerm: "hashicorp/azurerm",
  azuread: "hashicorp/azuread",
  random: "hashicorp/random",
  null: "hashicorp/null",
  tls: "hashicorp/tls",
  time: "hashicorp/time",
  local: "hashicorp/local",
  archive: "hashicorp/archive",
  external: "hashicorp/external",
  http: "hashicorp/http",
  cloudinit: "hashicorp/cloudinit",
  kubernetes: "hashicorp/kubernetes",
  helm: "hashicorp/helm",
  vault: "hashicorp/vault",
  consul: "hashicorp/consul",
  tfe: "hashicorp/tfe",
  cloudflare: "cloudflare/cloudflare",
  datadog: "DataDog/datadog",
  github: "integrations/github",
};

/** `<provider>_<rest>` type, with at least one `_`. */
const TYPE_PATTERN = "[a-z][a-z0-9]*(?:_[a-z0-9]+)+";
/** Type inside a `resource "..."` / `data "..."` declaration. */
const DECL_RE = new RegExp(`\\b(resource|data)\\s+"(${TYPE_PATTERN})"`, "g");
/** Type as the `provider_type` segment of a `# address` header, e.g. `aws_x.name`. */
const HEADER_TYPE_RE = new RegExp(`(${TYPE_PATTERN})(?=\\.)`, "g");

/**
 * Build the registry docs URL for a resource/data-source type, or null if it
 * doesn't look like a `<provider>_<rest>` type.
 * @param {string} type
 * @param {"resource"|"data"} kind
 * @param {"opentofu"|"terraform"} registry
 */
function docUrl(type, kind, registry) {
  const underscore = type.indexOf("_");
  if (underscore < 1) return null;
  const provider = type.slice(0, underscore);
  const rest = type.slice(underscore + 1);
  const ns = PROVIDER_NAMESPACE[provider] || `hashicorp/${provider}`;
  const reg = REGISTRY[registry] || REGISTRY.opentofu;
  const category = kind === "data" ? reg.dataSources : "resources";
  return `${reg.base}/${ns}/latest/docs/${category}/${rest}`;
}

/**
 * Decide which registry to link from the plan header. OpenTofu and Terraform
 * both print `<Tool> used the selected providers ...` / `<Tool> will perform the
 * following actions:` near the top. Whichever brand name appears first wins;
 * defaults to OpenTofu.
 * @param {vscode.TextDocument} document
 * @returns {"opentofu"|"terraform"}
 */
function detectRegistry(document) {
  const limit = Math.min(document.lineCount, 60);
  for (let i = 0; i < limit; i++) {
    const text = document.lineAt(i).text;
    if (/\bOpenTofu\b/.test(text)) return "opentofu";
    if (/\bTerraform\b/.test(text)) return "terraform";
  }
  return "opentofu";
}

/**
 * @param {vscode.TextDocument} document
 * @returns {vscode.DocumentLink[]}
 */
function computeLinks(document) {
  const links = [];
  const registry = detectRegistry(document);
  const add = (line, start, len, type, kind) => {
    const url = docUrl(type, kind, registry);
    if (!url) return;
    const range = new vscode.Range(line, start, line, start + len);
    const link = new vscode.DocumentLink(range, vscode.Uri.parse(url));
    link.tooltip = `${type} — ${registry === "terraform" ? "Terraform" : "OpenTofu"} registry docs`;
    links.push(link);
  };

  for (let i = 0; i < document.lineCount; i++) {
    const text = document.lineAt(i).text;

    // `resource "TYPE" "name"` / `data "TYPE" "name"` declarations
    DECL_RE.lastIndex = 0;
    let m;
    while ((m = DECL_RE.exec(text)) !== null) {
      const typeStart = m.index + m[0].indexOf('"') + 1;
      add(i, typeStart, m[2].length, m[2], m[1] === "data" ? "data" : "resource");
    }

    // `# aws_x.name will be ...` header: link the provider_type segment
    if (HEADER_RE.test(text)) {
      const kind = /will be read\b/.test(text) ? "data" : "resource";
      HEADER_TYPE_RE.lastIndex = 0;
      let h;
      while ((h = HEADER_TYPE_RE.exec(text)) !== null) {
        add(i, h.index, h[1].length, h[1], kind);
      }
    }
  }
  return links;
}

const CLOSE_TO_OPEN = { "}": "{", "]": "[", ")": "(" };

/**
 * Compute folding ranges for a tofu/terraform plan document.
 * @param {vscode.TextDocument} document
 * @returns {vscode.FoldingRange[]}
 */
function computeRanges(document) {
  const ranges = [];
  const stacks = { "{": [], "[": [], "(": [] };
  const braceOpens = []; // [openLine, closeLine] for `{` blocks only
  const lineCount = document.lineCount;

  for (let i = 0; i < lineCount; i++) {
    const text = document.lineAt(i).text;
    let inStr = false;
    let esc = false;
    for (let k = 0; k < text.length; k++) {
      const ch = text[k];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
      } else if (ch === "#") {
        break; // comment runs to end of line
      } else if (ch === "{" || ch === "[" || ch === "(") {
        stacks[ch].push(i);
      } else if (ch === "}" || ch === "]" || ch === ")") {
        const open = CLOSE_TO_OPEN[ch];
        const stack = stacks[open];
        if (stack.length > 0) {
          const openLine = stack.pop();
          if (i > openLine) {
            ranges.push(new vscode.FoldingRange(openLine, i));
            if (open === "{") braceOpens.push([openLine, i]);
          }
        }
      }
    }
  }

  // Fold each resource under its `#` header: from the header line down to the
  // close of the nearest `{` block that opens after it.
  braceOpens.sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < lineCount; i++) {
    if (!HEADER_RE.test(document.lineAt(i).text)) continue;
    for (let b = 0; b < braceOpens.length; b++) {
      const [openLine, closeLine] = braceOpens[b];
      if (openLine > i) {
        if (closeLine > i) ranges.push(new vscode.FoldingRange(i, closeLine));
        break;
      }
    }
  }

  return ranges;
}

/** @param {vscode.ExtensionContext} context */
function activate(context) {
  context.subscriptions.push(
    vscode.languages.registerFoldingRangeProvider(
      { language: "tofu-plan" },
      { provideFoldingRanges: (document) => computeRanges(document) }
    ),
    vscode.languages.registerDocumentLinkProvider(
      { language: "tofu-plan" },
      { provideDocumentLinks: (document) => computeLinks(document) }
    )
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
