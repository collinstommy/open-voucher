import {
	VOUCHER_OFFERS,
	VOUCHER_TYPES,
} from "@open-voucher/backend/src/lib/constants";
import {
	formatMoney,
	type Environment,
	type Region,
	type RegionalProfile,
} from "@open-voucher/backend/src/lib/regionalConfig";

export type MiniAppAvailabilityStatus = "red" | "yellow" | "green";

export type MiniAppAvailabilityItem = {
	readonly denomination: string;
	readonly label: string;
	readonly offerSummary: string;
	readonly count: number;
	readonly status: MiniAppAvailabilityStatus;
	readonly statusLabel: string;
};

export function getOfferedDenominations(): string[] {
	return [...VOUCHER_TYPES];
}

export function formatOffer(
	profile: RegionalProfile,
	offer: { readonly discount: number; readonly threshold: number },
): string {
	return `${formatMoney(profile, offer.discount)} off ${formatMoney(profile, offer.threshold)}`;
}

export function getOfferSummary(
	profile: RegionalProfile,
	denomination: string,
): string {
	return VOUCHER_OFFERS.filter(
		(offer) => String(offer.discount) === denomination,
	)
		.map((offer) => formatOffer(profile, offer))
		.join(" · ");
}

export function getAvailabilitySummary(profile: RegionalProfile): string {
	return VOUCHER_TYPES.map((type) => formatMoney(profile, Number(type))).join(
		" · ",
	);
}

export function getAvailabilityStatusLabel(count: number): string {
	if (count === 0) return "None";
	if (count < 10) return `Low · ${count}`;
	return "Good availability";
}

export function getAvailabilityStatus(
	count: number,
): MiniAppAvailabilityStatus {
	if (count <= 0) return "red";
	if (count < 10) return "yellow";
	return "green";
}

export function getMiniAppAvailability(
	profile: RegionalProfile,
	counts: Readonly<Record<string, number>>,
): MiniAppAvailabilityItem[] {
	return getOfferedDenominations().map((denomination) => {
		const count = counts[denomination] ?? 0;
		return {
			denomination,
			label: formatMoney(profile, Number(denomination)),
			offerSummary: getOfferSummary(profile, denomination),
			count,
			status: getAvailabilityStatus(count),
			statusLabel: getAvailabilityStatusLabel(count),
		};
	});
}

export function formatVoucherValue(
	profile: RegionalProfile,
	type: string,
): string {
	const amount = Number(type);
	return Number.isFinite(amount)
		? formatMoney(profile, amount)
		: `${profile.currency.symbol}${type}`;
}

export function getVoucherTitle(
	profile: RegionalProfile,
	voucher: { readonly type: string },
): string {
	return `${formatVoucherValue(profile, voucher.type)} voucher`;
}

export function getVoucherImageAlt(
	profile: RegionalProfile,
	voucher: { readonly type: string },
): string {
	return `${formatVoucherValue(profile, voucher.type)} voucher`;
}

export function getCoinsLabel(coins: number): string {
	return `${coins} ${coins === 1 ? "coin" : "coins"}`;
}

export function getReturnClaimPrompt(
	profile: RegionalProfile,
	voucher: {
		readonly type: string;
		readonly barcodeNumber?: string | null;
		readonly coinValue: number;
	},
): string {
	const voucherLine = voucher.barcodeNumber
		? `${formatVoucherValue(profile, voucher.type)} · ${voucher.barcodeNumber}`
		: formatVoucherValue(profile, voucher.type);
	return `Return this voucher to the pool?\n\n${voucherLine}\n\nOnly return vouchers you have not used. You'll get ${getCoinsLabel(voucher.coinValue)} back.`;
}

export function getInvalidateUploadPrompt(
	profile: RegionalProfile,
	voucher: {
		readonly type: string;
		readonly barcodeNumber?: string | null;
		readonly coinValue: number;
	},
): string {
	const voucherLine = voucher.barcodeNumber
		? `${getVoucherTitle(profile, voucher)}: ${voucher.barcodeNumber}`
		: getVoucherTitle(profile, voucher);
	return `Mark this voucher as already used?\n\n${voucherLine}\n\nThis will remove it from the pool and deduct ${getCoinsLabel(voucher.coinValue)} from your balance.`;
}

export function getMiniAppShareOrigin(environment: Environment): string {
	return environment === "development"
		? "https://dev.openvouchers.org"
		: "https://openvouchers.org";
}

export type MiniAppShareContent = {
	readonly url: string;
	readonly text: string;
	readonly description: string;
};

export function getMiniAppShareContent(
	profile: RegionalProfile,
	environment: Environment,
): MiniAppShareContent {
	const path = profile.routes.telegram;
	return {
		url: `${getMiniAppShareOrigin(environment)}${path}`,
		text: "Swap and share Dunnes Vouchers using this Telegram bot",
		description: `openvouchers.org${path}`,
	};
}

export function getRegionDisplayName(region: Region): string {
	return region === "ni" ? "Northern Ireland" : "Ireland";
}
