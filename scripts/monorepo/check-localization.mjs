import { readFileSync, readdirSync } from "node:fs";
import { resolve, relative } from "node:path";
import { pathToFileURL } from "node:url";

const sourceRoots = [
  "apps/finance/src",
  "apps/clipper/apps",
  "packages/local-first/src",
];
const catalog =
  /(?:paraglide.*\/messages|\/localization(?:\/|$)|workspace\/sharing\/messages)/;

/** Check the rendering boundary, not machine ownership: fixed copy may use ordinary host/view composition. */
export function renderingTranslationImports(source) {
  const imports = source.matchAll(
    /\bimport\s+((?:(?!\bimport\b|;|<\/script>)[\s\S])+?)\s+from\s+['"]([^'"]+)['"]/g,
  );
  return [...imports]
    .filter(
      (match) =>
        !match[1].trimStart().startsWith("type ") && catalog.test(match[2]),
    )
    .map((match) => match[2]);
}

export function checkRenderingLocalization(root) {
  const failures = [];
  function inspect(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const file = resolve(directory, entry.name);
      if (entry.isDirectory()) inspect(file);
      else if (file.endsWith(".svelte")) {
        for (const imported of renderingTranslationImports(
          readFileSync(file, "utf8"),
        ))
          failures.push(`${relative(root, file)} imports ${imported}`);
      }
    }
  }
  for (const directory of sourceRoots) inspect(resolve(root, directory));
  return failures;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const failures = checkRenderingLocalization(process.cwd());
  if (failures.length) {
    process.stderr.write(
      `Prepare localized text before Svelte rendering:\n${failures.join("\n")}\n`,
    );
    process.exitCode = 1;
  } else
    process.stdout.write(
      "Finance, Clipper and Local First rendering receive prepared text.\n",
    );
}
