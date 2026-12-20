import {
	resolveDeploymentEndpoints,
	resolveRuntimeDeployment,
	type RuntimeDeploymentEnv,
} from "../lib/deploymentConfig";
import {
	REGIONAL_PROFILES,
	type ResolvedDeployment,
} from "../lib/regionalConfig";
import { telegramApiUrl } from "./botAdapter";
import { getMiniAppUrl } from "./regional";

export type TelegramBotCommand = {
	readonly command: string;
	readonly description: string;
};

export const TELEGRAM_BOT_COMMANDS: readonly TelegramBotCommand[] = [
	{ command: "help", description: "Show help menu" },
	{ command: "balance", description: "Check your coin balance" },
	{ command: "share", description: "Share the bot with friends" },
	{ command: "account", description: "Open My Account" },
	{ command: "donate", description: "Donate to the project" },
];

export type TelegramMenuButton = {
	readonly type: "web_app";
	readonly text: string;
	readonly web_app: { readonly url: string };
};

export type TelegramGetMeResult = {
	readonly id?: number;
	readonly username?: string;
};

export type TelegramWebhookRegistration = {
	readonly url: string;
	readonly secretToken: string;
};

export interface TelegramRegistrationClient {
	getMe(token: string): Promise<TelegramGetMeResult>;
	setMyCommands(
		token: string,
		commands: readonly TelegramBotCommand[],
	): Promise<void>;
	setChatMenuButton(
		token: string,
		menuButton: TelegramMenuButton,
	): Promise<void>;
	setWebhook(
		token: string,
		webhook: TelegramWebhookRegistration,
	): Promise<void>;
}

type TelegramApiResponse = {
	readonly ok?: boolean;
	readonly description?: string;
	readonly result?: unknown;
};

async function callTelegramApi(
	token: string,
	method: string,
	body?: Record<string, unknown>,
): Promise<TelegramApiResponse> {
	let response: Response;
	try {
		response = await fetch(telegramApiUrl(token, method), {
			method: body ? "POST" : "GET",
			headers: body ? { "Content-Type": "application/json" } : undefined,
			body: body ? JSON.stringify(body) : undefined,
		});
	} catch {
		// Never include the request URL: it contains the bot token.
		throw new Error(`Telegram ${method} request failed.`);
	}

	let payload: TelegramApiResponse = {};
	try {
		payload = (await response.json()) as TelegramApiResponse;
	} catch {
		// Keep error details independent of response bodies and request URLs.
	}

	if (!response.ok || payload.ok !== true) {
		throw new Error(`Telegram ${method} failed (${response.status})`);
	}
	return payload;
}

export function realTelegramRegistrationClient(): TelegramRegistrationClient {
	return {
		getMe: async (token) => {
			const payload = await callTelegramApi(token, "getMe");
			const result = payload.result;
			if (!result || typeof result !== "object") {
				throw new Error("Telegram getMe response did not include a bot.");
			}
			const record = result as { id?: unknown; username?: unknown };
			return {
				id: typeof record.id === "number" ? record.id : undefined,
				username:
					typeof record.username === "string" ? record.username : undefined,
			};
		},
		setMyCommands: async (token, commands) => {
			await callTelegramApi(token, "setMyCommands", {
				commands: commands.map((command) => ({ ...command })),
			});
		},
		setChatMenuButton: async (token, menuButton) => {
			await callTelegramApi(token, "setChatMenuButton", {
				menu_button: menuButton,
			});
		},
		setWebhook: async (token, webhook) => {
			await callTelegramApi(token, "setWebhook", {
				url: webhook.url,
				secret_token: webhook.secretToken,
			});
		},
	};
}

export function normalizeTelegramBotUsername(value: string): string {
	const username = value.trim().replace(/^@+/, "");
	if (!username) {
		throw new Error("Telegram bot username cannot be empty.");
	}
	return username;
}

