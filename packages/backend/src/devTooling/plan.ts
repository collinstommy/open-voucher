import { assertArgvWithinLinuxLimit, buildConvexCliArgv } from "./adapter";
import type { DevToolRequest } from "./request";
import { getSeedFixtures } from "./seedFixtures";
import type { DevRegion, DevTarget } from "./targets";

export type PlannedCommandTarget = DevRegion | "shared";

export type PlannedCommand = {
	readonly id: string;
	readonly target: PlannedCommandTarget;
	readonly description: string;
	readonly cwd: "." | "apps/web" | "packages/backend";
	readonly argv: readonly string[];
	readonly env: Readonly<Record<string, string>>;
	readonly mode: "sequential" | "parallel";
	readonly persistent: boolean;
	readonly dependsOn: readonly string[];
	readonly childKind: "convex" | "frontend";
	readonly isolatedEnvFile: boolean;
	readonly isolatedProjectRoot: boolean;
	// Safe for logs: no credentials, environment values or image payloads.
	readonly display: string;
};

export type SeedImageMap = Partial<
	Record<DevRegion, Readonly<Record<string, string>>>
>;

export type BuildDevPlanOptions = {
	readonly seedImages?: SeedImageMap;
};

export function devChildEnv(
	target: DevTarget,
): Readonly<Record<string, string>> {
	return {
		CONVEX_DEPLOYMENT: target.deploymentRef,
		REGION: target.region,
		ENVIRONMENT: target.environment,
	};
}

function convexCommand(options: {
	id: string;
	target: DevRegion;
	description: string;
	args: readonly string[];
	env: Readonly<Record<string, string>>;
	display: string;
	dependsOn?: readonly string[];
	mode?: "sequential" | "parallel";
	persistent?: boolean;
}): PlannedCommand {
	const argv = buildConvexCliArgv(options.args);
	assertArgvWithinLinuxLimit(argv);
	return {
		id: options.id,
		target: options.target,
		description: options.description,
		cwd: "packages/backend",
		argv,
		env: options.env,
		mode: options.mode ?? "sequential",
		persistent: options.persistent ?? false,
		dependsOn: options.dependsOn ?? [],
		childKind: "convex",
		isolatedEnvFile: true,
		isolatedProjectRoot: false,
		display: options.display,
	};
}

function oneShotDevPushCommand(
	target: DevTarget,
	id: string,
	dependsOn: readonly string[] = [],
): PlannedCommand {
	// Installed `convex dev` always calls configure.ts, which writes .env.local
	// and can fall back to a personal dev deployment. Run `convex dev --once`
	// with an isolated --env-file (explicit dev:<deployment>) from an isolated
	// temporary project root with symlinked convex/ source; its .env.local and
	// .gitignore writes stay in the temp dir and are removed. Codegen,
	// typecheck and log tailing are disabled; `convex deploy` is deliberately
	// not used because its implicitProd selection can target production.
	return {
		...convexCommand({
			id,
			target: target.region,
			description: `${target.region.toUpperCase()} dev one-shot backend push`,
			args: [
				"dev",
				"--once",
				"--codegen",
				"disable",
				"--typecheck",
				"disable",
				"--tail-logs",
				"disable",
			],
			env: devChildEnv(target),
			dependsOn,
			display: `CONVEX_DEPLOYMENT=${target.deploymentRef} REGION=${target.region} node convex dev --once --codegen disable --typecheck disable --env-file <isolated-project> (${target.deploymentName})`,
		}),
		isolatedProjectRoot: true,
	};
}

function sharedFrontendCommand(options: {
	id: string;
	description: string;
	args: readonly string[];
	persistent: boolean;
	dependsOn?: readonly string[];
}): PlannedCommand {
	const argv = ["bun", "--no-env-file", "run", "-F", "web", ...options.args];
	assertArgvWithinLinuxLimit(argv);
	return {
		id: options.id,
		target: "shared",
		description: options.description,
		cwd: ".",
		argv,
		env: { VITE_DEPLOYMENT: "dev" },
		mode: options.persistent ? "parallel" : "sequential",
		persistent: options.persistent,
		dependsOn: options.dependsOn ?? [],
		childKind: "frontend",
		isolatedEnvFile: false,
		isolatedProjectRoot: false,
		display: `bun --no-env-file run -F web ${options.args.join(" ")} (${options.description.toLowerCase()})`,
	};
}

