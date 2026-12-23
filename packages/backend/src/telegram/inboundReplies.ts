import { getMiniAppUrl, webAppKeyboard } from "./keyboards";
import type { InboundClassification } from "../lib/intentClassifier";
import type { ResolvedDeployment } from "../lib/regionalConfig";
import { resolveTelegramDeployment } from "./regional";

export const RETURN_VOUCHER_REPLY_TEXT =
	"To return a voucher you didn't use, open <b>My Claims</b>.";

export const REPORT_NOT_WORKING_REPLY_TEXT =
	"Find the voucher in your chat history and tap <b>Its not working</b> for a replacement.";

export type WebAppReply = {
	kind: "web_app";
	text: string;
	webAppUrl: string;
	buttonText?: string;
};

export type TextReply = {
	kind: "text";
	text: string;
};

export type ClassifiedReply = WebAppReply | TextReply;

function buildUrl(path: string, deployment: ResolvedDeployment): string {
	const base = getMiniAppUrl(deployment).replace(/\/$/, "");
	return `${base}${path}`;
}

type WebAppReplyDefinition = Omit<WebAppReply, "kind" | "webAppUrl"> & {
	path: string;
};

const WEB_APP_REPLY_DEFINITIONS: Record<
	Exclude<
		InboundClassification,
		"praise_or_noise" | "unknown" | "balance" | "report_not_working"
	>,
	WebAppReplyDefinition
> = {
	return_voucher: {
		text: RETURN_VOUCHER_REPLY_TEXT,
		path: "/my-claims",
		buttonText: "📱 Open My Claims",
	},
	revoke_upload: {
		text: "To pull back a voucher you uploaded by mistake, open <b>My Uploads</b>.",
		path: "/my-uploads",
		buttonText: "📱 Open My Uploads",
	},
	how_does_it_work: {
		text: "Find the answer in our <b>FAQ</b>.",
		path: "/faq",
	},
	limits_question: {
		text: "See our limits in <b>FAQ</b>.",
		path: "/faq?item=are-there-any-limits",
	},
};

export function replyForClassification(
	classification: InboundClassification,
	deployment: ResolvedDeployment = resolveTelegramDeployment(),
): ClassifiedReply | null {
	if (classification === "praise_or_noise" || classification === "unknown") {
		return null;
	}

	if (classification === "balance") {
		return null;
	}

	if (classification === "report_not_working") {
		return {
			kind: "text",
			text: REPORT_NOT_WORKING_REPLY_TEXT,
		};
	}

	const definition = WEB_APP_REPLY_DEFINITIONS[classification];
	return {
		kind: "web_app",
		text: definition.text,
		webAppUrl: buildUrl(definition.path, deployment),
		buttonText: definition.buttonText,
	};
}

export function returnVoucherReplyKeyboard(
	deployment: ResolvedDeployment = resolveTelegramDeployment(),
) {
	return webAppKeyboard(
		buildUrl("/my-claims", deployment),
		"📱 Open My Claims",
	);
}
