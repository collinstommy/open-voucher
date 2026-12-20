#!/usr/bin/env bun
import { resolve } from "node:path";
import { getSeedFixtures } from "../packages/backend/src/devTooling/seedFixtures";
import type { Region } from "../packages/backend/src/lib/regionalConfig";
import { drawSeedVoucher } from "./seed-voucher-image";

const BACKEND_DIR = resolve(import.meta.dir, "../packages/backend");
const CONVEX_BIN = resolve(BACKEND_DIR, "node_modules/.bin/convex");
const USAGE =
	"Usage: bun scripts/seed-dev.ts [--region ie|ni] [--chat-id id] [--reset]";

type SeedOptions = {
	region: Region;
	chatId?: string;
	reset: boolean;
};

function parseArgs(argv: readonly string[]): SeedOptions {
	let region: Region | undefined;
	let chatId: string | undefined;
	let reset = false;

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i] ?? "";
		if (arg === "--region" || arg.startsWith("--region=")) {
			const value =
				arg === "--region" ? (argv[++i] ?? "") : arg.slice("--region=".length);
			const normalized = value.trim().toLowerCase();
			if (region) throw new Error("Specify --region only once.");
			if (normalized !== "ie" && normalized !== "ni") {
				throw new Error(`Invalid region "${value}". Expected ie or ni.`);
			}
			region = normalized;
		} else if (arg === "--chat-id" || arg.startsWith("--chat-id=")) {
			const value =
				arg === "--chat-id"
					? (argv[++i] ?? "")
					: arg.slice("--chat-id=".length);
			if (!value || value.startsWith("--")) {
				throw new Error("Missing value for --chat-id.");
			}
			chatId = value;
		} else if (arg === "--reset") {
			reset = true;
		} else {
			throw new Error(`Unknown argument "${arg}". ${USAGE}`);
		}
	}

	return { region: region ?? "ie", chatId, reset };
}

function childEnv(): Record<string, string> {
	const env: Record<string, string> = {};
	for (const key of [
		"PATH",
		"HOME",
		"USER",
		"LOGNAME",
		"LANG",
		"LC_ALL",
		"TERM",
		"TMPDIR",
		"TMP",
		"TEMP",
		"XDG_CONFIG_HOME",
		"XDG_CACHE_HOME",
		"XDG_DATA_HOME",
	] as const) {
		const value = process.env[key];
		if (value !== undefined) env[key] = value;
	}
	return env;
}

function runSeedAction(
	region: Region,
	functionName: string,
	args: unknown,
): void {
	const result = Bun.spawnSync({
		cmd: [
			CONVEX_BIN,
			"run",
			"--env-file",
			`${region}.env`,
			functionName,
			JSON.stringify(args),
		],
		cwd: BACKEND_DIR,
		env: childEnv(),
		stdin: "inherit",
		stdout: "inherit",
		stderr: "inherit",
	});
	if (result.exitCode !== 0) {
		throw new Error(
			`convex run ${functionName} failed with exit code ${result.exitCode}.`,
		);
	}
}

function main(): void {
	const { region, chatId, reset } = parseArgs(process.argv.slice(2));
	const fixtures = getSeedFixtures(region);

	if (reset) {
		runSeedAction(region, "devSeedFixtures:clearSeedFixtures", {
			barcodes: fixtures.map((fixture) => fixture.barcode),
		});
	}

	for (const fixture of fixtures) {
		console.log(`Seeding ${region} fixture ${fixture.id}`);
		runSeedAction(region, "devSeedFixtures:seedDevFixture", {
			chatId,
			fixture: {
				...fixture,
				imageBase64: drawSeedVoucher(fixture).toString("base64"),
			},
		});
	}

	console.log(`Seeded ${fixtures.length} ${region} fixture(s).`);
}

try {
	main();
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(1);
}
