#!/usr/bin/env bun
// Region-explicit development and dev-deployment tooling.
// Usage: bun --no-env-file scripts/dev-tool.ts <action> --region <ie|ni|all>
import { existsSync } from "node:fs";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
	appendConvexEnvFileArg,
	buildConvexCliArgv,
	buildIsolatedConvexEnvFileContent,
	buildSanitizedChildEnv,
	parseCapturedConvexValueOutput,
	parseConvexDeploymentsCommandOutput,
} from "../packages/backend/src/devTooling/adapter";
import {
	devChildEnv,
	type PlannedCommand,
} from "../packages/backend/src/devTooling/plan";
import { parseDevToolRequest } from "../packages/backend/src/devTooling/request";
import {
	type DevToolingRuntime,
	retryCommandFor,
	runDevTooling,
} from "../packages/backend/src/devTooling/runner";
import { getSeedFixtures } from "../packages/backend/src/devTooling/seedFixtures";
import type { DevTarget } from "../packages/backend/src/devTooling/targets";
import { realTelegramRegistrationClient } from "../packages/backend/src/telegram/registration";
import { buildSeedImagesForTarget } from "./seed-voucher-image";

const REPO_ROOT = resolve(new URL("..", import.meta.url).pathname);
const BACKEND_DIR = resolve(REPO_ROOT, "packages/backend");
const CONVEX_ENTRYPOINT = resolve(
	BACKEND_DIR,
	"node_modules/convex/bin/main.js",
);

function requireNodeBinary(): string {
	const node = Bun.which("node") ?? process.env.NODE_BINARY?.trim();
	if (!node) {
		throw new Error(
			"Node.js is required to run the installed Convex CLI without Bun .env autoloading.",
		);
	}
	return node;
}

function runtimeConvexArgs(args: readonly string[]): string[] {
	const planned = buildConvexCliArgv(args);
	if (planned[0] !== "node") {
		throw new Error("Unexpected Convex CLI wrapper.");
	}
	if (!existsSync(CONVEX_ENTRYPOINT)) {
		throw new Error("Installed Convex CLI entrypoint was not found.");
	}
	return [requireNodeBinary(), CONVEX_ENTRYPOINT, ...planned.slice(2)];
}

type CapturedOutput = {
	readonly exitCode: number;
	readonly stdout: string;
	readonly stderr: string;
};

function runCaptured(
	argv: string[],
	cwd: string,
	env: Record<string, string>,
): CapturedOutput {
	const proc = Bun.spawnSync({
		cmd: argv,
		cwd,
		env,
		stdout: "pipe",
		stderr: "pipe",
	});
	return {
		exitCode: proc.exitCode,
		stdout: proc.stdout.toString(),
		stderr: proc.stderr.toString(),
	};
}

async function runInherited(
	argv: string[],
	cwd: string,
	env: Record<string, string>,
): Promise<{ exitCode: number }> {
	const proc = Bun.spawn({
		cmd: argv,
		cwd,
		env,
		stdin: "inherit",
		stdout: "inherit",
		stderr: "inherit",
	});
	const exitCode = await proc.exited;
	return { exitCode };
}

async function withIsolatedConvexEnvFile<T>(
	deploymentRef: string,
	fn: (envFilePath: string, tempDir: string) => Promise<T> | T,
): Promise<T> {
	const tempDir = await mkdtemp(join(tmpdir(), "open-voucher-convex-"));
	const envFilePath = join(tempDir, "convex.env");
	await writeFile(
		envFilePath,
		buildIsolatedConvexEnvFileContent(deploymentRef),
		{ mode: 0o600 },
	);
	try {
		return await fn(envFilePath, tempDir);
	} finally {
		await rm(tempDir, { recursive: true, force: true });
	}
}

// `convex dev --once` runs configure.ts, which writes .env.local and
// .gitignore in its cwd. Give it a disposable project root symlinked to the
// real source/dependencies so those writes never touch the shared checkout.
async function withIsolatedBackendProject<T>(
	deploymentRef: string,
	fn: (projectDir: string, envFilePath: string) => Promise<T> | T,
): Promise<T> {
	const projectDir = await mkdtemp(
		join(tmpdir(), "open-voucher-convex-project-"),
	);
	const envFilePath = join(projectDir, ".open-voucher-convex.env");
	const links: Array<{ name: string; target: string }> = [
		{ name: "package.json", target: resolve(BACKEND_DIR, "package.json") },
		{ name: "convex", target: resolve(BACKEND_DIR, "convex") },
		{ name: "src", target: resolve(BACKEND_DIR, "src") },
		{ name: "node_modules", target: resolve(BACKEND_DIR, "node_modules") },
	];
	for (const optional of ["convex.json", "tsconfig.json"]) {
		const target = resolve(BACKEND_DIR, optional);
		if (existsSync(target)) links.push({ name: optional, target });
	}
	try {
		for (const link of links) {
			await symlink(link.target, join(projectDir, link.name));
		}
		await writeFile(
			envFilePath,
			buildIsolatedConvexEnvFileContent(deploymentRef),
			{ mode: 0o600 },
		);
		return await fn(projectDir, envFilePath);
	} finally {
		await rm(projectDir, { recursive: true, force: true });
	}
}

function convexChildEnv(target: DevTarget): Record<string, string> {
	return buildSanitizedChildEnv(process.env, devChildEnv(target), "convex");
}