export function buildDevCommandPlan(
	request: DevToolRequest,
	options: BuildDevPlanOptions = {},
): PlannedCommand[] {
	const commands: PlannedCommand[] = [];

	if (request.action === "dev") {
		const pushIds: string[] = [];
		for (const target of request.targets) {
			const id = `dev:push:${target.region}`;
			pushIds.push(id);
			commands.push(oneShotDevPushCommand(target, id));
		}
		commands.push(
			sharedFrontendCommand({
				id: "web:dev",
				description: "shared dev website",
				args: ["dev"],
				persistent: true,
				dependsOn: pushIds,
			}),
		);
		return commands;
	}

	if (request.action === "backend" || request.action === "push") {
		for (const target of request.targets) {
			commands.push(
				oneShotDevPushCommand(target, `${request.action}:${target.region}`),
			);
		}
		return commands;
	}

	if (request.action === "register-commands" || request.action === "webhooks") {
		const actionSlug =
			request.action === "register-commands" ? "register-commands" : "webhooks";
		const functionName =
			request.action === "register-commands"
				? "telegram:registerBotCommands"
				: "telegram:registerWebhook";
		for (const target of request.targets) {
			commands.push(
				convexCommand({
					id: `${actionSlug}:${target.region}`,
					target: target.region,
					description:
						request.action === "register-commands"
							? `${target.region.toUpperCase()} dev bot commands`
							: `${target.region.toUpperCase()} dev webhook`,
					args: ["run", functionName],
					env: devChildEnv(target),
					display: `CONVEX_DEPLOYMENT=${target.deploymentRef} REGION=${target.region} node convex run ${functionName} --env-file <isolated>`,
				}),
			);
		}
		return commands;
	}

	if (request.action === "seed") {
		for (const target of request.targets) {
			const images = options.seedImages?.[target.region];
			if (!images) {
				throw new Error(
					`Missing seed images for ${target.region}; cannot build seed plan.`,
				);
			}
			const fixtures = getSeedFixtures(target.region);
			let resetId: string | undefined;
			if (request.seed.reset) {
				resetId = `seed:${target.region}:clear`;
				const clearPayload = JSON.stringify({
					barcodes: fixtures.map((fixture) => fixture.barcode),
				});
				commands.push(
					convexCommand({
						id: resetId,
						target: target.region,
						description: `${target.region.toUpperCase()} dev seed clear`,
						args: ["run", "devSeedFixtures:clearSeedFixtures", clearPayload],
						env: devChildEnv(target),
						display: `CONVEX_DEPLOYMENT=${target.deploymentRef} REGION=${target.region} node convex run devSeedFixtures:clearSeedFixtures --env-file <isolated>`,
					}),
				);
			}

			for (const fixture of fixtures) {
				const imageBase64 = images[fixture.barcode];
				if (!imageBase64) {
					throw new Error(
						`Missing seed image for ${target.region} fixture ${fixture.barcode}.`,
					);
				}
				const payload = JSON.stringify({
					chatId: request.seed.chatId,
					fixture: { ...fixture, imageBase64 },
				});
				commands.push(
					convexCommand({
						id: `seed:${target.region}:${fixture.id}`,
						target: target.region,
						description: `${target.region.toUpperCase()} seed fixture ${fixture.id}`,
						args: ["run", "devSeedFixtures:seedDevFixture", payload],
						env: devChildEnv(target),
						dependsOn: resetId ? [resetId] : [],
						display: `CONVEX_DEPLOYMENT=${target.deploymentRef} REGION=${target.region} node convex run devSeedFixtures:seedDevFixture (${fixture.id}) --env-file <isolated>`,
					}),
				);
			}
		}
		return commands;
	}

	// deploy-dev: build the shared dev website once, deploy it once, push each
	// selected dev backend one-shot, then register its bot commands.
	const buildId = "web:build:dev";
	const deployId = "web:deploy:dev";
	commands.push(
		sharedFrontendCommand({
			id: buildId,
			description: "shared dev website build",
			args: ["build:dev"],
			persistent: false,
		}),
	);
	commands.push(
		sharedFrontendCommand({
			id: deployId,
			description: "shared dev website deploy",
			args: ["deploy:dev:assets"],
			persistent: false,
			dependsOn: [buildId],
		}),
	);
	for (const target of request.targets) {
		commands.push(
			oneShotDevPushCommand(target, `push:${target.region}`, [deployId]),
		);
	}
	for (const target of request.targets) {
		commands.push(
			convexCommand({
				id: `register-commands:${target.region}`,
				target: target.region,
				description: `${target.region.toUpperCase()} dev bot commands`,
				args: ["run", "telegram:registerBotCommands"],
				env: devChildEnv(target),
				display: `CONVEX_DEPLOYMENT=${target.deploymentRef} REGION=${target.region} node convex run telegram:registerBotCommands --env-file <isolated>`,
				dependsOn: [deployId, `push:${target.region}`],
			}),
		);
	}
	return commands;
}
