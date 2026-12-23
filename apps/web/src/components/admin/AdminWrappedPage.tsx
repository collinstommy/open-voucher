import { api } from "@open-voucher/backend/convex/_generated/api";
import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { getDeployment } from "@/components/EnvironmentDropdown";
import { useAdminAuth } from "@/hooks/useAdminAuth";

type Preview = FunctionReturnType<typeof api.wrapped.dryRun>;

export function AdminWrappedPage() {
	const { token } = useAdminAuth();
	const convex = useConvex();
	const send = useMutation(api.wrapped.send);
	const deliveries = useQuery(
		api.wrapped.deliveries,
		token ? { token } : "skip",
	);
	const [mode, setMode] = useState<"individual" | "all">("individual");
	const [id, setId] = useState("");
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [confirmation, setConfirmation] = useState("");
	const [preview, setPreview] = useState<Preview>();
	const count = preview?.rows.length ?? 0;
	const phrase = `SEND ${count}`;

	function reset() {
		setPreview(undefined);
		setConfirmation("");
		setNotice("");
	}

	async function dryRun() {
		if (!token) return;
		reset();
		setBusy(true);
		try {
			const rows: Preview["rows"] = [];
			let page: Preview = await convex.query(api.wrapped.dryRun, {
				token,
				target: mode === "all" ? { mode, cursor: null } : { mode, id },
			});
			rows.push(...page.rows);
			while (page.cursor) {
				setNotice(`Checking eligibility… ${rows.length} matches so far.`);
				page = await convex.query(api.wrapped.dryRun, {
					token,
					target: { mode: "all", cursor: page.cursor },
					cutoff: page.cutoff,
				});
				rows.push(...page.rows);
			}
			if (new Set(rows.map((r) => r.recipient.chatId)).size !== rows.length)
				throw new Error(
					"Duplicate chat IDs found. Check the user records before sending.",
				);
			setPreview({ ...page, rows });
			setNotice(
				rows.length
					? "Dry run complete. No messages sent."
					: "No eligible recipients. Check bans, private chat IDs and previous deliveries.",
			);
		} catch (error) {
			setNotice(error instanceof Error ? error.message : "Dry run failed.");
		} finally {
			setBusy(false);
		}
	}

	async function fullSend() {
		if (!token || !preview || !count || confirmation !== phrase) return;
		setBusy(true);
		try {
			const queued = await send({
				token,
				mode,
				confirmation,
				url: preview.url,
				cutoff: preview.cutoff,
				recipients: preview.rows.map((row) => row.recipient),
			});
			reset();
			setNotice(
				`Queued ${queued} of ${count} messages. Check delivery progress below.`,
			);
		} catch (error) {
			setNotice(
				error instanceof Error ? error.message : "Could not queue messages.",
			);
			setConfirmation("");
		} finally {
			setBusy(false);
		}
	}
	const totals = new Map<string, number>();
	for (const row of deliveries ?? [])
		totals.set(row.status, (totals.get(row.status) ?? 0) + 1);
	return (
		<div className="stack">
			<div className="masthead">
				<div>
					<h1 className="display">Wrapped 2026</h1>
					<p className="lede">
						Preview and send personalised Telegram invitations.
					</p>
				</div>
				<div className="stamp">
					{getDeployment() === "dev" ? "Development" : "Production"}
				</div>
			</div>
			<section className="panel">
				<div className="panel-head">
					<h2>Recipients</h2>
				</div>
				<div className="panel-body stack">
					<div className="flex flex-wrap gap-3">
						{(["individual", "all"] as const).map((option) => (
							<button
								type="button"
								className={mode === option ? "btn btn-gold" : "btn"}
								key={option}
								disabled={busy}
								aria-pressed={mode === option}
								onClick={() => {
									reset();
									setMode(option);
								}}
							>
								{option === "all" ? "All eligible" : "Individual"}
							</button>
						))}
					</div>
					{mode === "individual" ? (
						<label className="grid gap-2">
							Telegram chat ID or user ID
							<input
								className="input"
								disabled={busy}
								value={id}
								onChange={(event) => {
									reset();
									setId(event.target.value);
								}}
							/>
							<span className="note">
								No claim minimum. A live individual send also counts as this
								user’s annual delivery.
							</span>
						</label>
					) : (
						<p>
							At least 6 vouchers still marked claimed since 1 January 2026.
							Reported and disputed vouchers are excluded.
						</p>
					)}
					<p className="muted">
						Private chats only. Banned accounts and previous deliveries are
						excluded. A new dry run includes failed and skipped recipients.
					</p>
					<div>
						<button
							type="button"
							className="btn"
							disabled={!token || busy || (mode === "individual" && !id.trim())}
							onClick={dryRun}
						>
							Dry run
						</button>
					</div>
					<output>{notice}</output>
				</div>
			</section>
			{preview && count > 0 && (
				<section className="panel">
					<div className="panel-head">
						<h2>
							Dry run · {count} {count === 1 ? "recipient" : "recipients"}
						</h2>
					</div>
					<div className="panel-body stack">
						<p className="note">
							Through {new Date(preview.cutoff).toLocaleString("en-IE")} ·
							Telegram button: {preview.button} → {preview.url}
						</p>
						<div className="max-h-96 overflow-auto">
							{preview.rows.map(({ recipient, name, text }) => (
								<article key={recipient.chatId} className="border-b py-3">
									<strong>
										{name} · {recipient.chatId}
									</strong>
									<p className="my-2 whitespace-pre-line">{text}</p>
									<p className="note">
										Snapshot: {recipient.stats.shared} shared · €
										{recipient.stats.sharedValue} given back
									</p>
								</article>
							))}
						</div>
						<label className="grid gap-2">
							Type {phrase} to send live on {getDeployment()}. The preview
							expires after 15 minutes.
							<input
								className="input"
								autoComplete="off"
								disabled={busy}
								value={confirmation}
								onChange={(event) => setConfirmation(event.target.value)}
							/>
						</label>
						<div>
							<button
								type="button"
								className="btn btn-danger"
								disabled={busy || confirmation !== phrase}
								onClick={fullSend}
							>
								Full send · {count}
							</button>
						</div>
					</div>
				</section>
			)}
			{deliveries && deliveries.length > 0 && (
				<section className="panel">
					<div className="panel-head">
						<h2>2026 deliveries</h2>
					</div>
					<div className="panel-body stack">
						<p>
							{Array.from(totals, ([status, n]) => `${n} ${status}`).join(
								" · ",
							)}
						</p>
						<p className="note">
							Skipped means eligibility or totals changed. Unknown means
							delivery could not be confirmed and will not be retried.
						</p>
						<details>
							<summary>Chat IDs and delivery status</summary>
							{deliveries.map((row) => (
								<p key={row.chatId}>
									{row.chatId} · {row.status}
								</p>
							))}
						</details>
					</div>
				</section>
			)}
		</div>
	);
}
