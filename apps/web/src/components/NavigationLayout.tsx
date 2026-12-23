import { Link, useRouterState } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { useEffect, useState } from "react";
import { EnvironmentDropdown } from "@/components/EnvironmentDropdown";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminTarget } from "@/hooks/useAdminTarget";
import { cn } from "@/lib/utils";
import { getRegionDisplayName } from "@/lib/miniAppContent";

const NAV_SECTIONS = [
	{
		section: "Overview",
		items: [
			{
				label: "Home",
				exact: true,
				ieTo: "/admin",
				niTo: "/ni/admin",
			},
			{
				label: "Analytics",
				ieTo: "/admin/analytics",
				niTo: "/ni/admin/analytics",
			},
			{
				label: "Broadcasts",
				ieTo: "/admin/broadcasts",
			},
		],
	},
	{
		section: "Operations",
		items: [
			{
				label: "Vouchers",
				ieTo: "/admin/vouchers",
				niTo: "/ni/admin/vouchers",
			},
			{
				label: "Failed Uploads",
				ieTo: "/admin/failed-uploads",
				niTo: "/ni/admin/failed-uploads",
			},
		],
	},
	{
		section: "Users & Safety",
		items: [
			{
				label: "Users",
				ieTo: "/admin/users",
				niTo: "/ni/admin/users",
			},
			{
				label: "Banned",
				ieTo: "/admin/banned",
				niTo: "/ni/admin/banned",
			},
			{
				label: "Feedback",
				ieTo: "/admin/feedback",
				niTo: "/ni/admin/feedback",
			},
		],
	},
	{
		section: "System",
		items: [
			{
				label: "Health Check",
				ieTo: "/admin/health-check",
				niTo: "/ni/admin/health-check",
			},
			{
				label: "Evals",
				ieTo: "/admin/evals",
				niTo: "/ni/admin/evals",
			},
			{
				label: "Checks",
				ieTo: "/admin/checks",
				niTo: "/ni/admin/checks",
				retailerOnly: true,
			},
			{
				label: "Settings",
				ieTo: "/admin/settings",
				niTo: "/ni/admin/settings",
			},
		],
	},
] as const;

type NavItem = (typeof NAV_SECTIONS)[number]["items"][number];

function itemPaths(item: NavItem): readonly string[] {
	return "niTo" in item ? [item.ieTo, item.niTo] : [item.ieTo];
}

function itemTo(item: NavItem, region: "ie" | "ni") {
	return region === "ni" && "niTo" in item ? item.niTo : item.ieTo;
}

function isItemActive(pathname: string, item: NavItem) {
	if ("exact" in item && item.exact) {
		return itemPaths(item).includes(pathname);
	}
	return itemPaths(item).some(
		(path) => pathname === path || pathname.startsWith(`${path}/`),
	);
}

function crumbFor(pathname: string) {
	if (
		(pathname.startsWith("/admin/users/") && pathname !== "/admin/users") ||
		(pathname.startsWith("/ni/admin/users/") && pathname !== "/ni/admin/users")
	) {
		return { section: "Users & Safety", page: "User detail" };
	}
	for (const group of NAV_SECTIONS) {
		const item = group.items.find((entry) => isItemActive(pathname, entry));
		if (item) {
			return { section: group.section, page: item.label };
		}
	}
	return { section: "Overview", page: "Home" };
}

function deploymentLabel(deployment: "dev" | "prod") {
	return deployment === "dev" ? "Development" : "Production";
}

export function NavigationLayout({ children }: { children: React.ReactNode }) {
	const { isValid, logout } = useAdminAuth();
	const { target, profile, capabilities } = useAdminTarget();
	const [mobileOpen, setMobileOpen] = useState(false);
	const [isDesktop, setIsDesktop] = useState(true);
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const crumb = crumbFor(pathname);
	const deployment = target.environment === "development" ? "dev" : "prod";
	const regionLabel = getRegionDisplayName(target.region);
	const currencySymbol = profile.currency.symbol;
	const targetLabel = `${regionLabel} (${currencySymbol}) · ${deploymentLabel(deployment)}`;
	const visibleSections = NAV_SECTIONS.map((group) => ({
		...group,
		items: group.items.filter(
			(item) =>
				(target.region === "ie" || "niTo" in item) &&
				(!("retailerOnly" in item) || capabilities.retailerChecks),
		),
	})).filter((group) => group.items.length > 0);

	const handleLogout = async () => {
		await logout();
		window.location.reload();
	};

	useEffect(() => {
		if (pathname) setMobileOpen(false);
	}, [pathname]);

	useEffect(() => {
		const media = window.matchMedia("(min-width: 981px)");
		const update = () => setIsDesktop(media.matches);
		update();
		media.addEventListener("change", update);
		return () => media.removeEventListener("change", update);
	}, []);

	useEffect(() => {
		document.body.style.overflow = mobileOpen && !isDesktop ? "hidden" : "";
		return () => {
			document.body.style.overflow = "";
		};
	}, [mobileOpen, isDesktop]);

	if (!isValid) {
		return null;
	}

	const closeMobile = () => setMobileOpen(false);
	const sidebarHidden = !isDesktop && !mobileOpen;

	return (
		<div className="admin-shell">
			<div className="shell">
				{mobileOpen && !isDesktop && (
					<button
						type="button"
						className="scrim"
						onClick={closeMobile}
						aria-label="Close navigation"
					/>
				)}

				<aside
					aria-label="Admin navigation"
					aria-hidden={sidebarHidden}
					inert={sidebarHidden}
					className={cn("rail", mobileOpen && "open")}
				>
					<div className="brand">
						<div className="brand-mark" aria-hidden="true">
							V
						</div>
						<div>
							<div className="brand-name">Voucher Admin</div>
							<div className="brand-env">{targetLabel}</div>
						</div>
					</div>

					<nav aria-label="Primary" className="rail-nav">
						{visibleSections.map((group) => (
							<div key={group.section} className="nav-group">
								<div className="nav-label">{group.section}</div>
								{group.items.map((item) => {
									const active = isItemActive(pathname, item);
									return (
										<Link
											key={item.label}
											to={itemTo(item, target.region)}
											onClick={closeMobile}
											activeOptions={
												"exact" in item && item.exact
													? { exact: true }
													: undefined
											}
											aria-current={active ? "page" : undefined}
											className="nav-item"
										>
											{item.label}
										</Link>
									);
								})}
							</div>
						))}
					</nav>

					<div className="rail-foot">
						<EnvironmentDropdown />
						<button
							type="button"
							className="btn btn-quiet"
							onClick={handleLogout}
						>
							Log out
						</button>
					</div>
				</aside>

				<div className="main">
					<header className="topbar">
						<button
							type="button"
							className="btn menu-btn"
							onClick={() => setMobileOpen(true)}
							aria-label="Open navigation"
						>
							<Menu className="size-4" />
							Menu
						</button>
						<div className="crumb">
							<span className="crumb-section">{crumb.section}</span>
							<span className="crumb-page">{crumb.page}</span>
						</div>
						<div className="topbar-right">
							<span className="pill" title={targetLabel}>
								<span
									className={cn("dot", deployment === "dev" && "dot-dev")}
								/>
								{targetLabel}
							</span>
							<button type="button" className="link-btn" onClick={handleLogout}>
								Log out
							</button>
						</div>
					</header>
					<div className="page">{children}</div>
				</div>
			</div>
		</div>
	);
}
