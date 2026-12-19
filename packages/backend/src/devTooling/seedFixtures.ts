import { isEligibleOffer, REGIONAL_PROFILES } from "../lib/regionalConfig";
import type { DevRegion } from "./targets";

export type SeedFixtureType = "5" | "10" | "20";
export type SeedFixtureStatus =
	| "available"
	| "claimed"
	| "expired"
	| "invalidated";

export type SeedFixtureSpec = {
	readonly id: string;
	readonly region: DevRegion;
	readonly type: SeedFixtureType;
	readonly status: SeedFixtureStatus;
	readonly currency: "EUR" | "GBP";
	readonly spend: number;
	readonly barcode: string;
	readonly expiryDaysFromNow: number;
	readonly createdDaysAgo: number;
};

// Fixed, region-prefixed barcodes make seeded rows easy to identify in the
// dev dashboard and prevent an IE fixture from ever seeding an NI deployment.
const IE_SEED_FIXTURES: readonly SeedFixtureSpec[] = [
	{
		id: "ie-dev-available-5",
		region: "ie",
		type: "5",
		status: "available",
		currency: "EUR",
		spend: 20,
		barcode: "2707169469301",
		expiryDaysFromNow: 5,
		createdDaysAgo: 1,
	},
	{
		id: "ie-dev-available-10",
		region: "ie",
		type: "10",
		status: "available",
		currency: "EUR",
		spend: 50,
		barcode: "2707169469302",
		expiryDaysFromNow: 12,
		createdDaysAgo: 0,
	},
	{
		id: "ie-dev-available-20",
		region: "ie",
		type: "20",
		status: "available",
		currency: "EUR",
		spend: 100,
		barcode: "2707169469303",
		expiryDaysFromNow: 26,
		createdDaysAgo: 3,
	},
	{
		id: "ie-dev-available-5-short",
		region: "ie",
		type: "5",
		status: "available",
		currency: "EUR",
		spend: 20,
		barcode: "2707169469304",
		expiryDaysFromNow: 2,
		createdDaysAgo: 2,
	},
	{
		id: "ie-dev-claimed-10",
		region: "ie",
		type: "10",
		status: "claimed",
		currency: "EUR",
		spend: 50,
		barcode: "2707169469305",
		expiryDaysFromNow: 6,
		createdDaysAgo: 4,
	},
	{
		id: "ie-dev-expired-10",
		region: "ie",
		type: "10",
		status: "expired",
		currency: "EUR",
		spend: 50,
		barcode: "2707169469306",
		expiryDaysFromNow: -5,
		createdDaysAgo: 40,
	},
	{
		id: "ie-dev-invalidated-5",
		region: "ie",
		type: "5",
		status: "invalidated",
		currency: "EUR",
		spend: 20,
		barcode: "2707169469307",
		expiryDaysFromNow: 9,
		createdDaysAgo: 8,
	},
];

// Only the confirmed NI offer exists: £10 off £50. Every fixture is sterling
// and uses the NI barcode block so reruns are identifiable and repeatable.
const NI_SEED_FIXTURES: readonly SeedFixtureSpec[] = [
	{
		id: "ni-dev-available-10-a",
		region: "ni",
		type: "10",
		status: "available",
		currency: "GBP",
		spend: 50,
		barcode: "2707999000001",
		expiryDaysFromNow: 5,
		createdDaysAgo: 1,
	},
	{
		id: "ni-dev-available-10-b",
		region: "ni",
		type: "10",
		status: "available",
		currency: "GBP",
		spend: 50,
		barcode: "2707999000002",
		expiryDaysFromNow: 12,
		createdDaysAgo: 0,
	},
	{
		id: "ni-dev-claimed-10",
		region: "ni",
		type: "10",
		status: "claimed",
		currency: "GBP",
		spend: 50,
		barcode: "2707999000003",
		expiryDaysFromNow: 6,
		createdDaysAgo: 4,
	},
	{
		id: "ni-dev-expired-10",
		region: "ni",
		type: "10",
		status: "expired",
		currency: "GBP",
		spend: 50,
		barcode: "2707999000004",
		expiryDaysFromNow: -5,
		createdDaysAgo: 40,
	},
	{
		id: "ni-dev-invalidated-10",
		region: "ni",
		type: "10",
		status: "invalidated",
		currency: "GBP",
		spend: 50,
		barcode: "2707999000005",
		expiryDaysFromNow: 9,
		createdDaysAgo: 8,
	},
];

const FIXTURES_BY_REGION: Readonly<
	Record<DevRegion, readonly SeedFixtureSpec[]>
> = {
	ie: IE_SEED_FIXTURES,
	ni: NI_SEED_FIXTURES,
};

export function getSeedFixtures(region: DevRegion): readonly SeedFixtureSpec[] {
	return FIXTURES_BY_REGION[region];
}

export function getSeedBarcodes(region: DevRegion): string[] {
	return getSeedFixtures(region).map((fixture) => fixture.barcode);
}

export type SeedVoucherFields = {
	readonly barcode: string;
	readonly type: SeedFixtureType;
	readonly currency: "EUR" | "GBP";
	readonly spend: number;
};

export function assertSeedVoucherFieldsForRegion(
	region: DevRegion,
	fields: SeedVoucherFields,
	label = fields.barcode,
): void {
	const profile = REGIONAL_PROFILES[region];
	const expectedBarcodes = new Set(getSeedBarcodes(region));
	if (!expectedBarcodes.has(fields.barcode)) {
		throw new Error(
			`Seed barcode ${fields.barcode} is not in the ${region} fixture list.`,
		);
	}
	if (fields.currency !== profile.currency.code) {
		throw new Error(
			`Seed fixture ${label} uses ${fields.currency} on the ${region} deployment (${profile.currency.code} required).`,
		);
	}
	const offer = {
		discount: Number(fields.type),
		threshold: fields.spend,
	};
	if (!isEligibleOffer(profile, offer)) {
		throw new Error(
			`Seed fixture ${label} offer ${fields.type} off ${fields.spend} is not eligible in ${region}.`,
		);
	}
}

export function assertSeedFixturesForRegion(
	region: DevRegion,
	fixtures: readonly SeedFixtureSpec[],
): void {
	const seen = new Set<string>();
	for (const fixture of fixtures) {
		if (fixture.region !== region) {
			throw new Error(
				`Seed fixture ${fixture.id} belongs to ${fixture.region}, not ${region}.`,
			);
		}
		if (seen.has(fixture.barcode)) {
			throw new Error(`Duplicate seed barcode ${fixture.barcode}.`);
		}
		seen.add(fixture.barcode);
		assertSeedVoucherFieldsForRegion(region, fixture, fixture.id);
	}
}
