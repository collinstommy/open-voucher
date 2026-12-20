export const REGIONS = ["ie", "ni"] as const;
export type Region = (typeof REGIONS)[number];

export const ENVIRONMENTS = ["development", "production"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export type CurrencyCode = "EUR" | "GBP";

export type RegionalProfile = {
	readonly region: Region;
	readonly currency: {
		readonly code: CurrencyCode;
		readonly symbol: "€" | "£";
	};
	readonly botHandles: Readonly<Record<Environment, string | null>>;
	readonly routes: {
		readonly miniApp: string;
		readonly telegram: string;
	};
};

export const IE_PROFILE = {
	region: "ie",
	currency: {
		code: "EUR",
		symbol: "€",
	},
	botHandles: {
		// Require an independently confirmed handle before IE dev registration.
		development: null,
		production: "DunnesVoucherBot",
	},
	routes: {
		miniApp: "/app",
		telegram: "/telegram",
	},
} as const satisfies RegionalProfile;

export const NI_PROFILE = {
	region: "ni",
	currency: {
		code: "GBP",
		symbol: "£",
	},
	botHandles: {
		development: "DunnesVoucherNIDevBot",
		production: "DunnesVoucherNIBot",
	},
	routes: {
		miniApp: "/ni/app",
		telegram: "/telegram/ni",
	},
} as const satisfies RegionalProfile;

export const REGIONAL_PROFILES: Readonly<Record<Region, RegionalProfile>> = {
	ie: IE_PROFILE,
	ni: NI_PROFILE,
};

export type DeploymentTarget = {
	readonly region: Region;
	readonly environment: Environment;
};

export type ResolvedDeployment = {
	readonly region: Region;
	readonly environment: Environment;
	readonly profile: RegionalProfile;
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
	input: {
		readonly region?: string | null;
		readonly environment?: string | null;
	} = {},
): ResolvedDeployment {
	const explicitRegion = optionalSetting(input.region);
	const region = parseRegion(explicitRegion);
	const environment = parseEnvironment(input.environment);

	if (region === "ni" && explicitRegion === undefined) {
		throw new Error('NI deployments require an explicit REGION="ni" setting.');
	}

	return {
		region,
		environment,
		profile: REGIONAL_PROFILES[region],
	};
}

export function formatMoney(profile: RegionalProfile, amount: number): string {
	if (!Number.isFinite(amount)) {
		throw new Error("Money amount must be a finite number.");
	}
	const locale = profile.currency.code === "EUR" ? "en-IE" : "en-GB";
	const fractionDigits = Number.isInteger(amount) ? 0 : 2;
	return new Intl.NumberFormat(locale, {
		style: "currency",
		currency: profile.currency.code,
		currencyDisplay: "narrowSymbol",
		minimumFractionDigits: fractionDigits,
		maximumFractionDigits: fractionDigits,
	}).format(amount);
}

export function getCurrentHour(date: Date = new Date()): number {
	const hour = new Intl.DateTimeFormat("en-GB", {
		timeZone: "Europe/London",
		hour: "numeric",
		hour12: false,
	}).format(date);
	return Number(hour);
}
