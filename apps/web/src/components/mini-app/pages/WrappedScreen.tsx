import { api } from "@open-voucher/backend/convex/_generated/api";
import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ArrowUpRight, Coffee } from "lucide-react";
import { useUserAuth } from "@/hooks/useUserAuth";
import { openDonateLink } from "@/lib/openDonateLink";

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
	return (
		<main className="@container m-auto w-full max-w-[440px] bg-[#faf6ed] font-bold font-sans text-zinc-900 leading-tight">
			<div className="grid min-h-dvh grid-cols-2 grid-rows-[auto_auto_1.4fr_1fr_auto_auto] gap-3 px-[6cqw] pt-[max(5cqw,env(safe-area-inset-top))] pb-[max(6cqw,env(safe-area-inset-bottom))] [@media(max-height:620px)]:py-2 [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:text-sm [@media(max-height:620px)]:[&>section]:gap-1 [@media(max-height:620px)]:[&>section]:py-2 [@media(max-height:700px)]:[&>section]:p-3">
				<header className="col-span-2 flex items-center justify-between">
					<span>🎟 Open Vouchers</span>
					<small className="font-mono text-xs tracking-wider">
						WRAPPED ’26
					</small>
				</header>
				<h1 className="wrap-anywhere col-span-2 my-2 font-extrabold text-[11.5cqw] leading-none tracking-tighter [@media(max-height:700px)]:my-0">
					Your year
					<br />
					in vouchers
				</h1>
				<section className="relative col-span-2 flex flex-col justify-between gap-2 overflow-hidden rounded-3xl bg-[#bcabff] p-[5cqw]">
					<span>Claim value in 2026</span>
					<b className="relative z-10 font-extrabold text-[17cqw] leading-none tracking-tighter">
						€{stats.value}
					</b>
					<img
						className="absolute -right-[6%] bottom-0 w-[42%] rotate-12"
						alt=""
						src="/wrapped/ticket.svg"
					/>
				</section>
				<section className="flex flex-col justify-between gap-2 rounded-3xl bg-[#ffb5d7] p-[5cqw]">
					Vouchers claimed
					<b className="font-extrabold text-[11.5cqw] leading-none tracking-tighter">
						{stats.claimed}
					</b>
				</section>
				<section className="flex flex-col justify-between gap-2 rounded-3xl bg-[#e2f675] p-[5cqw]">
					Vouchers shared
					<b className="font-extrabold text-[11.5cqw] leading-none tracking-tighter">
						{stats.shared}
					</b>
				</section>
				<section className="col-span-2 flex items-center justify-between gap-2 rounded-3xl bg-neutral-900 p-[5cqw] text-white">
					<span>
						Value you gave
						<br />
						other shoppers
					</span>
					<b className="font-extrabold text-[#ffb5d7] text-[9cqw] tracking-tighter">
						€{stats.sharedValue}
					</b>
				</section>
				<footer className="col-span-2 mt-2 grid gap-3 rounded-3xl bg-[#ffedaa] p-[5cqw] [@media(max-height:700px)]:mt-0 [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:p-3">
					<p className="text-pretty font-medium text-sm leading-snug">
						Donations help cover hosting, photo storage and automatic voucher
						scanning.
					</p>
					<button
						className="flex cursor-pointer items-center justify-between rounded-full bg-neutral-900 px-5 py-3 text-white transition-colors hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-neutral-900 focus-visible:outline-offset-4"
						type="button"
						onClick={openDonateLink}
					>
						<Coffee aria-hidden="true" size={20} />
						Buy me a coffee
						<ArrowUpRight aria-hidden="true" size={20} />
					</button>
				</footer>
			</div>
		</main>
	);
}
