import {
	assertSafeAmbientSelection,
	type DevTarget,
	resolveDevTargets,
} from "./targets";

export const DEV_ACTIONS = [
	"dev",
	"backend",
	"push",
	"register-commands",
	"webhooks",
	"seed",
	"deploy-dev",
] as const;

export type DevAction = (typeof DEV_ACTIONS)[number];

export type DevSeedOptions = {
	readonly chatId?: string;
	readonly reset: boolean;
};

export type DevToolRequest = {
	readonly action: DevAction;
	readonly selection: "ie" | "ni" | "all";
	readonly targets: readonly DevTarget[];
	readonly seed: DevSeedOptions;
};

const PRODUCTION_OR_AMBIGUOUS_FLAGS = new Set([
	"--deployment",
	"--deployment-name",
	"--prod",
	"--production",
	"--preview-name",
	"--env-file",
	"--team",
	"--project",
	"--environment",
	"--target",
	"--config",
]);

function requireValue(
	argv: readonly string[],
	index: number,
	flag: string,
): string {
	const value = argv[index + 1];
	if (value === undefined || value.startsWith("--")) {
		throw new Error(`Missing value for ${flag}.`);
	}
	return value;
}

export function parseDevToolRequest(
	argv: readonly string[],
	env: Readonly<Record<string, string | undefined>> = process.env,
): DevToolRequest {
	const args = [...argv];
	const actionRaw = args.shift();
	if (!actionRaw) {
		throw new Error(
			`Missing dev command. Expected one of: ${DEV_ACTIONS.join(", ")}.`,
		);
	}
	if (actionRaw === "setup" || actionRaw === "dev-setup") {
		throw new Error(
			"dev:setup is disabled. Region commands pass explicit CONVEX_DEPLOYMENT=dev:<name> and never write shared .env files.",
		);
	}
	if (!(DEV_ACTIONS as readonly string[]).includes(actionRaw)) {
		throw new Error(
			`Unknown dev command "${actionRaw}". Expected one of: ${DEV_ACTIONS.join(", ")}.`,
		);
	}
	const action = actionRaw as DevAction;

	let region: string | undefined;
	let chatId: string | undefined;
	let reset = false;

	for (let i = 0; i < args.length; i++) {
		const arg = args[i] as string;
		if (arg === "--region") {
			if (region !== undefined) {
				throw new Error("--region may only be specified once.");
			}
			region = requireValue(args, i, arg);
			i++;
			continue;
		}
		if (arg.startsWith("--region=")) {
			if (region !== undefined) {
				throw new Error("--region may only be specified once.");
			}
			region = arg.slice("--region=".length);
			continue;
		}
		if (PRODUCTION_OR_AMBIGUOUS_FLAGS.has(arg)) {
			throw new Error(
				`Refusing argument ${arg}: development tooling only accepts --region ie|ni|all and sets CONVEX_DEPLOYMENT per child. Production aliases, deployment overrides and shared env files are not allowed.`,
			);
		}
		if (arg.startsWith("--deployment=") || arg.startsWith("--env-file=")) {
			throw new Error(
				`Refusing argument ${arg.split("=")[0]}: development tooling only accepts --region ie|ni|all and sets CONVEX_DEPLOYMENT per child.`,
			);
		}
		if (arg === "--chat-id") {
			if (action !== "seed") {
				throw new Error("--chat-id is only valid with seed.");
			}
			if (chatId !== undefined) {
				throw new Error("--chat-id may only be specified once.");
			}
			chatId = requireValue(args, i, arg);
			i++;
			continue;
		}
		if (arg.startsWith("--chat-id=")) {
			if (action !== "seed") {
				throw new Error("--chat-id is only valid with seed.");
			}
			if (chatId !== undefined) {
				throw new Error("--chat-id may only be specified once.");
			}
			chatId = arg.slice("--chat-id=".length);
			continue;
		}
		if (arg === "--reset") {
			if (action !== "seed") {
				throw new Error("--reset is only valid with seed.");
			}
			reset = true;
			continue;
		}
		throw new Error(`Unknown argument "${arg}".`);
	}

	const targets = resolveDevTargets(region);
	assertSafeAmbientSelection(targets, env);

	const selection = (region as string).trim().toLowerCase() as
		| "ie"
		| "ni"
		| "all";
	return {
		action,
		selection,
		targets,
		seed: { chatId, reset },
	};
}
