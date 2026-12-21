import { db } from "../../../../db/db"
import { setInProgressItemToError } from "../../../queries/items"
import { ReportStatus } from "../../../queries/items.model"
import { itemErrorHandler } from "./item-error-handler"

jest.mock("../../../../db/db")

describe("itemErrorHandler", () => {

    beforeEach(() => {
        jest.resetAllMocks()
    })
    it("should try set the item to error state", async () => {
        (db.none as any).mockResolvedValueOnce(null)
        await itemErrorHandler("item_id", Error("Test Error"))
        expect(db.none).toHaveBeenCalledWith(setInProgressItemToError("item_id"))
    })

    it("should only change an item that is still in progress", () => {
        const query = setInProgressItemToError("item_id")
        expect(query.text).toContain("WHERE id = $1 AND report_status = $3")
        expect(query.values).toEqual(["item_id", ReportStatus.Error, ReportStatus.InProgress])
    })
})
