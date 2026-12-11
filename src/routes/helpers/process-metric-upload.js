/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/ProcessTrustedFile/helpers/process-metric-upload.js
 * Changes in bng-service-migration: None
 * Changes when moved: takes request.logger in place of the Azure context
 */

import bngMetricService from '@defra/bng-metric-service'
import { blobStorageConnector } from '#/storage/azure-blob-storage-connector.js'
import processMetric from '#/common/process-metric.js'

export default async function (logger, config) {
  let metricData
  try {
    const response = await blobStorageConnector.downloadStreamIfExists(
      logger,
      config
    )
    if (response) {
      const documentStream = response.readableStreamBody
      const metricExtractionConfig = {
        extractionConfiguration: {
          start: bngMetricService.extractionConfiguration.startExtractionConfig,
          ...bngMetricService.extractionConfiguration['v4.1']
        },
        validationConfiguration: bngMetricService.validationConfiguration
      }
      metricData = await bngMetricService.extractMetricContent(
        documentStream,
        metricExtractionConfig
      )
    } else {
      throw new Error('Unable to retrieve blob')
    }

    return {
      metricData: processMetric(metricData)
    }
  } catch (err) {
    logger.error(err)
    return {
      errorMessage: err.message
    }
  }
}
