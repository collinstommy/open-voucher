import type { ResolvedDeployment } from "./regionalConfig";
import { verifyTelegramInitData } from "./telegramAuth";

export type TelegramMiniAppAuthSuccess = {
	readonly success: true;
	readonly telegramChatId: string;
	readonly user: {
		readonly id: number;
		readonly first_name?: string;
		readonly last_name?: string;
		readonly username?: string;
		readonly language_code?: string;
		readonly is_premium?: boolean;
	};
	readonly region: ResolvedDeployment["region"];
	readonly environment: ResolvedDeployment["environment"];
};

export type TelegramMiniAppAuthFailure = {
	readonly success: false;
	readonly error: string;
	readonly status: number;
};

export type TelegramMiniAppAuthResult =
	| TelegramMiniAppAuthSuccess
	| TelegramMiniAppAuthFailure;

export async function authenticateTelegramMiniApp(input: {
	readonly initData: string;
	readonly botToken: string | null | undefined;
	readonly deployment: ResolvedDeployment;
}): Promise<TelegramMiniAppAuthResult> {
	const botToken = input.botToken?.trim();
	if (!botToken) {
		return {
			success: false,
			error: "Server configuration error",
			status: 500,
		};
	}

	const verifyResult = await verifyTelegramInitData(input.initData, botToken);
	if (!verifyResult.success) return verifyResult;

	// Identity always comes from the verified Telegram user on this deployment.
	return {
		success: true,
		telegramChatId: String(verifyResult.user.id),
		user: verifyResult.user,
		region: input.deployment.region,
		environment: input.deployment.environment,
	};
}
