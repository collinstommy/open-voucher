import { v } from "convex/values";
import {
	assertSeedFixturesForRegion,
	getSeedBarcodes,
} from "../src/devTooling/seedFixtures";
import type { DevRegion } from "../src/devTooling/targets";
import { resolveRuntimeDeployment } from "../src/lib/deploymentConfig";
import type { RegionalProfile } from "../src/lib/regionalConfig";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";

function requireDevelopment(): {
	region: DevRegion;
	profile: RegionalProfile;
} {
	if (process.env.ENVIRONMENT !== "development") {
		throw new Error(
			"devSeed is only available in development. This operation is blocked in production.",
		);
	}
	const deployment = resolveRuntimeDeployment(process.env);
	if (deployment.environment !== "development") {
		throw new Error(
			"devSeed is only available in development. This operation is blocked in production.",
		);
	}
	return {
		region: deployment.region as DevRegion,
		profile: deployment.profile,
	};
}

const seedFixtureWithImage = v.object({
	id: v.string(),
	region: v.union(v.literal("ie"), v.literal("ni")),
	type: v.union(v.literal("5"), v.literal("10"), v.literal("20")),
	status: v.union(
		v.literal("available"),
		v.literal("claimed"),
		v.literal("expired"),
		v.literal("invalidated"),
	),
	currency: v.union(v.literal("EUR"), v.literal("GBP")),
	spend: v.number(),
	barcode: v.string(),
	expiryDaysFromNow: v.number(),
	createdDaysAgo: v.number(),
	imageBase64: v.string(),
});

type SeedDevFixtureResult = {
	userId: Id<"users">;
	chatId: string;
	inserted: Array<{ barcode: string; status: string; type: string }>;
	skipped: string[];
	uploaded: boolean;
};

// Each fixture is its own command so image base64 never has to share a Linux
// argv entry with other fixtures. Existing barcodes are skipped before any
// image upload, so reruns add no duplicate stock or orphaned storage.
export const seedDevFixture = internalAction({
	args: {
		chatId: v.optional(v.string()),
		fixture: seedFixtureWithImage,
	},
	handler: async (ctx, args): Promise<SeedDevFixtureResult> => {
		const { region } = requireDevelopment();
		const { imageBase64, ...spec } = args.fixture;
		assertSeedFixturesForRegion(region, [spec]);
		const voucherFields = {
			type: spec.type,
			status: spec.status,
			currency: spec.currency,
			spend: spec.spend,
			barcode: spec.barcode,
			expiryDaysFromNow: spec.expiryDaysFromNow,
			createdDaysAgo: spec.createdDaysAgo,
		};

		const existing = await ctx.runQuery(
			internal.devSeed.getExistingSeedImages,
			{ barcodes: [spec.barcode] },
		);
		const existingVoucher = existing[0];
		if (existingVoucher) {
			const summary = await ctx.runMutation(internal.devSeed.seedDevVouchers, {
				chatId: args.chatId,
				vouchers: [
					{
						...voucherFields,
						imageStorageId: existingVoucher.imageStorageId,
					},
				],
			});
			return { ...summary, uploaded: false };
		}

		const binary = atob(imageBase64);
		const png = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i++) {
			png[i] = binary.charCodeAt(i);
		}
		const imageStorageId = await ctx.storage.store(
			new Blob([png], { type: "image/png" }),
		);

		const summary = await ctx.runMutation(internal.devSeed.seedDevVouchers, {
			chatId: args.chatId,
			vouchers: [{ ...voucherFields, imageStorageId }],
		});
		return {
			...summary,
			uploaded: true,
		};
	},
});

export const clearSeedFixtures = internalAction({
	args: {
		barcodes: v.array(v.string()),
	},
	handler: async (
		ctx,
		{ barcodes },
	): Promise<{ deleted: string[]; missing: string[] }> => {
		const { region } = requireDevelopment();
		const allowed = new Set(getSeedBarcodes(region));
		for (const barcode of barcodes) {
			if (!allowed.has(barcode)) {
				throw new Error(
					`Seed barcode ${barcode} is not in the ${region} fixture list.`,
				);
			}
		}
		return await ctx.runMutation(internal.devSeed.clearSeedVouchers, {
			barcodes,
		});
	},
});
