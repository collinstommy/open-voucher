import { v } from "convex/values";
import { parse } from "convex-helpers/validators";

export const wrappedCampaign = {
	key: "wrapped-2026",
	name: "Wrapped 2026",
	type: "wrapped",
};

export const wrappedPayload = v.object({
	claimed: v.number(),
	value: v.number(),
	shared: v.number(),
	sharedValue: v.number(),
	cutoff: v.number(),
});

export function parseWrappedPayload(value: unknown) {
	const payload = parse(wrappedPayload, value);
	if (Object.values(payload).some((n) => !Number.isSafeInteger(n) || n < 0)) {
		throw new Error("Invalid Wrapped totals or cutoff");
	}
	return payload;
}
