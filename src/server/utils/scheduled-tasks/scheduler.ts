import * as Bree from "bree"
import * as path from "node:path"
import { AnalyticsEvent } from "../analytics/anyltics-event"
// eslint-disable-next-line @typescript-eslint/no-var-requires
Bree.extend(require("@breejs/ts-worker"))


export const bree = new Bree({
    root: path.join(__dirname, "jobs"),
    defaultExtension: process.env.TS_NODE ? "ts" : "js",
    jobs: [{
        name: "analytics-report",
        interval: "every 6 hours",
    }],
})

export const startScheduler = async (): Promise<void> => {
    // Jobs run in worker threads, which get a copy of process.env when they start.
    process.env.ANALYTICS_IDENTIFIER = await AnalyticsEvent.getInstanceId()
    await bree.start()
}
