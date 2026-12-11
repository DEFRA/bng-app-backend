/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/connectors-lib/src/azure-blob-storage-connector.js
 * Changes in bng-service-migration: None
 * Changes when moved: only downloadStreamIfExists and getBlockBlobClient,
 *   the parts the backend uses; client fetched on each call, not on import
 */

import { getBlobServiceClient } from './azure-storage.js'

const downloadStreamIfExists = async (logger, config) => {
  const blockBlobClient = getBlockBlobClient(
    config.containerName,
    config.blobName
  )
  const blobExists = await blockBlobClient.exists()
  let returnValue

  if (blobExists) {
    returnValue = await blockBlobClient.download()
  } else {
    logger.warn('Blob does not exist')
  }
  return returnValue
}

const getBlockBlobClient = (containerName, blobName) => {
  const containerClient =
    getBlobServiceClient().getContainerClient(containerName)
  return containerClient.getBlockBlobClient(blobName)
}

export const blobStorageConnector = Object.freeze({
  downloadStreamIfExists
})
