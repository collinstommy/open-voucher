import {
	buildDevCommandPlan,
	type PlannedCommand,
	type PlannedCommandTarget,
	type SeedImageMap,
} from "./plan";
import {
	assertPreflightMatchesTarget,
	type ConvexDeploymentMetadata,
	secureTokensEqual,
} from "./preflight";
import { type DevToolRequest, parseDevToolRequest } from "./request";
import {
	type DevRegion,
	type DevTarget,
	type ResolvedDevBotConfig,
	resolveDevBotConfig,
} from "./targets";

export type BotIdentity = {
	readonly username?: string | null;
};

export type RemoteDeploymentEnvironment = {
	readonly environment: string | null;
	readonly region: string | null;
};

export interface PreflightReader {
	readConvexMetadata(target: DevTarget): Promise<ConvexDeploymentMetadata>;
	readDeploymentEnvironment(
		target: DevTarget,
	): Promise<RemoteDeploymentEnvironment>;
	readDeploymentBotToken(target: DevTarget): Promise<string | null>;
	getBotIdentity(token: string): Promise<BotIdentity>;
}

export type CommandExecutionResult = {
	readonly exitCode: number;
};

export interface PlannedCommandExecutor {
	execute(command: PlannedCommand): Promise<CommandExecutionResult>;
}

export type DevToolingRuntime = {
	readonly preflight: PreflightReader;
	readonly executor: PlannedCommandExecutor;
	readonly log?: (message: string) => void;
	readonly buildSeedImages?: (
		target: DevTarget,
	) => Promise<Readonly<Record<string, string>>>;
};

export type PlanFailure = {
	readonly commandId: string;
	readonly target: PlannedCommandTarget;
	readonly message: string;
};

export type PlanExecutionResult = {
	readonly ok: boolean;
	readonly completed: string[];
	readonly skipped: string[];
	readonly failures: PlanFailure[];
	readonly succeededTargets: DevRegion[];
	readonly failedTargets: DevRegion[];
};

export type PreparedDevPlan = {
	readonly botConfigs: ResolvedDevBotConfig[];
	readonly plan: PlannedCommand[];
};

export type DevToolingOutcome = {
	readonly request: DevToolRequest;
	readonly plan: PlannedCommand[];
	readonly execution: PlanExecutionResult;
};

export async function prepareDevPlan(
	request: DevToolRequest,
	env: Readonly<Record<string, string | undefined>>,
	preflight: PreflightReader,
	buildSeedImages?: DevToolingRuntime["buildSeedImages"],
): Promise<PreparedDevPlan> {
	// Resolve every target's independent bot configuration before making any
	// preflight request, then validate every target before any side effect.
	const botConfigs = request.targets.map((target) =>
		resolveDevBotConfig(target, env),
	);

	for (const config of botConfigs) {
		const { target } = config;
		const metadata = await preflight.readConvexMetadata(target);
		const remoteEnvironment = await preflight.readDeploymentEnvironment(target);
		const remoteBotToken = await preflight.readDeploymentBotToken(target);
		if (!remoteBotToken) {
			throw new Error(
				`Preflight remote TELEGRAM_BOT_TOKEN is missing for ${target.region}.`,
			);
		}
		if (!(await secureTokensEqual(remoteBotToken, config.token))) {
			throw new Error(
				`Preflight remote TELEGRAM_BOT_TOKEN mismatch for ${target.region}; aborting before side effects.`,
			);
		}
		// Verify the identity of the token actually stored on the remote dev
		// deployment, not just the locally configured token.
		const identity = await preflight.getBotIdentity(remoteBotToken);
		assertPreflightMatchesTarget(target, config.expectedUsername, {
			metadata,
			environment: remoteEnvironment.environment,
			region: remoteEnvironment.region,
			botUsername: identity.username,
		});
	}

	let seedImages: SeedImageMap | undefined;
	if (request.action === "seed") {
		if (!buildSeedImages) {
			throw new Error(
				"Seed planning requires a local seed image builder; no external calls were made.",
			);
		}
		seedImages = {};
		for (const target of request.targets) {
			seedImages[target.region] = await buildSeedImages(target);
		}
	}

	const plan = buildDevCommandPlan(request, { seedImages });
	return { botConfigs, plan };
}