export function resolveExpectedTelegramBotUsername(options: {
	deployment: ResolvedDeployment;
	env?: RuntimeDeploymentEnv;
	expectedUsername?: string | null;
}): string {
	const { deployment } = options;
	const explicit = options.expectedUsername?.trim();
	const configuredHandle =
		deployment.profile.botHandles[deployment.environment];
	if (configuredHandle) {
		return normalizeTelegramBotUsername(configuredHandle);
	}

	const env = options.env ?? process.env;
	const configuredUsername = explicit || env.TELEGRAM_BOT_USERNAME?.trim();
	if (configuredUsername) {
		const username = normalizeTelegramBotUsername(configuredUsername);
		if (
			Object.values(REGIONAL_PROFILES).some((profile) =>
				Object.values(profile.botHandles).some(
					(handle) => handle?.toLowerCase() === username.toLowerCase(),
				),
			)
		)
			throw new Error("Telegram bot belongs to another deployment.");
		return username;
	}

	throw new Error(
		`No confirmed Telegram bot username is configured for ${deployment.region} ${deployment.environment}. Configure the expected bot before registration.`,
	);
}

function requireDevelopmentDeployment(deployment: ResolvedDeployment): void {
	if (deployment.environment !== "development") {
		throw new Error(
			`Telegram registration is only allowed for development deployments, not ${deployment.region} ${deployment.environment}.`,
		);
	}
}

function requireTelegramToken(
	env: RuntimeDeploymentEnv,
	token?: string,
): string {
	const value = (token ?? env.TELEGRAM_BOT_TOKEN)?.trim();
	if (!value) {
		throw new Error("TELEGRAM_BOT_TOKEN is not configured.");
	}
	return value;
}

export async function assertTelegramBotIdentity(options: {
	client: TelegramRegistrationClient;
	token: string;
	expectedUsername: string;
}): Promise<string> {
	const expected = normalizeTelegramBotUsername(options.expectedUsername);
	const identity = await options.client.getMe(options.token);
	if (!identity.username) {
		throw new Error(
			"Telegram getMe did not return a bot username; registration aborted.",
		);
	}
	const actual = normalizeTelegramBotUsername(identity.username);
	if (actual.toLowerCase() !== expected.toLowerCase()) {
		throw new Error(
			`Telegram bot identity mismatch: expected @${expected}, token belongs to @${actual}. Registration aborted.`,
		);
	}
	return actual;
}

export async function registerTelegramBotCommands(options: {
	client: TelegramRegistrationClient;
	env?: RuntimeDeploymentEnv;
	deployment?: ResolvedDeployment;
	expectedUsername?: string | null;
	token?: string;
}): Promise<{ username: string }> {
	const env = options.env ?? process.env;
	const deployment = options.deployment ?? resolveRuntimeDeployment(env);
	requireDevelopmentDeployment(deployment);
	const token = requireTelegramToken(env, options.token);
	const expectedUsername = resolveExpectedTelegramBotUsername({
		deployment,
		env,
		expectedUsername: options.expectedUsername,
	});

	// Verify the token belongs to the expected bot before changing anything.
	const username = await assertTelegramBotIdentity({
		client: options.client,
		token,
		expectedUsername,
	});

	await options.client.setMyCommands(token, TELEGRAM_BOT_COMMANDS);
	await options.client.setChatMenuButton(token, {
		type: "web_app",
		text: "My Account",
		web_app: { url: getMiniAppUrl(deployment, env) },
	});

	return { username };
}

export async function registerTelegramWebhook(options: {
	client: TelegramRegistrationClient;
	env?: RuntimeDeploymentEnv;
	deployment?: ResolvedDeployment;
	expectedUsername?: string | null;
	token?: string;
	secretToken?: string;
}): Promise<{ username: string; url: string }> {
	const env = options.env ?? process.env;
	const deployment = options.deployment ?? resolveRuntimeDeployment(env);
	requireDevelopmentDeployment(deployment);
	const token = requireTelegramToken(env, options.token);
	const secretToken = (
		options.secretToken ??
		env.TELEGRAM_WEBHOOK_SECRET ??
		""
	).trim();
	if (!secretToken) {
		throw new Error("TELEGRAM_WEBHOOK_SECRET is not configured.");
	}
	const expectedUsername = resolveExpectedTelegramBotUsername({
		deployment,
		env,
		expectedUsername: options.expectedUsername,
	});
	const webhookUrl = `${
		resolveDeploymentEndpoints({
			region: deployment.region,
			environment: deployment.environment,
		}).siteUrl
	}/telegram/webhook`;

	// Verify the token belongs to the expected bot before registering.
	const username = await assertTelegramBotIdentity({
		client: options.client,
		token,
		expectedUsername,
	});

	await options.client.setWebhook(token, {
		url: webhookUrl,
		secretToken,
	});

	return { username, url: webhookUrl };
}
