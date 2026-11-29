import { execSync } from "node:child_process";

/** Every visual run starts from the same deterministic demo data. */
export default function globalSetup() {
  execSync("pnpm db:seed", { stdio: "inherit" });
}
