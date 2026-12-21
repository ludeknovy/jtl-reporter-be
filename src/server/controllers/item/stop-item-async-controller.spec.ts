import { Response } from "express"
import { db } from "../../../db/db"
import { updateItemStatus } from "../../queries/items"
import { ReportStatus } from "../../queries/items.model"
import { itemDataProcessing } from "./shared/item-data-processing"
import { itemErrorHandler } from "./shared/item-error-handler"
import { stopItemAsyncController } from "./stop-item-async-controller"

jest.mock("../../../db/db", () => ({
    db: { oneOrNone: jest.fn(), none: jest.fn() },
}))
jest.mock("../../../logger")
jest.mock("../../queries/items")
jest.mock("./shared/item-data-processing")
jest.mock("./shared/item-error-handler")

// One status read before the job is queued and one inside the queued callback.
const STATUS_READS_PER_PROCESSED_STOP = 2

const makeRequest = (status?: string) => ({
    params: { projectName: "project", scenarioName: "scenario", itemId: "item-id" },
    body: status ? { status } : {},
})

const makeResponse = (): Response => {
    const response = {
        status: jest.fn().mockReturnThis(),
        send: jest.fn(),
    }
    return response as unknown as Response
}

const stopItem = (status?: string) => stopItemAsyncController(makeRequest(status) as any, makeResponse())

const mockReportStatuses = (...statuses: Array<ReportStatus | null>) => {
    statuses.forEach(reportStatus => (db.oneOrNone as jest.Mock)
        .mockResolvedValueOnce(reportStatus ? { reportStatus } : null))
}

const waitForNextMacrotask = () => new Promise(resolve => setImmediate(resolve))

describe("stopItemAsyncController", () => {
    beforeEach(() => {
        jest.resetAllMocks()
        ;(db.none as jest.Mock).mockResolvedValue(undefined)
        ;(updateItemStatus as jest.Mock).mockReturnValue("UPDATE_ITEM_STATUS")
        ;(itemDataProcessing as jest.Mock).mockResolvedValue(undefined)
    })

    it("processes an in-progress item and updates its status", async () => {
        mockReportStatuses(ReportStatus.InProgress, ReportStatus.InProgress)

        await stopItem("0")

        expect(itemDataProcessing).toHaveBeenCalledWith({
            itemId: "item-id", projectName: "project", scenarioName: "scenario",
        })
        expect(db.none).toHaveBeenCalledWith("UPDATE_ITEM_STATUS")
        expect(itemErrorHandler).not.toHaveBeenCalled()
    })

    it("does not queue processing when the item is already processed", async () => {
        mockReportStatuses(ReportStatus.Ready)

        await stopItem("0")

        expect(db.oneOrNone).toHaveBeenCalledTimes(1)
        expect(itemDataProcessing).not.toHaveBeenCalled()
        expect(db.none).not.toHaveBeenCalled()
    })

    it("skips a queued callback when the item left in-progress while it was queued", async () => {
        mockReportStatuses(ReportStatus.InProgress, ReportStatus.Ready)

        await stopItem("0")

        expect(db.oneOrNone).toHaveBeenCalledTimes(STATUS_READS_PER_PROCESSED_STOP)
        expect(itemDataProcessing).not.toHaveBeenCalled()
        expect(db.none).not.toHaveBeenCalled()
        expect(itemErrorHandler).not.toHaveBeenCalled()
    })

    it("processes the item only once for concurrent stop requests", async () => {
        let reportStatus = ReportStatus.InProgress
        ;(db.oneOrNone as jest.Mock).mockImplementation(() => Promise.resolve({ reportStatus }))
        ;(itemDataProcessing as jest.Mock).mockImplementation(() => {
            reportStatus = ReportStatus.Ready
            return Promise.resolve()
        })

        await Promise.all([stopItem("0"), stopItem("0")])

        expect(itemDataProcessing).toHaveBeenCalledTimes(1)
        expect(db.none).toHaveBeenCalledTimes(1)
        expect(itemErrorHandler).not.toHaveBeenCalled()
    })

    it("starts the next queued job only after a failed job set the item to error", async () => {
        let reportStatus = ReportStatus.InProgress
        ;(db.oneOrNone as jest.Mock).mockImplementation(() => Promise.resolve({ reportStatus }))
        ;(itemDataProcessing as jest.Mock).mockRejectedValue(new Error("processing failed"))
        ;(itemErrorHandler as jest.Mock).mockImplementation(async () => {
            // The status update in the error handler is a database call, so it takes time.
            await waitForNextMacrotask()
            reportStatus = ReportStatus.Error
        })

        await Promise.all([stopItem("0"), stopItem("0")])

        expect(itemDataProcessing).toHaveBeenCalledTimes(1)
        expect(itemErrorHandler).toHaveBeenCalledTimes(1)
    })

    it("skips a queued callback when the item was deleted while it was queued", async () => {
        mockReportStatuses(ReportStatus.InProgress, null)

        await stopItem("0")

        expect(itemDataProcessing).not.toHaveBeenCalled()
        expect(db.none).not.toHaveBeenCalled()
        expect(itemErrorHandler).not.toHaveBeenCalled()
    })

    it("does not queue processing when the item does not exist", async () => {
        mockReportStatuses(null)

        await stopItem("0")

        expect(itemDataProcessing).not.toHaveBeenCalled()
        expect(itemErrorHandler).not.toHaveBeenCalled()
    })

    it("passes a processing error to the item error handler", async () => {
        const error = new Error("processing failed")
        mockReportStatuses(ReportStatus.InProgress, ReportStatus.InProgress)
        ;(itemDataProcessing as jest.Mock).mockRejectedValue(error)

        await stopItem("0")

        expect(itemErrorHandler).toHaveBeenCalledWith("item-id", error)
        expect(db.none).not.toHaveBeenCalled()
    })
})
