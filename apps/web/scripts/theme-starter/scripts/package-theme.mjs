import { execFileSync } from "node:child_process"
import { readdirSync } from "node:fs"
import { join, resolve } from "node:path"

const source = resolve("src/themes/ink")
const output = resolve("dist/react-theme-source.tar.gz")
const files = []
function collect(dir) {
  for (const entry of readdirSync(join(source, dir), { withFileTypes: true })) {
    const file = join(dir, entry.name)
    if (entry.isSymbolicLink() || !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(entry.name)) {
      throw new Error("Unsupported source path: " + file)
    }
    if (entry.isDirectory()) collect(file)
    else if (entry.isFile() && /\.(tsx?|css)$/.test(file)) files.push(file)
    else throw new Error("Only .ts, .tsx and .css source files belong in the theme: " + file)
  }
}
collect("")
if (!files.includes("index.tsx")) throw new Error("Missing index.tsx")
execFileSync("tar", ["-czf", output, ...files.sort()], { cwd: source })
console.log("Source for code review only: " + output)
