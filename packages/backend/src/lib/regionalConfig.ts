import { CLAIM_COSTS, UPLOAD_REWARDS } from "./constants";

// Shared regional configuration for web and backend.
// Public configuration only: bot tokens, API keys and other secrets stay in
// deployment environment configuration.

export const REGIONS = ["ie", "ni"] as const;
export type Region = (typeof REGIONS)[number];

export const ENVIRONMENTS = ["development", "production"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export type CurrencyCode = "EUR" | "GBP";

export type VoucherOffer = {
	readonly discount: number;
	readonly threshold: number;
};

export type CoinRules = {
	readonly uploadRewards: Readonly<typeof UPLOAD_REWARDS>;
	readonly claimCosts: Readonly<typeof CLAIM_COSTS>;
};

export type RegionalProfile = {
	readonly region: Region;
	readonly locale: string;
	readonly currency: {
		readonly code: CurrencyCode;
		readonly symbol: "€" | "£";
	};
	readonly offers: readonly VoucherOffer[];
	readonly botHandles: Readonly<Record<Environment, string | null>>;
	readonly routes: {
		readonly miniApp: string;
		readonly telegram: string;
	};
	readonly time: {
		readonly timeZone: string;
		readonly sameDayCutoffHour: number;
	};
	readonly coins: CoinRules;
};

// Coin amounts are counts, not money. Each deployment keeps its own balances.
const COIN_RULES: CoinRules = {
	uploadRewards: UPLOAD_REWARDS,
	claimCosts: CLAIM_COSTS,
};

export const IE_PROFILE = {
	region: "ie",
	locale: "en-IE",
	currency: {
		code: "EUR",
		symbol: "€",
	},
	offers: [
		{ discount: 5, threshold: 20 },
		{ discount: 5, threshold: 25 },
		{ discount: 10, threshold: 40 },
		{ discount: 10, threshold: 50 },
		{ discount: 20, threshold: 80 },
		{ discount: 20, threshold: 100 },
	],
	botHandles: {
		// Require an independently confirmed handle before IE dev registration.
		development: null,
		production: "DunnesVoucherBot",
	},
	routes: {
		miniApp: "/app",
		telegram: "/telegram",
	},
	time: {
		timeZone: "Europe/Dublin",
		sameDayCutoffHour: 21,
	},
	coins: COIN_RULES,
} as const satisfies RegionalProfile;

export const NI_PROFILE = {
	region: "ni",
	locale: "en-GB",
	currency: {
		code: "GBP",
		symbol: "£",
	},
	// Only £10 off £50 is confirmed by the supplied NI receipt.
	offers: [{ discount: 10, threshold: 50 }],
	botHandles: {
		development: "DunnesVoucherNIDevBot",
		production: "DunnesVoucherNIBot",
	},
	routes: {
		miniApp: "/ni/app",
		telegram: "/telegram/ni",
	},
	time: {
		timeZone: "Europe/London",
		sameDayCutoffHour: 21,
	},
	coins: COIN_RULES,
} as const satisfies RegionalProfile;

export const REGIONAL_PROFILES: Readonly<Record<Region, RegionalProfile>> = {
	ie: IE_PROFILE,
	ni: NI_PROFILE,
};

export type DeploymentTarget = {
	readonly region: Region;
	readonly environment: Environment;
};

export type ResolveDeploymentInput = {
	readonly region?: string | null;
	readonly environment?: string | null;
	readonly target?: DeploymentTarget;
};

export type ResolvedDeployment = {
	readonly region: Region;
	readonly environment: Environment;
	readonly profile: RegionalProfile;
	readonly botHandle: string | null;
	readonly miniAppPath: string;
	readonly telegramPath: string;
};

function optionalSetting(value: string | null | undefined): string | undefined {
	if (value === undefined || value === null) return undefined;
	const trimmed = value.trim();
	return trimmed === "" ? undefined : trimmed;
}

export function parseRegion(value: string | null | undefined): Region {
	const setting = optionalSetting(value);
	if (setting === undefined) return "ie";
	const normalized = setting.toLowerCase();
	if (normalized === "ie" || normalized === "ni") return normalized;
	throw new Error(`Unknown region "${setting}". Expected "ie" or "ni".`);
}

export function parseEnvironment(
	value: string | null | undefined,
): Environment {
	const setting = optionalSetting(value);
	if (setting === undefined) throw new Error("Missing deployment environment");
	switch (setting.toLowerCase()) {
		case "development":
		case "dev":
			return "development";
		case "production":
		case "prod":
			return "production";
		default:
			throw new Error(
				`Unknown environment "${setting}". Expected "development" or "production".`,
			);
	}
}

export function resolveDeployment(
	input: ResolveDeploymentInput = {},
): ResolvedDeployment {
	const explicitRegion = optionalSetting(input.region);
	const region = parseRegion(explicitRegion);
	const environment = parseEnvironment(input.environment ?? input.target?.environment);
	const { target } = input;

	if (target) {
		if (target.region === "ni" && explicitRegion === undefined) {
			throw new Error('NI deployments require an explicit REGION="ni" setting.');
		}
		if (region !== target.region) {
			throw new Error(
				`Region setting "${explicitRegion ?? "ie"}" does not match the ${target.region} deployment target.`,
			);
		}
		if (environment !== target.environment) {
			throw new Error(
				`Environment setting "${environment}" does not match the ${target.environment} deployment target.`,
			);
		}
	}

	const profile = REGIONAL_PROFILES[region];
	return {
		region,
		environment,
		profile,
		botHandle: profile.botHandles[environment],
		miniAppPath: profile.routes.miniApp,
		telegramPath: profile.routes.telegram,
	};
}

export function formatMoney(profile: RegionalProfile, amount: number): string {
	if (!Number.isFinite(amount)) {
		throw new Error("Money amount must be a finite number.");
	}
	const fractionDigits = Number.isInteger(amount) ? 0 : 2;
	return new Intl.NumberFormat(profile.locale, {
		style: "currency",
		currency: profile.currency.code,
		currencyDisplay: "narrowSymbol",
		minimumFractionDigits: fractionDigits,
		maximumFractionDigits: fractionDigits,
	}).format(amount);
}

export function isEligibleOffer(
	profile: RegionalProfile,
	offer: VoucherOffer,
): boolean {
	return profile.offers.some(
		(candidate) =>
			candidate.discount === offer.discount &&
			candidate.threshold === offer.threshold,
	);
}

export function getRegionalHour(
	profile: RegionalProfile,
	date: Date = new Date(),
): number {
	const hour = new Intl.DateTimeFormat(profile.locale, {
		timeZone: profile.time.timeZone,
		hour: "numeric",
		hour12: false,
	}).format(date);
	return Number(hour);
}
