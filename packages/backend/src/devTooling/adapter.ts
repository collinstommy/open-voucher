import {
	type ConvexDeploymentMetadata,
	parseConvexDeploymentsOutput,
	parseEnvironmentValue,
} from "./preflight";

// Linux MAX_ARG_STRLEN is 128 KiB including the terminating NUL. Keep a
// conservative margin and never place more than one fixture image in one argv
// entry.
export const MAX_CONVEX_ARG_BYTES = 120 * 1024;

export const CONVEX_CLI_ENTRYPOINT = "node_modules/convex/bin/main.js";

export function buildConvexCliArgv(args: readonly string[]): string[] {
	return ["node", CONVEX_CLI_ENTRYPOINT, ...args];
}

export function appendConvexEnvFileArg(
	argv: readonly string[],
	envFilePath: string,
): string[] {
	if (argv[2] === "env") {
		// The env option lives on the parent command; place it before the
		// subcommand so Commander routes it through optsWithGlobals().
		return [...argv.slice(0, 3), "--env-file", envFilePath, ...argv.slice(3)];
	}
	return [...argv, "--env-file", envFilePath];
}

export function buildIsolatedConvexEnvFileContent(
	deploymentRef: string,
): string {
	if (!/^dev:[a-z0-9-]+$/.test(deploymentRef)) {
		throw new Error(
			`Refusing to write isolated Convex env file for non-dev deployment "${deploymentRef}".`,
		);
	}
	return `CONVEX_DEPLOYMENT=${deploymentRef}\n`;
}

const SAFE_CHILD_ENV_KEYS = [
	"PATH",
	"HOME",
	"USER",
	"LOGNAME",
	"SHELL",
	"LANG",
	"LC_ALL",
	"LC_CTYPE",
	"LC_MESSAGES",
	"TERM",
	"COLORTERM",
	"TMPDIR",
	"TMP",
	"TEMP",
	"NO_COLOR",
	"FORCE_COLOR",
	"CI",
	"XDG_CONFIG_HOME",
	"XDG_CACHE_HOME",
	"XDG_DATA_HOME",
	"APPDATA",
	"LOCALAPPDATA",
] as const;

const ALLOWED_PLAN_ENV_KEYS = new Set([
	"CONVEX_DEPLOYMENT",
	"REGION",
	"ENVIRONMENT",
	"VITE_DEPLOYMENT",
]);

export type ChildKind = "convex" | "frontend";

export function buildSanitizedChildEnv(
	source: Readonly<Record<string, string | undefined>>,
	planEnv: Readonly<Record<string, string>>,
	kind: ChildKind,
): Record<string, string> {
	const env: Record<string, string> = {};
	for (const key of SAFE_CHILD_ENV_KEYS) {
		const value = source[key];
		if (value !== undefined) env[key] = value;
	}
	for (const [key, value] of Object.entries(planEnv)) {
		if (!ALLOWED_PLAN_ENV_KEYS.has(key)) {
			throw new Error(
				`Refusing to pass unexpected child environment variable ${key}.`,
			);
		}
		if (kind === "frontend" && key !== "VITE_DEPLOYMENT") {
			throw new Error(`Refusing to pass ${key} to a frontend child process.`);
		}
		if (key === "CONVEX_DEPLOYMENT" && !/^dev:[a-z0-9-]+$/.test(value)) {
			throw new Error("Refusing non-dev CONVEX_DEPLOYMENT for child process.");
		}
		if (key === "REGION" && value !== "ie" && value !== "ni") {
			throw new Error(`Refusing unexpected child REGION "${value}".`);
		}
		if (key === "ENVIRONMENT" && value !== "development") {
			throw new Error(`Refusing non-development child ENVIRONMENT "${value}".`);
		}
		env[key] = value;
	}
	return env;
}

export function parseConvexDeploymentsCommandOutput(output: {
	readonly stdout: string;
	readonly stderr: string;
}): ConvexDeploymentMetadata {
	// Installed Convex emits deployment metadata on stderr; tolerate stdout too.
	const combined = [output.stderr, output.stdout]
		.filter((part) => part.trim().length > 0)
		.join("\n");
	return parseConvexDeploymentsOutput(combined);
}

export function parseCapturedConvexValueOutput(output: {
	readonly stdout: string;
	readonly stderr: string;
}): string {
	// Values are normally printed on stdout. Only fall back to stderr when
	// stdout is empty, so stderr log lines cannot displace a real value.
	const source = output.stdout.trim() || output.stderr;
	return parseEnvironmentValue(source);
}

export function assertArgvWithinLinuxLimit(argv: readonly string[]): void {
	for (const arg of argv) {
		const bytes = new TextEncoder().encode(arg).byteLength;
		if (bytes > MAX_CONVEX_ARG_BYTES) {
			throw new Error(
				`Child command argument is ${bytes} bytes, above the safe ${MAX_CONVEX_ARG_BYTES}-byte Linux argv limit. Split the payload.`,
			);
		}
	}
}
