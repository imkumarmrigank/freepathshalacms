import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Which build the running server is. Next writes a new one on every build, so a
 * page that remembers the one it came from can tell when it has been replaced.
 */
let id: string | null = null;

export function buildId() {
  if (id === null) {
    try {
      id = readFileSync(path.join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim();
    } catch {
      id = "";                       // a development server has none
    }
  }
  return id;
}
