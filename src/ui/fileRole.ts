import type { DiffFile } from "../core/types.ts";

export const fileRoles = {
  implementation: "Implementation",
  tests: "Tests",
  fixtures: "Fixtures",
  docs: "Documentation",
  config: "Configuration",
  generated: "Generated",
};

export type FileRole = keyof typeof fileRoles;

/**
 * Guesses the file's role from common path conventions. Fixtures take
 * precedence over test directories, which often contain them.
 */
export function fileRole(file: DiffFile): FileRole {
  const path = file.path.toLowerCase();
  const name = path.split("/").at(-1)!;
  if (/(^|\/)(fixtures?|__fixtures__|testdata|golden)(\/|$)/.test(path) || /\.fixtures?\./.test(name)) {
    return "fixtures";
  }
  if (file.noise || /(^|\/)(generated|__generated__|vendor|dist)\//.test(path) || /\.generated\./.test(name)) {
    return "generated";
  }
  if (/(^|\/)(tests?|__tests__|specs?|e2e|androidtest)\//.test(path) ||
      /[._-](test|spec)s?\./.test(name) || /^(test_|conftest\.py)|tests?\.swift$/.test(name)) {
    return "tests";
  }
  if (/(^|\/)docs?\//.test(path) || /\.(md|mdx|rst|adoc)$/.test(name)) {
    return "docs";
  }
  if (/(^|\/)(config|\.github|\.circleci)\//.test(path) ||
      /(^|[.-])config([.-]|$)|^\..*rc(\.|$)|^(package\.json|tsconfig.*\.json|pyproject\.toml|cargo\.toml|dockerfile|makefile)$/.test(name)) {
    return "config";
  }
  return "implementation";
}
