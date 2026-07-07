# Changelog

## 0.1.0

Initial release.

- Syntax highlighting for the text output of `tofu plan` / `terraform plan`
  (the `-no-color` variety), via the `source.tofu-plan` TextMate grammar.
- Bracket-matched folding, including folding each resource under its
  `# ... will be ...` header line.
- ⌘-click doc links from a resource/data type to its OpenTofu or Terraform
  provider registry docs (registry chosen from the plan header).
- File association for `*.tfplan.txt`, `tfplan*.txt`, and `tofu-plan*.txt`.
