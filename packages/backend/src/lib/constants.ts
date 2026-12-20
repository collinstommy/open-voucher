// Coin rewards for uploading vouchers (by type)
export const UPLOAD_REWARDS: Record<string, number> = {
	"5": 15,
	"10": 10,
	"20": 5,
};

// Coin costs for claiming vouchers (by type)
export const CLAIM_COSTS: Record<string, number> = {
	"5": 15,
	"10": 10,
	"20": 5,
};

// Signup bonus
export const SIGNUP_BONUS = 10;

// Coin limits
export const MIN_COINS = 0;

// Valid voucher types
export const VOUCHER_TYPES = ["5", "10", "20"] as const;
export type VoucherType = (typeof VOUCHER_TYPES)[number];

// Offers accepted in every region. Only the currency differs.
export const VOUCHER_OFFERS = [
	{ discount: 5, threshold: 20 },
	{ discount: 5, threshold: 25 },
	{ discount: 10, threshold: 40 },
	{ discount: 10, threshold: 50 },
	{ discount: 20, threshold: 80 },
	{ discount: 20, threshold: 100 },
] as const;

// Same-day voucher cutoff, shared by both regions (Ireland and the UK have
// the same GMT/BST clock rules).
export const SAME_DAY_CUTOFF_HOUR = 21;
