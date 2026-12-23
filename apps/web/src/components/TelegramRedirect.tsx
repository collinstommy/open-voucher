import { telegramPage, websiteEnvironment } from "@/lib/publicWebsite";
import type { Region } from "@open-voucher/backend/src/lib/regionalConfig";

export function telegramRedirect(region: Region) {
	const { meta, href, label } = telegramPage(region, websiteEnvironment);
	return {
		head: () => ({ meta }),
		component: function TelegramRedirect() {
			return (
				<main className="min-h-screen bg-white text-[#11295d] text-center px-6 py-24 font-sans">
					<h1 className="font-serif text-3xl font-bold mb-6">
						Open Vouchers · {label}
					</h1>
					{href ? (
						<>
							<p>Opening Telegram…</p>
							<a
								className="inline-block bg-[#124bcd] text-white rounded-xl px-5 py-3 mt-4 font-bold"
								href={href}
							>
								Open {label} in Telegram
							</a>
						</>
					) : (
						<p>The development bot for {label} isn’t configured yet.</p>
					)}
					<p className="mt-8">
						<a href="/" className="underline">
							Back to Open Vouchers
						</a>
					</p>
				</main>
			);
		},
	};
}
