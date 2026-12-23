import type { ReactNode } from "react";
import { DISCORD_URL, openDiscordLink } from "@/lib/openDiscordLink";
import {
	SAME_DAY_CUTOFF_HOUR,
	UPLOAD_REWARDS,
	VOUCHER_OFFERS,
} from "@open-voucher/backend/src/lib/constants";
import {
	formatMoney,
	type RegionalProfile,
} from "@open-voucher/backend/src/lib/regionalConfig";
import { formatOffer, getOfferedDenominations } from "@/lib/miniAppContent";

export type FaqItem = {
	id: string;
	q: string;
	a: ReactNode;
};

export const LANDING_FAQ_ITEMS: FaqItem[] = [
	{
		id: "why-smaller-vouchers-worth-more",
		q: "Why are smaller vouchers worth more?",
		a: (
			<>
				<p className="mb-4">
					You might notice that a <strong>€10 off €50 / £10 off £50</strong>{" "}
					voucher is worth more coins than a{" "}
					<strong>€20 off €100 / £20 off £100</strong> voucher, and a{" "}
					<strong>€5 off €25 / £5 off £25</strong> voucher is worth even more.
					This is intentional!
				</p>
				<ul className="list-disc list-inside space-y-2">
					<li>
						<strong>More Flexible:</strong> It&apos;s easier to spend €50/£50
						than €100/£100. Two €10/£10 vouchers (split over two shops) are
						often more useful than one single €20/£20 voucher.
					</li>
					<li>
						<strong>Higher Demand:</strong> Smaller vouchers are requested more
						often, so we reward you more for supplying them.
					</li>
				</ul>
			</>
		),
	},
	{
		id: "is-this-really-free",
		q: "Is this really free?",
		a: "Yes. The project is open-source and community-run. We have no intention of charging fees.",
	},
	{
		id: "can-i-use-online-or-app-vouchers",
		q: "Can I use online or app vouchers?",
		a: "Yes! You can upload screenshots of vouchers from the Dunnes Stores app or from your email. They work exactly the same as paper vouchers.",
	},
	{
		id: "what-if-voucher-already-used",
		q: "What if the voucher I receive has already been used?",
		a: 'You can mark it as "already used" in the bot. Users who upload multiple used vouchers will be banned from the system. When you report a voucher as used, you will get a replacement voucher when available.',
	},
	{
		id: "how-do-i-know-pool-availability",
		q: "How do I know if there are enough vouchers in the pool?",
		a: "Check voucher availability in the Mini App before claiming. The pool typically has plenty of €5/£5 and €10/£10 vouchers available.",
	},
	{
		id: "can-i-upload-vouchers-expiring-today",
		q: "Can I upload vouchers that expire today?",
		a: "Yes, but uploads after 9pm for same-day expiring vouchers won't earn coins. This ensures vouchers have enough time to be used before shops close.",
	},
	{
		id: "are-there-any-limits",
		q: "Are there any limits?",
		a: (
			<>
				<p className="mb-2">
					The app is completely free and there&apos;s no monthly cap. You can
					swap as many vouchers as you need. A few short daily limits exist only
					to prevent abuse and keep the pool fair for everyone:
				</p>
				<ul className="list-disc list-inside space-y-1">
					<li>10 voucher uploads per 24 hours</li>
					<li>5 voucher claims per 24 hours</li>
					<li>2 reports per day</li>
					<li>
						Vouchers expiring today can&apos;t be returned after 9 PM Irish time
					</li>
				</ul>
			</>
		),
	},
	{
		id: "what-if-accidentally-use-uploaded-voucher",
		q: "What happens if I upload a voucher and accidentally use it?",
		a: 'The claimer can mark the voucher as "already used" in the bot. You will get a message to confirm it&apos;s already been used.',
	},
	{
		id: "is-this-a-cryptocurrency",
		q: "Is this a cryptocurrency? Can I buy coins?",
		a: 'No. "Coins" are simply community points used to ensure the system is fair. They have no monetary value and cannot be bought or sold. The only way to earn coins is by helping others (uploading vouchers).',
	},
];

function renderFaqAnswer(id: string, paragraphs: readonly string[]) {
	if (id === "discord") {
		return (
			<p>
				Ask questions, report problems, and chat with other members in our{" "}
				<a
					href={DISCORD_URL}
					target="_blank"
					rel="noopener noreferrer"
					onClick={(e) => {
						e.preventDefault();
						openDiscordLink();
					}}
					className="text-blue-600 underline"
				>
					Discord server
				</a>
				.
			</p>
		);
	}

	return (
		<>
			{paragraphs.map((paragraph, index) => (
				<p
					key={index}
					className={index < paragraphs.length - 1 ? "mb-3" : undefined}
				>
					{paragraph}
				</p>
			))}
		</>
	);
}

type MiniAppFaqEntry = {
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

function getFaqEntries(profile: RegionalProfile): MiniAppFaqEntry[] {
	const denominations = getOfferedDenominations();
	const discountLabels = denominations.map((denomination) =>
		formatMoney(profile, Number(denomination)),
	);
	const fullOfferLabels = VOUCHER_OFFERS.map((offer) =>
		formatOffer(profile, offer),
	);
	const offerDetails = formatList(fullOfferLabels);
	const offerDiscounts = formatList(discountLabels);
	const cutoffHour =
		SAME_DAY_CUTOFF_HOUR > 12
			? SAME_DAY_CUTOFF_HOUR - 12
			: SAME_DAY_CUTOFF_HOUR;
	const cutoff = `${cutoffHour} ${SAME_DAY_CUTOFF_HOUR >= 12 ? "PM" : "AM"}`;
	const coinExample = VOUCHER_OFFERS[0];
	const coinExampleReward = UPLOAD_REWARDS[String(coinExample.discount)] ?? 0;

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
			paragraphs: [
				`In the bot chat, send ${formatList(denominations)} depending on the voucher value you want (${offerDiscounts} off). The bot will send you a voucher from the pool if you have enough coins.`,
			],
		},
		{
			id: "why-smaller-vouchers-worth-more",
			question: "Why are smaller vouchers worth more?",
			paragraphs: [
				"Coin rewards reflect how useful each voucher offer is to the community. More flexible offers can be worth more coins than larger offers.",
			],
			bullets: [
				`Accepted offers in this app: ${offerDetails}.`,
				`A ${formatOffer(profile, coinExample)} voucher is worth ${coinExampleReward} coins.`,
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
				`Vouchers expiring today can't be returned after ${cutoff}`,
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

export function getAppFaqItems(profile: RegionalProfile): FaqItem[] {
	return getFaqEntries(profile).map((entry) => {
		const answer = renderFaqAnswer(entry.id, entry.paragraphs);
		return {
			id: entry.id,
			q: entry.question,
			a: (
				<>
					{answer}
					{entry.id === "how-to-upload" && (
						<div className="rounded-xl overflow-hidden border border-slate-200 mt-2">
							<img
								src="/help/upload-attachment.jpg"
								alt="The paperclip attachment button in the Open Voucher chat"
								className="w-full h-auto block"
								loading="lazy"
							/>
						</div>
					)}
					{entry.bullets && entry.bullets.length > 0 && (
						<ul className="mt-3 list-disc list-inside space-y-1">
							{entry.bullets.map((bullet, index) => (
								<li key={index}>{bullet}</li>
							))}
						</ul>
					)}
				</>
			),
		};
	});
}
