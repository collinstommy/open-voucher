import { v } from "convex/values";
import {
	SIGNUP_BONUS_SETTING_KEY,
	getSignupBonusState,
	parseSignupBonusInput,
} from "../src/lib/signupBonus";
import { adminMutation, adminQuery } from "./adminGuards";
import {
	internalMutation,
	internalQuery,
	type MutationCtx,
	type QueryCtx,
} from "./_generated/server";

async function readSetting(ctx: QueryCtx, key: string) {
	const setting = await ctx.db
		.query("settings")
		.withIndex("by_key", (q) => q.eq("key", key))
		.first();
	return setting?.value;
}

async function upsertSetting(
	ctx: MutationCtx,
	key: string,
	value: string,
): Promise<void> {
	const existing = await ctx.db
		.query("settings")
		.withIndex("by_key", (q) => q.eq("key", key))
		.first();
	if (existing) {
		await ctx.db.patch(existing._id, { value });
	} else {
		await ctx.db.insert("settings", { key, value });
	}
}

export async function readSignupBonus(ctx: QueryCtx): Promise<number> {
	const value = await readSetting(ctx, SIGNUP_BONUS_SETTING_KEY);
	return getSignupBonusState(value).effectiveValue;
}

export async function readSignupBonusSettings(ctx: QueryCtx) {
	const value = await readSetting(ctx, SIGNUP_BONUS_SETTING_KEY);
	return getSignupBonusState(value);
}

export const getSignupBonus = internalQuery({
	args: {},
	returns: v.number(),
	handler: readSignupBonus,
});

export const getSignupBonusSettings = adminQuery({
	args: {},
	handler: (ctx) => readSignupBonusSettings(ctx),
});

export const setSignupBonus = adminMutation({
	args: {
		value: v.union(v.number(), v.string()),
	},
	handler: async (ctx, { value }) => {
		const bonus = parseSignupBonusInput(value);
		if (bonus === null) {
			throw new Error(
				"Signup bonus must be a whole, non-negative number of coins.",
			);
		}
		await upsertSetting(ctx, SIGNUP_BONUS_SETTING_KEY, String(bonus));
		return await readSignupBonusSettings(ctx);
	},
});

export const resetSignupBonus = adminMutation({
	args: {},
	handler: async (ctx) => {
		const existing = await ctx.db
			.query("settings")
			.withIndex("by_key", (q) => q.eq("key", SIGNUP_BONUS_SETTING_KEY))
			.collect();
		for (const setting of existing) {
			await ctx.db.delete(setting._id);
		}
		return await readSignupBonusSettings(ctx);
	},
});

export const getSetting = internalQuery({
	args: { key: v.string() },
	handler: (ctx, { key }) => readSetting(ctx, key),
});

export const setSetting = internalMutation({
	args: { key: v.string(), value: v.string() },
	handler: (ctx, { key, value }) => upsertSetting(ctx, key, value),
});

export const getHealthCheckData = internalQuery({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const session = await ctx.db
			.query("adminSessions")
			.withIndex("by_token", (q) => q.eq("token", token))
			.first();

		if (!session) {
			return { valid: false, error: "Invalid session" };
		}

		if (session.expiresAt < Date.now()) {
			return { valid: false, error: "Session expired" };
		}

		const now = Date.now();
		const vouchers = await ctx.db
			.query("vouchers")
			.withIndex("by_status_created", (q) => q.eq("status", "available"))
			.collect();

		const voucherCount = vouchers.filter(
			(v) => (v.expiryDate as number) > now,
		).length;

		return { valid: true, voucherCount };
	},
});
