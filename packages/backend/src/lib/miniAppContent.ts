import {
	formatMoney,
	type Environment,
	type Region,
	type RegionalProfile,
	type VoucherOffer,
} from "./regionalConfig";

export type MiniAppAvailabilityStatus = "red" | "yellow" | "green";

export type MiniAppAvailabilityItem = {
	readonly denomination: string;
	readonly label: string;
	readonly offerSummary: string;
	readonly count: number;
	readonly status: MiniAppAvailabilityStatus;
	readonly statusLabel: string;
};

export function getOfferedDenominations(profile: RegionalProfile): string[] {
	const discounts = new Set<number>(
		profile.offers.map((offer) => offer.discount),
	);
	return [...discounts]
		.sort((a, b) => a - b)
		.map((discount) => String(discount));
}

export function formatOffer(profile: RegionalProfile, offer: VoucherOffer): string {
	return `${formatMoney(profile, offer.discount)} off ${formatMoney(profile, offer.threshold)}`;
}

export function getOfferSummary(
	profile: RegionalProfile,
	denomination: string,
): string {
	const matching = profile.offers.filter(
		(offer) => String(offer.discount) === denomination,
	);
	return matching.map((offer) => formatOffer(profile, offer)).join(" · ");
}

export function getAvailabilitySummary(profile: RegionalProfile): string {
	return getOfferedDenominations(profile)
		.map((denomination) => formatMoney(profile, Number(denomination)))
		.join(" · ");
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
	return getOfferedDenominations(profile).map((denomination) => {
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
	const url = `${getMiniAppShareOrigin(environment)}${path}`;
	return {
		url,
		text:
			profile.region === "ni"
				? "Swap and share Northern Ireland Dunnes Vouchers using this Telegram bot"
				: "Swap and share Dunnes Vouchers using this Telegram bot",
		description: `openvouchers.org${path}`,
	};
}

export type MiniAppFaqEntry = {
	readonly id: string;
	readonly question: string;
	readonly paragraphs: readonly string[];
	readonly bullets?: readonly string[];
};

function formatList(values: readonly string[]): string {
	if (values.length === 0) return "";
	if (values.length === 1) return values[0] as string;
	if (values.length === 2) return `${values[0]} or ${values[1]}`;
	return `${values.slice(0, -1).join(", ")}, or ${values[values.length - 1]}`;
}

function formatTimeZone(profile: RegionalProfile): string {
	return profile.region === "ni" ? "UK" : "Irish";
}

function formatCutoffHour(profile: RegionalProfile): string {
	const hour = profile.time.sameDayCutoffHour;
	const displayHour = hour > 12 ? hour - 12 : hour;
	return `${displayHour} ${hour >= 12 ? "PM" : "AM"}`;
}

export function getMiniAppFaqEntries(
	profile: RegionalProfile,
): MiniAppFaqEntry[] {
	const denominations = getOfferedDenominations(profile);
	const discountLabels = denominations.map((denomination) =>
		formatMoney(profile, Number(denomination)),
	);
	const fullOfferLabels = profile.offers.map((offer) =>
		formatOffer(profile, offer),
	);
	const offerDetails = formatList(fullOfferLabels);
	const offerDiscounts = formatList(discountLabels);
	const timeZone = formatTimeZone(profile);
	const cutoff = formatCutoffHour(profile);
	const coinExample = profile.offers[0];
	const coinExampleReward = coinExample
		? (Object.entries(profile.coins.uploadRewards).find(
				([key]) => key === String(coinExample.discount),
			)?.[1] ?? 0)
		: 0;
	const coinExampleText = coinExample
		? `A ${formatOffer(profile, coinExample)} voucher is worth ${coinExampleReward} coins.`
		: "Coin values are shown next to each voucher in the app.";

	const claimAnswer =
		profile.offers.length === 1 && fullOfferLabels[0]
			? `In the bot chat, send ${formatList(denominations)} to claim a ${fullOfferLabels[0]} voucher. The bot will send you a voucher from the pool if you have enough coins.`
			: `In the bot chat, send ${formatList(denominations)} depending on the voucher value you want (${offerDiscounts} off). The bot will send you a voucher from the pool if you have enough coins.`;

	return [
		{
			id: "how-to-upload",
			question: "How do I upload a voucher?",
			paragraphs: [
				"Send a screenshot of your voucher to the bot in Telegram. Make sure the barcode is clearly visible. Paper vouchers and app screenshots are accepted.",
				"Tap the paperclip (📎) button in the message bar to attach a photo of your voucher:",
			],
		},
		{
			id: "how-to-claim",
			question: "How do I claim a voucher?",
			paragraphs: [claimAnswer],
		},
		{
			id: "why-smaller-vouchers-worth-more",
			question: "Why are smaller vouchers worth more?",
			paragraphs: [
				"Coin rewards reflect how useful each voucher offer is to the community. More flexible offers can be worth more coins than larger offers.",
			],
			bullets: [
				`Accepted offers in this app: ${offerDetails}.`,
				coinExampleText,
				"Coins are community points, not money.",
			],
		},
		{
			id: "is-this-really-free",
			question: "Is this really free?",
			paragraphs: [
				"Yes. The project is open-source and community-run. We have no intention of charging fees.",
			],
		},
		{
			id: "can-i-use-online-or-app-vouchers",
			question: "Can I use online or app vouchers?",
			paragraphs: [
				"Yes! You can upload screenshots of vouchers from the Dunnes Stores app or from your email. They work exactly the same as paper vouchers.",
			],
		},
		{
			id: "what-if-voucher-already-used",
			question: "What if the voucher I receive has already been used?",
			paragraphs: [
				'You can mark it as "already used" in the bot. Users who upload multiple used vouchers will be banned from the system. When you report a voucher as used, you will get a replacement voucher when available.',
			],
		},
		{
			id: "how-do-i-know-pool-availability",
			question: "How do I know if there are enough vouchers in the pool?",
			paragraphs: [
				`Check voucher availability in the Mini App before claiming. You can see stock levels for ${offerDiscounts}.`,
			],
		},
		{
			id: "can-i-upload-vouchers-expiring-today",
			question: "Can I upload vouchers that expire today?",
			paragraphs: [
				`Yes, but uploads after ${cutoff} for same-day expiring vouchers won't earn coins. This ensures vouchers have enough time to be used before shops close.`,
			],
		},
		{
			id: "are-there-any-limits",
			question: "Are there any limits?",
			paragraphs: [
				"The app is completely free and there's no monthly cap. You can swap as many vouchers as you need. A few short daily limits exist only to prevent abuse and keep the pool fair for everyone:",
			],
			bullets: [
				"10 voucher uploads per 24 hours",
				"5 voucher claims per 24 hours",
				"2 reports per day",
				`Vouchers expiring today can't be returned after ${cutoff} ${timeZone} time`,
			],
		},
		{
			id: "what-if-accidentally-use-uploaded-voucher",
			question: "What happens if I upload a voucher and accidentally use it?",
			paragraphs: [
				'The claimer can mark the voucher as "already used" in the bot. You will get a message to confirm it\'s already been used.',
			],
		},
		{
			id: "is-this-a-cryptocurrency",
			question: "Is this a cryptocurrency? Can I buy coins?",
			paragraphs: [
				'No. "Coins" are simply community points used to ensure the system is fair. They have no monetary value and cannot be bought or sold. The only way to earn coins is by helping others (uploading vouchers).',
			],
		},
		{
			id: "discord",
			question: "How do I join the community?",
			paragraphs: [
				"Ask questions, report problems, and chat with other members in our Discord server.",
			],
		},
	];
}

export function getRegionDisplayName(region: Region): string {
	return region === "ni" ? "Northern Ireland" : "Ireland";
}
