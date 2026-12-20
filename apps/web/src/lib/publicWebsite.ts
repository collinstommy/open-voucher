import {
	UPLOAD_REWARDS,
	CLAIM_COSTS,
} from "@open-voucher/backend/src/lib/constants";
import {
	REGIONAL_PROFILES,
	REGIONS,
	type Environment,
	type Region,
} from "@open-voucher/backend/src/lib/regionalConfig";

import { getMiniAppShareOrigin } from "@open-voucher/backend/src/lib/miniAppContent";
import { resolveWebDeployment } from "@open-voucher/backend/src/lib/webDeployment";

const names = { ie: "Ireland", ni: "Northern Ireland" } satisfies Record<
	Region,
	string
>;

export const communities = REGIONS.map((region) => ({
	...REGIONAL_PROFILES[region],
	name: names[region],
}));

export const voucherValues = Object.entries(UPLOAD_REWARDS).map(
	([amount, earn]) => ({
		label: communities
			.map(({ currency }) => `${currency.symbol}${amount}`)
			.join(" / "),
		earn,
		spend: CLAIM_COSTS[amount],
	}),
);

const { deployment } = resolveWebDeployment({
	viteDeployment: import.meta.env.VITE_DEPLOYMENT,
	devMode: import.meta.env.DEV,
	productionBuild: import.meta.env.PROD,
	isServer: typeof window === "undefined",
	hostname: typeof window === "undefined" ? null : window.location.hostname,
});
export const websiteEnvironment: Environment =
	deployment === "dev" ? "development" : "production";

export function sharingMeta(
	title: string,
	description: string,
	path: string,
	environment: Environment,
) {
	const origin = getMiniAppShareOrigin(environment);
	return [
		{ title },
		{ name: "description", content: description },
		{ property: "og:type", content: "website" },
		{ name: "twitter:card", content: "summary" },
		...["og", "twitter"].flatMap((prefix) => [
			{ property: `${prefix}:title`, content: title },
			{ property: `${prefix}:description`, content: description },
			{ property: `${prefix}:url`, content: origin + path },
		]),
	];
}

export function telegramPage(region: Region, environment: Environment) {
	const profile = REGIONAL_PROFILES[region];
	const handle = profile.botHandles[environment];
	const href = handle ? `https://t.me/${handle}` : null;
	const label = `${names[region]} (${profile.currency.symbol})`;
	const meta = sharingMeta(
		`Open Vouchers | ${label} on Telegram`,
		`Share and claim Dunnes vouchers in ${names[region]} with the independent Open Vouchers community.`,
		profile.routes.telegram,
		environment,
	);
	return {
		label,
		href,
		meta: href
			? [...meta, { "http-equiv": "refresh", content: `0;url=${href}` }]
			: meta,
	};
}
