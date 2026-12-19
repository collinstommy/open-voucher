#!/usr/bin/env bun
// Backwards-compatible entry point: seed requires an explicit --region
// (or use bun run seed:dev:ie / seed:dev:ni). Shared with scripts/dev-tool.ts.
import { runDevToolCli } from "./dev-tool";

const code = await runDevToolCli(["seed", ...process.argv.slice(2)]);
process.exit(code);
