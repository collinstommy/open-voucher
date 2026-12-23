import { api } from "@open-voucher/backend/convex/_generated/api";
import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { useUserAuth } from "@/hooks/useUserAuth";
import { openDonateLink } from "@/lib/openDonateLink";
import "@/components/mini-app/wrapped.css";

export function WrappedScreen() {
	const { user } = useUserAuth();
	const stats = useQuery(api.wrapped.mine, user ? {} : "skip");
	if (!stats)
		return (
			<div className="m-auto p-6 text-center">
				<p>
					{stats === undefined
						? "Loading your year…"
						: "Your 2026 Wrapped isn’t available."}
				</p>
				<Link className="underline" to="/app">
					My account
				</Link>
			</div>
		);
	const name = user?.firstName?.trim();
	return (
		<main className="wrapped">
			<div className="snapshot">
				<header>
					<span>🎟 Open Vouchers</span>
					<small>WRAPPED ’26</small>
				</header>
				<h1>
					{name && name.length <= 14 ? `${name}’s` : "Your"} year
					<br />
					in vouchers.
				</h1>
				<section className="total">
					<span>Claim value in 2026</span>
					<b>€{stats.value}</b>
					<img alt="" src="/wrapped/ticket.svg" />
				</section>
				<section className="claimed">
					Vouchers claimed<b>{stats.claimed}</b>
				</section>
				<section className="shared">
					Vouchers shared<b>{stats.shared}</b>
				</section>
				<section className="given">
					<span>
						Value you gave
						<br />
						other shoppers
					</span>
					<b>€{stats.sharedValue}</b>
				</section>
				<button type="button" onClick={openDonateLink}>
					Buy me a coffee <span>↗</span>
				</button>
			</div>
		</main>
	);
}