export async function executeDevPlan(
	plan: readonly PlannedCommand[],
	executor: PlannedCommandExecutor,
	log?: (message: string) => void,
): Promise<PlanExecutionResult> {
	const selectedRegions = new Set<DevRegion>();
	for (const command of plan) {
		if (command.target !== "shared") selectedRegions.add(command.target);
	}
	const completed: string[] = [];
	const skipped: string[] = [];
	const failures: PlanFailure[] = [];
	const failedCommandIds = new Set<string>();
	const skippedCommandIds = new Set<string>();

	const runCommand = async (command: PlannedCommand) => {
		log?.(`Running ${command.id}: ${command.display}`);
		let result: CommandExecutionResult;
		try {
			result = await executor.execute(command);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			failures.push({ commandId: command.id, target: command.target, message });
			failedCommandIds.add(command.id);
			log?.(`Failed ${command.id} (${command.target}): ${message}`);
			return;
		}
		if (result.exitCode !== 0) {
			const message = `exited with code ${result.exitCode}`;
			failures.push({ commandId: command.id, target: command.target, message });
			failedCommandIds.add(command.id);
			log?.(`Failed ${command.id} (${command.target}): ${message}`);
			return;
		}
		completed.push(command.id);
	};

	for (const command of plan) {
		const blocked = command.dependsOn.some(
			(id) => failedCommandIds.has(id) || skippedCommandIds.has(id),
		);
		if (blocked) {
			skipped.push(command.id);
			skippedCommandIds.add(command.id);
			log?.(`Skipped ${command.id}: dependency failed`);
			continue;
		}
		await runCommand(command);
	}

	const failedTargets = new Set<DevRegion>();
	const succeededTargets = new Set<DevRegion>();
	for (const region of selectedRegions) {
		const regionCommands = plan.filter((command) => command.target === region);
		const failed = regionCommands.some(
			(command) =>
				failedCommandIds.has(command.id) || skippedCommandIds.has(command.id),
		);
		if (failed) failedTargets.add(region);
		else if (
			regionCommands.length > 0 &&
			regionCommands.every((command) => completed.includes(command.id))
		) {
			succeededTargets.add(region);
		}
	}

	return {
		ok: failures.length === 0 && skipped.length === 0,
		completed,
		skipped,
		failures,
		succeededTargets: [...succeededTargets],
		failedTargets: [...failedTargets],
	};
}

export async function runDevTooling(
	argv: readonly string[],
	env: Readonly<Record<string, string | undefined>>,
	runtime: DevToolingRuntime,
): Promise<DevToolingOutcome> {
	const request = parseDevToolRequest(argv, env);
	const prepared = await prepareDevPlan(
		request,
		env,
		runtime.preflight,
		runtime.buildSeedImages,
	);
	const execution = await executeDevPlan(
		prepared.plan,
		runtime.executor,
		runtime.log,
	);
	return { request, plan: prepared.plan, execution };
}

export function retryCommandFor(
	action: DevToolRequest["action"],
	region: DevRegion,
): string {
	switch (action) {
		case "dev":
			return `bun run dev:${region}`;
		case "backend":
			return `bun run dev:server:${region}`;
		case "push":
			return `bun run push:dev:${region}`;
		case "register-commands":
			return `bun run register-commands:dev:${region}`;
		case "webhooks":
			return `bun run webhooks:dev:${region}`;
		case "seed":
			return `bun run seed:dev:${region}`;
		case "deploy-dev":
			return `bun run deploy:dev:${region}`;
	}
}
