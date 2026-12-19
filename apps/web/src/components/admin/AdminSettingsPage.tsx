import { api } from "@open-voucher/backend/convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminTarget } from "@/hooks/useAdminTarget";
import { parseSignupBonusInput } from "@open-voucher/backend/src/lib/signupBonus";

export function AdminSettingsPage() {
	const { token } = useAdminAuth();
	const { target, targetKey } = useAdminTarget();
	const imageUrl = useQuery(
		api.adminFeedback.getSampleVoucherImageUrl,
		token ? { token } : "skip",
	);
	const bonusSettings = useQuery(
		api.settings.getSignupBonusSettings,
		token ? { token } : "skip",
	);
	const setSignupBonus = useMutation(api.settings.setSignupBonus);
	const resetSignupBonus = useMutation(api.settings.resetSignupBonus);
	const [bonusInput, setBonusInput] = useState("");
	const [bonusError, setBonusError] = useState<string | null>(null);
	const [bonusMessage, setBonusMessage] = useState<string | null>(null);
	const [pendingAction, setPendingAction] = useState<"save" | "reset" | null>(
		null,
	);

	useEffect(() => {
		setBonusInput("");
		setBonusError(null);
		setBonusMessage(null);
		setPendingAction(null);
	}, [targetKey]);

	const handleSaveBonus = async (event: React.FormEvent) => {
		event.preventDefault();
		setBonusError(null);
		setBonusMessage(null);
		if (!token) {
			setBonusError("Not signed in");
			return;
		}
		if (parseSignupBonusInput(bonusInput) === null) {
			setBonusError("Enter a whole number of coins, 0 or more.");
			return;
		}
		setPendingAction("save");
		try {
			const result = await setSignupBonus({
				token,
				value: bonusInput.trim(),
			});
			setBonusInput("");
			setBonusMessage(
				`Signup bonus set to ${result.effectiveValue} ${result.effectiveValue === 1 ? "coin" : "coins"}.`,
			);
		} catch (error) {
			setBonusError(
				error instanceof Error ? error.message : "Could not save signup bonus",
			);
		} finally {
			setPendingAction(null);
		}
	};

	const handleResetBonus = async () => {
		setBonusError(null);
		setBonusMessage(null);
		if (!token) {
			setBonusError("Not signed in");
			return;
		}
		setPendingAction("reset");
		try {
			const result = await resetSignupBonus({ token });
			setBonusMessage(
				`Signup bonus reset to the default of ${result.effectiveValue} ${result.effectiveValue === 1 ? "coin" : "coins"}.`,
			);
		} catch (error) {
			setBonusError(
				error instanceof Error ? error.message : "Could not reset signup bonus",
			);
		} finally {
			setPendingAction(null);
		}
	};

	const pending = pendingAction !== null;

	return (
		<div className="stack">
			<div className="masthead">
				<div>
					<h1 className="display">Settings</h1>
					<p className="lede">
						Regional settings for{" "}
						{target.region === "ni" ? "Northern Ireland" : "Ireland"}.
					</p>
				</div>
			</div>

			<section className="panel">
				<div className="panel-head">
					<h2>Signup bonus</h2>
					{bonusSettings && (
						<span className="note">
							{bonusSettings.source === "override"
								? "Override"
								: "Inherited default"}
						</span>
					)}
				</div>
				<div className="panel-body">
					{bonusSettings === undefined ? (
						<p className="muted">Loading...</p>
					) : (
						<div className="stack">
							<div className="stats">
								<div className="stat">
									<div className="k">Effective value</div>
									<div className="v num">
										{bonusSettings.effectiveValue}{" "}
										{bonusSettings.effectiveValue === 1 ? "coin" : "coins"}
									</div>
									<div className="n">
										{bonusSettings.source === "override"
											? `Custom override (default ${bonusSettings.defaultValue})`
											: `Inherited default (${bonusSettings.defaultValue})`}
									</div>
								</div>
							</div>
							<form onSubmit={handleSaveBonus}>
								<div className="composer">
									<div>
										<label htmlFor="signup-bonus" className="eyebrow">
											New bonus (coins)
										</label>
										<input
											id="signup-bonus"
											type="number"
											min={0}
											step={1}
											value={bonusInput}
											onChange={(event) => {
												setBonusInput(event.target.value);
												setBonusError(null);
												setBonusMessage(null);
											}}
											placeholder={String(bonusSettings.effectiveValue)}
											className="input"
											style={{ width: 180, marginTop: 6 }}
											disabled={pending || !token}
										/>
									</div>
									<button
										type="submit"
										className="btn btn-gold"
										disabled={
											pending ||
											!token ||
											parseSignupBonusInput(bonusInput) === null
										}
									>
										{pendingAction === "save" ? "Saving..." : "Save bonus"}
									</button>
									<button
										type="button"
										className="btn btn-quiet"
										onClick={handleResetBonus}
										disabled={
											pending || !token || bonusSettings.source !== "override"
										}
									>
										{pendingAction === "reset"
											? "Resetting..."
											: "Reset to default"}
									</button>
								</div>
							</form>
							<p className="note">
								Applies to new accounts only. Existing balances are unchanged.
							</p>
							{bonusError && <p className="warn">{bonusError}</p>}
							{bonusMessage && <p className="note">{bonusMessage}</p>}
						</div>
					)}
				</div>
			</section>

			<section className="panel">
				<div className="panel-head">
					<h2>Sample voucher image</h2>
				</div>
				<div className="panel-body">
					{imageUrl === undefined ? (
						<p className="muted">Loading...</p>
					) : imageUrl ? (
						<div className="sample">
							<img src={imageUrl} alt="Sample voucher" />
						</div>
					) : (
						<div className="empty">No sample voucher image set</div>
					)}
				</div>
			</section>
		</div>
	);
}
