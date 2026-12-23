import { type Infer, v } from "convex/values";
import { parse } from "convex-helpers/validators";
import type { Doc } from "../../convex/_generated/dataModel";
import type { QueryCtx } from "../../convex/_generated/server";
import { getMiniAppUrl } from "../telegram/keyboards";
import { resolveTelegramDeployment } from "../telegram/regional";
import type { audience } from "./broadcasts";

const start = Date.UTC(2026, 0, 1);
export const end = Date.UTC(2027, 0, 1) - 1;
export const button = "View my 2026 Wrapped";
export function appUrl() {
	const deployment = resolveTelegramDeployment();
	if (deployment.region !== "ie") throw new Error("Wrapped is only available in Ireland.");
	return `${getMiniAppUrl(deployment)}/wrapped`;
}

const fields = {
	claimed: v.number(),
	value: v.number(),
	shared: v.number(),
	sharedValue: v.number(),
};
export const wrappedStats = v.object(fields);
const wrappedPayload = v.object({ ...fields, cutoff: v.number() });

export function parseWrappedPayload(value: unknown) {
	const payload = parse(wrappedPayload, value);
	if (
		payload.cutoff < start ||
		payload.cutoff > end ||
		Object.values(payload).some((n) => !Number.isSafeInteger(n) || n < 0)
	) {
		throw new Error("Invalid Wrapped totals or cutoff");
	}
	return payload;
}

export function message({ claimed, value }: Infer<typeof wrappedStats>) {
	return `🎁 Your 2026 Open Vouchers Wrapped is here!\n\nYou claimed ${claimed} ${claimed === 1 ? "voucher" : "vouchers"} worth €${value} this year. See your year in vouchers and how much you shared with other shoppers.`;
}

export async function snapshot(
	ctx: QueryCtx,
	user: Doc<"users">,
	cutoff: number,
	mode: Infer<typeof audience>,
) {
	if (
		user.isBanned ||
		!user.telegramChatId ||
		!/^[1-9]\d*$/.test(user.telegramChatId)
	)
		return null;
	const stats = { claimed: 0, value: 0, shared: 0, sharedValue: 0 };
	const claims = ctx.db
		.query("vouchers")
		.withIndex("by_claimer_claimed_at", (q) =>
			q
				.eq("claimerId", user._id)
				.gte("claimedAt", start)
				.lte("claimedAt", cutoff),
		);
	for await (const voucher of claims) {
		if (voucher.status !== "claimed") continue;
		stats.claimed++;
		stats.value += Number(voucher.type);
	}
	if (mode === "all" && stats.claimed < 6) return null;
	const shares = ctx.db
		.query("vouchers")
		.withIndex("by_uploader_claimed", (q) =>
			q
				.eq("uploaderId", user._id)
				.gte("claimedAt", start)
				.lte("claimedAt", cutoff),
		);
	for await (const voucher of shares) {
		if (
			voucher.status !== "claimed" ||
			!voucher.claimerId ||
			voucher.claimerId === user._id
		)
			continue;
		stats.shared++;
		stats.sharedValue += Number(voucher.type);
	}
	return stats;
}

export async function prepareWrapped(
	ctx: QueryCtx,
	user: Doc<"users">,
	raw: unknown,
	mode: Infer<typeof audience>,
) {
	let payload: Infer<typeof wrappedPayload>;
	try {
		payload = parseWrappedPayload(raw);
	} catch {
		return { status: "failed" } as const;
	}
	const stats = await snapshot(ctx, user, payload.cutoff, mode);
	if (
		!stats ||
		stats.claimed !== payload.claimed ||
		stats.value !== payload.value ||
		stats.shared !== payload.shared ||
		stats.sharedValue !== payload.sharedValue
	)
		return { status: "skipped" } as const;
	return {
		status: "ready",
		content: { text: message(stats), button, url: appUrl() },
	} as const;
}
