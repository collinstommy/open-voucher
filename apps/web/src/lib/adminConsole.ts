import { VOUCHER_TYPES } from "@open-voucher/backend/src/lib/constants";
import {
	formatMoney,
	type Region,
	type RegionalProfile,
} from "@open-voucher/backend/src/lib/regionalConfig";
import { formatVoucherValue, getOfferedDenominations } from "./miniAppContent";
import { getAdminBasePath, resolveAdminPath } from "./routing";

export type AdminCapabilities = {
	readonly retailerChecks: boolean;
	readonly reporting: boolean;
};

export function getAdminCapabilities(region: Region): AdminCapabilities {
	return {
		retailerChecks: region === "ie",
		reporting: true,
	};
}

export function getAdminInventoryDenominations(
	_profile: RegionalProfile,
): readonly string[] {
	return getOfferedDenominations();
}

export function getAdminVoucherValue(
	profile: RegionalProfile,
	type: string,
): string {
	return formatVoucherValue(profile, type);
}

const BASE_INTENT_LABELS: Readonly<Record<string, string>> = {
	balance: "Balance",
	help: "Help",
	start: "Start",
	faq: "FAQ",
	donate: "Donate",
	app: "App",
	feedback: "Feedback",
	feedback_with_text: "Feedback (with text)",
	image: "Image upload",
};

export function getAdminIntentLabels(
	profile: RegionalProfile,
): Record<string, string> {
	const labels: Record<string, string> = { ...BASE_INTENT_LABELS };
	for (const denomination of VOUCHER_TYPES) {
		labels[`claim_${denomination}`] = `Claim ${formatMoney(
			profile,
			Number(denomination),
		)}`;
	}
	return labels;
}

export function buildAdminRegionTarget(input: {
	readonly pathname: string;
	readonly region: Region;
}): string {
	const resolved = resolveAdminPath(input.pathname);
	const basePath = getAdminBasePath(input.region);
	const suffix = resolved?.restPath ?? "";
	if (suffix.startsWith("/users/")) return `${basePath}/users`;
	if (suffix === "/checks" && input.region === "ni") return basePath;
	return `${basePath}${suffix}`;
}