async function lookupRemoteEnvValue(
	target: DevTarget,
	envFilePath: string,
	name: string,
): Promise<string | null> {
	const result = runCaptured(
		appendConvexEnvFileArg(
			runtimeConvexArgs(["env", "get", name]),
			envFilePath,
		),
		BACKEND_DIR,
		convexChildEnv(target),
	);
	if (result.exitCode !== 0 || !result.stdout.trim()) {
		// Never include captured output: this path also fetches TELEGRAM_BOT_TOKEN.
		return null;
	}
	try {
		return parseCapturedConvexValueOutput(result);
	} catch {
		return null;
	}
}

function createRuntime(): DevToolingRuntime {
	const registrationClient = realTelegramRegistrationClient();
	return {
		preflight: {
			readConvexMetadata: async (target) => {
				// `convex deployments` has no --env-file flag. Run it from an empty
				// isolated cwd with a sanitized environment so it cannot read repo
				// .env/.env.local deploy keys, and parse the installed stderr format.
				const tempDir = await mkdtemp(
					join(tmpdir(), "open-voucher-convex-meta-"),
				);
				try {
					const result = runCaptured(
						runtimeConvexArgs(["deployments"]),
						tempDir,
						convexChildEnv(target),
					);
					if (result.exitCode !== 0) {
						throw new Error(
							`Convex preflight metadata failed for ${target.region} dev (exit ${result.exitCode}).`,
						);
					}
					return parseConvexDeploymentsCommandOutput(result);
				} finally {
					await rm(tempDir, { recursive: true, force: true });
				}
			},
			readDeploymentEnvironment: async (target) =>
				withIsolatedConvexEnvFile(target.deploymentRef, async (envFilePath) => {
					const [environment, region] = await Promise.all([
						lookupRemoteEnvValue(target, envFilePath, "ENVIRONMENT"),
						lookupRemoteEnvValue(target, envFilePath, "REGION"),
					]);
					// Legacy IE deployments predate REGION. Distinguish an absent
					// variable from a failed read before applying the IE default.
					if (target.region === "ie" && region === null) {
						const names = runCaptured(
							appendConvexEnvFileArg(
								runtimeConvexArgs(["env", "list", "--names-only"]),
								envFilePath,
							),
							BACKEND_DIR,
							convexChildEnv(target),
						);
						const keys = names.stdout.trim().split(/\s+/);
						if (names.exitCode === 0 && keys.includes("ENVIRONMENT") && !keys.includes("REGION")) {
							return { environment, region: "ie" };
						}
					}
					return { environment, region };
				}),
			readDeploymentBotToken: async (target) =>
				withIsolatedConvexEnvFile(target.deploymentRef, async (envFilePath) =>
					lookupRemoteEnvValue(target, envFilePath, "TELEGRAM_BOT_TOKEN"),
				),
			getBotIdentity: async (token) => registrationClient.getMe(token),
		},
		executor: {
			execute: async (command: PlannedCommand) => {
				const cwd = resolve(REPO_ROOT, command.cwd);
				if (command.childKind === "convex") {
					if (!command.isolatedEnvFile) {
						throw new Error(
							`Refusing Convex child ${command.id} without isolated env file.`,
						);
					}
					const deploymentRef = command.env.CONVEX_DEPLOYMENT;
					if (!deploymentRef) {
						throw new Error(
							`Convex child ${command.id} is missing CONVEX_DEPLOYMENT.`,
						);
					}
					const env = buildSanitizedChildEnv(
						process.env,
						command.env,
						"convex",
					);
					const args = runtimeConvexArgs(command.argv.slice(2));
					if (command.isolatedProjectRoot) {
						return await withIsolatedBackendProject(
							deploymentRef,
							async (projectDir, envFilePath) =>
								runInherited(
									appendConvexEnvFileArg(args, envFilePath),
									projectDir,
									env,
								),
						);
					}
					return await withIsolatedConvexEnvFile(
						deploymentRef,
						async (envFilePath) =>
							runInherited(appendConvexEnvFileArg(args, envFilePath), cwd, env),
					);
				}

				const env = buildSanitizedChildEnv(
					process.env,
					command.env,
					"frontend",
				);
				const [bin, ...rest] = command.argv;
				if (!bin) throw new Error("Empty child command.");
				const executable = bin === "bun" ? process.execPath : bin;
				return await runInherited([executable, ...rest], cwd, env);
			},
		},
		buildSeedImages: async (target) =>
			buildSeedImagesForTarget(getSeedFixtures(target.region)),
		log: (message) => console.log(message),
	};
}

export async function runDevToolCli(
	argv: readonly string[] = process.argv.slice(2),
): Promise<number> {
	let request: ReturnType<typeof parseDevToolRequest>;
	try {
		// Parse first so missing/ambiguous/production targets fail before any
		// preflight command or side effect.
		request = parseDevToolRequest(argv, process.env);
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		return 1;
	}

	try {
		const outcome = await runDevTooling(argv, process.env, createRuntime());
		const { execution } = outcome;
		if (execution.ok) {
			const targets = execution.succeededTargets.join(", ") || "shared";
			console.log(`Completed ${request.action} for ${targets}.`);
			return 0;
		}
		for (const failure of execution.failures) {
			console.error(
				`Failed ${failure.commandId} (${failure.target}): ${failure.message}`,
			);
		}
		console.error(
			`Partial failure for ${request.action}. Completed targets: ${
				execution.succeededTargets.join(", ") || "none"
			}. Failed targets: ${execution.failedTargets.join(", ") || "shared"}.`,
		);
		for (const region of execution.failedTargets) {
			console.error(
				`Retry ${region.toUpperCase()} only: ${retryCommandFor(request.action, region)}`,
			);
		}
		return 1;
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		return 1;
	}
}

if (import.meta.main) {
	const code = await runDevToolCli();
	process.exit(code);
}
