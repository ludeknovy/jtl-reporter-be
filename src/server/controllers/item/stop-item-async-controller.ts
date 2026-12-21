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

// A deleted item has no row, so it is not in progress.
const isItemInProgress = async (itemId: string): Promise<boolean> => {
  const item = await db
    .oneOrNone("SELECT report_status as \"reportStatus\" FROM jtl.items WHERE id = $1", [itemId])
  return item?.reportStatus === ReportStatus.InProgress
}

const handleProcessingError = async (itemId: string, error: Error) => {
  logger.error(`Processing of item ${itemId} failed ${error}`)
  await itemErrorHandler(itemId, error)
}

export const stopItemAsyncController = async (req: IGetUserAuthInfoRequest, res: Response) => {
  const { projectName, scenarioName, itemId } = req.params
  const { status } = req.body
  res.status(StatusCode.Ok).send()

  logger.info(`Stopping async item: ${itemId}`)
  try {
    if (!await isItemInProgress(itemId)) {
      logger.info(`Item: ${itemId} is not in progress, it was already processed or deleted`)
      return
    }
    await queueItemProcessing(async () => {
      // The error handling stays inside the queued job. The queue starts the next job
      // only after the item is set to error, so that job cannot read a stale in_progress status.
      try {
        // A concurrent stop request can queue a second job for the same item. Check the status
        // again, so that a job queued before the previous job finished does not process the item twice.
        if (!await isItemInProgress(itemId)) {
          logger.info(`Item: ${itemId} was processed or deleted while queued, skipping`)
          return
        }
        await itemDataProcessing({ itemId, projectName, scenarioName })
        if (status) {
          await db.none(updateItemStatus(itemId, status))
        }
      } catch(e) {
        await handleProcessingError(itemId, e)
      }
    })
  } catch(e) {
    await handleProcessingError(itemId, e)
  }
}
