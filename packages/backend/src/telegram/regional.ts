import {
	resolveRuntimeDeployment,
	type RuntimeDeploymentEnv,
} from "../lib/deploymentConfig";
import {
	formatMoney,
	type Region,
	type RegionalProfile,
	type ResolvedDeployment,
} from "../lib/regionalConfig";
import { VOUCHER_TYPES, type VoucherType } from "../lib/constants";

export function resolveTelegramDeployment(
	env: RuntimeDeploymentEnv = process.env,
): ResolvedDeployment {
	return resolveRuntimeDeployment(env);
}

export function getTelegramBotToken(
	env: RuntimeDeploymentEnv = process.env,
): string | undefined {
	// Validate the deployment target before using its token so a misconfigured
	// region or URL can never send through the wrong bot.
	resolveRuntimeDeployment(env);
	const token = env.TELEGRAM_BOT_TOKEN?.trim();
	return token ? token : undefined;
}

export function getTelegramWebhookSecret(
	env: RuntimeDeploymentEnv = process.env,
): string | undefined {
	const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
	return secret ? secret : undefined;
}

function resolvePublicWebOrigin(
	deployment: ResolvedDeployment,
	env: RuntimeDeploymentEnv,
): string {
	if (deployment.environment === "development") {
		return "https://dev.openvouchers.org";
	}
	const configured = env.MINI_APP_URL?.trim();
	if (configured) {
		let url: URL;
		try {
			url = new URL(configured);
		} catch {
			throw new Error("MINI_APP_URL must be an absolute URL.");
		}
		if (url.protocol !== "https:" && url.protocol !== "http:") {
			throw new Error("MINI_APP_URL must use http or https.");
		}
		return url.origin;
	}

	return "https://openvouchers.org";
}

export function getPublicWebOrigin(
	deployment: ResolvedDeployment,
	env: RuntimeDeploymentEnv = process.env,
): string {
	return resolvePublicWebOrigin(deployment, env);
}

export function getMiniAppUrl(
	deployment: ResolvedDeployment = resolveRuntimeDeployment(process.env),
	env: RuntimeDeploymentEnv = process.env,
): string {
	return `${resolvePublicWebOrigin(deployment, env)}${deployment.miniAppPath}`;
}

export function getFeedbackAppUrl(
	deployment: ResolvedDeployment = resolveRuntimeDeployment(process.env),
	env: RuntimeDeploymentEnv = process.env,
): string {
	return `${getMiniAppUrl(deployment, env)}/feedback`;
}

export function getTelegramShareUrl(
	deployment: ResolvedDeployment = resolveRuntimeDeployment(process.env),
	env: RuntimeDeploymentEnv = process.env,
): string {
	return `${resolvePublicWebOrigin(deployment, env)}${deployment.telegramPath}`;
}

export function getSampleVoucherSettingKey(region: Region): string {
	return region === "ni" ? "sample-voucher-image-ni" : "sample-voucher-image";
}

const VOUCHER_TYPE_SET = new Set<string>(VOUCHER_TYPES);

export function getClaimDenominations(profile: RegionalProfile): VoucherType[] {
	const seen = new Set<VoucherType>();
	for (const offer of profile.offers) {
		const candidate = String(offer.discount);
		if (VOUCHER_TYPE_SET.has(candidate)) {
			seen.add(candidate as VoucherType);
		}
	}
	return [...seen].sort((a, b) => Number(a) - Number(b));
}

export function formatBoldList(values: readonly string[]): string {
	const bold = values.map((value) => `<b>${value}</b>`);
	if (bold.length === 0) return "";
	if (bold.length === 1) return bold[0] as string;
	if (bold.length === 2) return `${bold[0]} or ${bold[1]}`;
	return `${bold.slice(0, -1).join(", ")}, or ${bold[bold.length - 1]}`;
}

export function formatClaimDenominations(profile: RegionalProfile): string {
	return formatBoldList(getClaimDenominations(profile));
}

export function formatVoucherCoinValues(profile: RegionalProfile): string {
	return getClaimDenominations(profile)
		.map((type) => {
			const coinValue =
				profile.coins.uploadRewards[type] ??
				profile.coins.claimCosts[type] ??
				0;
			return `${formatMoney(profile, Number(type))} voucher = ${coinValue} coins`;
		})
		.join("\n");
}

export function getWelcomeMessage(deployment: ResolvedDeployment): string {
	if (deployment.region === "ni") {
		return "🎉 <b>Welcome to Dunnes Voucher NI Bot!</b>\n\nThis bot swaps Northern Ireland (£) vouchers.";
	}
	return "🎉 <b>Welcome to Dunnes Voucher Bot!</b>";
}

export function buildUploadReminderMessage(
	deployment: ResolvedDeployment,
	claimedTypes: readonly string[],
	env: RuntimeDeploymentEnv = process.env,
): string {
	const values = [
		...new Set(
			claimedTypes
				.filter((type) => /^\d+$/.test(type))
				.map((type) => formatMoney(deployment.profile, Number(type))),
		),
	];
	const claimedLine =
		values.length > 0 ? `\n\nClaimed yesterday: ${values.join(", ")}` : "";
	const uploadUrl = `${getMiniAppUrl(deployment, env)}/my-uploads`;
	return (
		"🛒 You saved on your shopping yesterday!\n\n" +
		"Upload your new vouchers today to ensure no vouchers go to waste." +
		claimedLine +
		`\n\n📱 <b>Open My Uploads:</b>\n${uploadUrl}`
	);
}
