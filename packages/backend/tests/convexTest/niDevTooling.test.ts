import { readFileSync } from "node:fs";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import {
	getSeedBarcodes,
	getSeedFixtures,
} from "../../src/devTooling/seedFixtures";
import { DEPLOYMENT_ENDPOINTS } from "../../src/lib/deploymentConfig";
import { REGIONS } from "../../src/lib/regionalConfig";
import { modules } from "../test.setup";
import { convexTest } from "./fixtures/convexTest";

afterEach(() => {
	vi.unstubAllEnvs();
});

test.each(REGIONS)("%s CLI selector matches the dev endpoint", (region) => {
	const file = new URL(`../../${region}.env`, import.meta.url);
	expect(readFileSync(file, "utf8").trim()).toBe(
		`CONVEX_DEPLOYMENT=dev:${DEPLOYMENT_ENDPOINTS[region].development.deploymentName}`,
	);
});

describe("dev seed fixtures", () => {
	test("seed fixtures are identifiable, region-correct and disjoint", () => {
		const ieFixtures = getSeedFixtures("ie");
		const niFixtures = getSeedFixtures("ni");
		expect(ieFixtures.every((fixture) => fixture.currency === "EUR")).toBe(
			true,
		);
		expect(
			niFixtures.every(
				(fixture) =>
					fixture.currency === "GBP" &&
					fixture.type === "10" &&
					fixture.spend === 50 &&
					fixture.barcode.startsWith("2707999"),
			),
		).toBe(true);
		const ieBarcodes = new Set(ieFixtures.map((fixture) => fixture.barcode));
		expect(niFixtures.some((fixture) => ieBarcodes.has(fixture.barcode))).toBe(
			false,
		);
		expect(new Set(niFixtures.map((fixture) => fixture.id)).size).toBe(
			niFixtures.length,
		);
	});

	test("NI seeded fixture twice adds no duplicate stock", async () => {
		vi.stubEnv("REGION", "ni");
		vi.stubEnv("ENVIRONMENT", "development");
		const t = convexTest(schema, modules);
		const fixtures = getSeedFixtures("ni");
		const barcodes = getSeedBarcodes("ni");

		type FixtureResult = {
			inserted: Array<{ barcode: string; status: string; type: string }>;
			skipped: string[];
			uploaded: boolean;
		};
		const firstResults: FixtureResult[] = [];
		for (const fixture of fixtures) {
			firstResults.push(
				(await t.action(internal.devSeedFixtures.seedDevFixture, {
					chatId: "ni-dev-seed-user",
					fixture: { ...fixture, imageBase64: "c2VlZA==" },
				})) as FixtureResult,
			);
		}
		expect(
			firstResults.flatMap((result) =>
				result.inserted.map((row) => row.barcode),
			),
		).toEqual(barcodes);
		expect(firstResults.every((result) => result.uploaded)).toBe(true);

		const secondResults: FixtureResult[] = [];
		for (const fixture of fixtures) {
			secondResults.push(
				(await t.action(internal.devSeedFixtures.seedDevFixture, {
					chatId: "ni-dev-seed-user",
					fixture: { ...fixture, imageBase64: "c2VlZA==" },
				})) as FixtureResult,
			);
		}
		expect(secondResults.flatMap((result) => result.inserted)).toEqual([]);
		expect(secondResults.flatMap((result) => result.skipped)).toEqual(barcodes);
		expect(secondResults.every((result) => !result.uploaded)).toBe(true);

		await t.run(async (ctx) => {
			const vouchers = await ctx.db.query("vouchers").collect();
			expect(vouchers).toHaveLength(fixtures.length);
			expect(vouchers.map((voucher) => voucher.barcodeNumber).sort()).toEqual(
				[...barcodes].sort(),
			);
			for (const voucher of vouchers) {
				expect(voucher).toMatchObject({
					type: "10",
					currency: "GBP",
					spend: 50,
				});
			}
		});

		const ieFixture = getSeedFixtures("ie")[0];
		expect(ieFixture).toBeDefined();
		await expect(
			t.action(internal.devSeedFixtures.seedDevFixture, {
				chatId: "ni-dev-seed-user",
				fixture: { ...ieFixture, imageBase64: "c2VlZA==" },
			}),
		).rejects.toThrow(/belongs to ie/);
		await t.run(async (ctx) => {
			expect(await ctx.db.query("vouchers").collect()).toHaveLength(
				fixtures.length,
			);
		});

		const firstBarcode = barcodes[0];
		expect(firstBarcode).toBeDefined();
		if (!firstBarcode) throw new Error("expected a first NI barcode");
		await t.action(internal.devSeedFixtures.clearSeedFixtures, {
			barcodes: [firstBarcode],
		});
		await t.run(async (ctx) => {
			expect(await ctx.db.query("vouchers").collect()).toHaveLength(
				fixtures.length - 1,
			);
		});
	});

	test("IE seeded fixture retains euro offers and is idempotent", async () => {
		vi.stubEnv("REGION", "ie");
		vi.stubEnv("ENVIRONMENT", "development");
		const t = convexTest(schema, modules);
		const fixtures = getSeedFixtures("ie");
		for (const fixture of fixtures) {
			await t.action(internal.devSeedFixtures.seedDevFixture, {
				chatId: "ie-dev-seed-user",
				fixture: { ...fixture, imageBase64: "c2VlZA==" },
			});
		}
		const secondResults = [];
		for (const fixture of fixtures) {
			secondResults.push(
				await t.action(internal.devSeedFixtures.seedDevFixture, {
					chatId: "ie-dev-seed-user",
					fixture: { ...fixture, imageBase64: "c2VlZA==" },
				}),
			);
		}
		expect(secondResults.flatMap((result) => result.inserted)).toEqual([]);
		expect(secondResults.every((result) => !result.uploaded)).toBe(true);
		await t.run(async (ctx) => {
			const vouchers = await ctx.db.query("vouchers").collect();
			expect(vouchers).toHaveLength(fixtures.length);
			expect(vouchers.every((voucher) => voucher.currency === "EUR")).toBe(
				true,
			);
		});
	});
});
