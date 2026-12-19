import type { RegionalProfile } from "./regionalConfig";

export type VoucherCurrency = "EUR" | "GBP";

/**
 * Vouchers belong to the deployment whose currency matches theirs.
 * Historical Irish vouchers predate recorded currency, so an absent
 * currency is only eligible on IE. Northern Ireland has no such history.
 */
export function isVoucherInDeploymentCurrency(
	voucher: { currency?: VoucherCurrency | null },
	profile: Pick<RegionalProfile, "region" | "currency">,
): boolean {
	if (profile.region === "ie") {
		return voucher.currency === undefined || voucher.currency === "EUR";
	}
	return voucher.currency === profile.currency.code;
}

/**
 * Whether the voucher's offer belongs to the deployment profile.
 * Historical Irish vouchers may omit spend, so IE keeps its existing rules.
 * NI has no legacy vouchers. Both amounts must match.
 */
export function isVoucherOfferEligibleForDeployment(
	voucher: { type?: string; spend?: number | null },
	profile: Pick<RegionalProfile, "region" | "offers">,
): boolean {
	if (profile.region === "ie") return true;
	const discount = Number(voucher.type);
	return profile.offers.some(
		(offer) => offer.discount === discount && offer.threshold === voucher.spend,
	);
}

export function isVoucherEligibleInDeployment(
	voucher: {
		currency?: VoucherCurrency | null;
		type?: string;
		spend?: number | null;
	},
	profile: Pick<RegionalProfile, "region" | "currency" | "offers">,
): boolean {
	return (
		isVoucherInDeploymentCurrency(voucher, profile) &&
		isVoucherOfferEligibleForDeployment(voucher, profile)
	);
}
