import { SIGNUP_BONUS } from "./constants";

export const SIGNUP_BONUS_SETTING_KEY = "signup-bonus";

export type SignupBonusSource = "default" | "override";

export type SignupBonusState = {
	readonly key: typeof SIGNUP_BONUS_SETTING_KEY;
	readonly defaultValue: number;
	readonly overrideValue: number | null;
	readonly effectiveValue: number;
	readonly source: SignupBonusSource;
};

export function parseSignupBonusInput(value: unknown): number | null {
	if (typeof value === "number") {
		return Number.isSafeInteger(value) && value >= 0 ? value : null;
	}
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	if (!/^\d+$/.test(trimmed)) return null;
	const parsed = Number(trimmed);
	return Number.isSafeInteger(parsed) ? parsed : null;
}

export function getSignupBonusState(
	rawSetting: string | undefined,
): SignupBonusState {
	const overrideValue = parseSignupBonusInput(rawSetting ?? "");
	if (overrideValue === null) {
		return {
			key: SIGNUP_BONUS_SETTING_KEY,
			defaultValue: SIGNUP_BONUS,
			overrideValue: null,
			effectiveValue: SIGNUP_BONUS,
			source: "default",
		};
	}
	return {
		key: SIGNUP_BONUS_SETTING_KEY,
		defaultValue: SIGNUP_BONUS,
		overrideValue,
		effectiveValue: overrideValue,
		source: "override",
	};
}
