import { convexTest as baseConvexTest } from "convex-test";
import { afterEach, vi } from "vitest";

const cleanups: Array<() => Promise<void>> = [];

/**
 * Fixture wrapper around convex-test that drains scheduled work before the
 * next test replaces convex-test's global database. Tests that intentionally
 * exercise scheduled functions still flush them explicitly; any leftover
 * pending job is canceled so its timer cannot leak into another test.
 */
export const convexTest: typeof baseConvexTest = (schema, modules) => {
	const t = baseConvexTest(schema, modules);
	cleanups.push(async () => {
		await t.run(async (ctx) => {
			const jobs = await ctx.db.system.query("_scheduled_functions").collect();
			for (const job of jobs) {
				if (job.state.kind === "pending") await ctx.scheduler.cancel(job._id);
			}
		});
		if (vi.isFakeTimers()) {
			vi.runAllTimers();
		} else {
			await new Promise((resolve) => setTimeout(resolve, 0));
		}
		await t.finishInProgressScheduledFunctions();
		if (!vi.isFakeTimers()) {
			await new Promise((resolve) => setTimeout(resolve, 0));
		}
	});
	return t;
};

afterEach(async () => {
	for (const cleanup of cleanups.splice(0)) await cleanup();
});
