import { Response } from "express"
import { db } from "../../../db/db"
import { logger } from "../../../logger"
import { updateItemStatus } from "../../queries/items"
import { ReportStatus } from "../../queries/items.model"
import { itemDataProcessing } from "./shared/item-data-processing"
import { queueItemProcessing } from "./shared/item-processing-queue"
import { StatusCode } from "../../utils/status-code"
import { itemErrorHandler } from "./shared/item-error-handler"
import { IGetUserAuthInfoRequest } from "../../middleware/request.model"

const isItemInProgress = async (itemId: string): Promise<boolean> => {
  const { reportStatus } = await db
    .one("SELECT report_status as \"reportStatus\" FROM jtl.items WHERE id = $1", [itemId])
  return reportStatus === ReportStatus.InProgress
}

export const stopItemAsyncController = async (req: IGetUserAuthInfoRequest, res: Response) => {
  const { projectName, scenarioName, itemId } = req.params
  const { status } = req.body
  res.status(StatusCode.Ok).send()

  logger.info(`Stopping async item: ${itemId}`)
  try {
    if (!await isItemInProgress(itemId)) {
      logger.info(`Item: ${itemId} was already processed`)
      return
    }
    await queueItemProcessing(async () => {
      // A concurrent stop request can queue a second job for the same item. Check the status
      // again, so that a job queued before the previous job finished does not process the item twice.
      if (!await isItemInProgress(itemId)) {
        logger.info(`Item: ${itemId} was processed while queued, skipping`)
        return
      }
      await itemDataProcessing({ itemId, projectName, scenarioName })
      if (status) {
        await db.none(updateItemStatus(itemId, status))
      }
    })
  } catch(e) {
    logger.error(`Processing of item ${itemId} failed ${e}`)
    await itemErrorHandler(itemId, e)
  }
}
