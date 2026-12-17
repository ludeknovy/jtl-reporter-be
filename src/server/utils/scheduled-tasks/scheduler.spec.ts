import { AnalyticsEvent } from "../analytics/anyltics-event"
import { bree, startScheduler } from "./scheduler"

jest.mock("../../../db/db")
jest.mock("bree", () => {
    const Bree: any = jest.fn(() => ({ start: jest.fn() }))
    Bree.extend = jest.fn()
    return Bree
})

describe("startScheduler", () => {
    const originalIdentifier = process.env.ANALYTICS_IDENTIFIER

    afterEach(() => {
        jest.restoreAllMocks()
        if (originalIdentifier === undefined) {
            delete process.env.ANALYTICS_IDENTIFIER
            return
        }
        process.env.ANALYTICS_IDENTIFIER = originalIdentifier
    })

    it("should set the instance id before the jobs start", async () => {
        delete process.env.ANALYTICS_IDENTIFIER
        jest.spyOn(AnalyticsEvent, "getInstanceId").mockResolvedValueOnce("instance-id")
        let identifierAtStart: string
        jest.spyOn(bree, "start").mockImplementationOnce(() => {
            identifierAtStart = process.env.ANALYTICS_IDENTIFIER
            return Promise.resolve()
        })

        await startScheduler()

        expect(identifierAtStart).toEqual("instance-id")
    })
})
