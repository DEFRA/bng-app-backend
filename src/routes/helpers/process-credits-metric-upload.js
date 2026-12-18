/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/ProcessTrustedFile/helpers/process-credits-metric-upload.js
 * Changes in bng-service-migration: None
 * Changes when moved: takes request.logger in place of the Azure context
 */

import bngMetricService from '@defra/bng-metric-service'
import { blobStorageConnector } from '#/storage/azure-blob-storage-connector.js'
import processMetric from '#/common/process-metric.js'

export default async (logger, config) => {
  const {
    extractionConfiguration,
    validationConfiguration,
    extractMetricContent
  } = bngMetricService
  let metricData
  try {
    const response = await blobStorageConnector.downloadStreamIfExists(
      logger,
      config
    )
    if (response) {
      const streamData = response.readableStreamBody
      const metricExtractionConfig = {
        extractionConfiguration: {
          start: extractionConfiguration.startExtractionConfig,
          ...extractionConfiguration['v4.1']
        },
        validationConfiguration
      }
      metricData = await extractMetricContent(
        streamData,
        metricExtractionConfig
      )
    } else {
      throw new Error('Unable to retrieve blob for credits metric file')
    }
    return {
      metricData: processMetric(metricData)
    }
  } catch (err) {
    logger.error(err)
    throw err
  }
}
