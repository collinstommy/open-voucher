import { helpData, faqData } from "./router";
import type { InlineKeyboardButton } from "./botAdapter";
import type { ResolvedDeployment } from "../lib/regionalConfig";
import {
	getFeedbackAppUrl as resolveFeedbackAppUrl,
	getMiniAppUrl as resolveMiniAppUrl,
	resolveTelegramDeployment,
} from "./regional";

export function getMiniAppUrl(
	deployment: ResolvedDeployment = resolveTelegramDeployment(),
): string {
	return resolveMiniAppUrl(deployment);
}

function getFeedbackAppUrl(deployment: ResolvedDeployment): string {
	return resolveFeedbackAppUrl(deployment);
}

export function helpMenuKeyboard(
	deployment: ResolvedDeployment = resolveTelegramDeployment(),
): {
	inline_keyboard: InlineKeyboardButton[][];
} {
	return {
		inline_keyboard: [
			[
				{ text: "💰 Balance", callback_data: helpData("balance") },
				{
					text: "📱 My Account",
					web_app: { url: getMiniAppUrl(deployment) },
				},
			],
			[
				{ text: "📸 How to Upload", callback_data: helpData("upload") },
				{ text: "🎫 How to Claim", callback_data: helpData("claim") },
			],
			[{ text: "🔗 Share Bot", callback_data: helpData("share") }],
			[{ text: "☕ Donate", callback_data: helpData("donate") }],
		],
	};
}

export function faqMenuKeyboard(
	_deployment: ResolvedDeployment = resolveTelegramDeployment(),
): {
	inline_keyboard: InlineKeyboardButton[][];
} {
	return {
		inline_keyboard: [
			[
				{
					text: "Can I return/cancel a voucher?",
					callback_data: faqData("return_cancel"),
				},
			],
			[
				{
					text: "Voucher processing failed",
					callback_data: faqData("processing_failed"),
				},
			],
			[{ text: "Back to Help", callback_data: faqData("back") }],
		],
	};
}

export function appWebAppKeyboard(
	deployment: ResolvedDeployment = resolveTelegramDeployment(),
): {
	inline_keyboard: InlineKeyboardButton[][];
} {
	return {
		inline_keyboard: [
			[
				{
					text: "📱 Open My Account",
					web_app: { url: getMiniAppUrl(deployment) },
				},
			],
		],
	};
}

export function feedbackWebAppKeyboard(
	deployment: ResolvedDeployment = resolveTelegramDeployment(),
): {
	inline_keyboard: InlineKeyboardButton[][];
} {
	return {
		inline_keyboard: [
			[
				{
					text: "💬 Reply in Feedback",
					web_app: { url: getFeedbackAppUrl(deployment) },
				},
			],
		],
	};
}

export function webAppKeyboard(
	url: string,
	buttonText = "📱 Open App",
): {
	inline_keyboard: InlineKeyboardButton[][];
} {
	return {
		inline_keyboard: [
			[
				{
					text: buttonText,
					web_app: { url },
				},
			],
		],
	};
}
