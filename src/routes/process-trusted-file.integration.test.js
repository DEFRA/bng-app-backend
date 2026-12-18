/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/ProcessTrustedFile/__tests__/with-azurite.spec.js
 * New file in bng-service-migration: closing testing gap of
 *   ProcessTrustedFile, which had no tests against real storage: a real
 *   workbook read, extracted and returned, and a missing file
 * Changes when moved: Hapi's server.inject in place of the fake Azure context;
 *   the workbook is put into a container of its own once, with the test
 *   storage helper, not the storage connector; reads a copy of the 4.1
 *   workbook without its macros or personal data (see
 *   __mock-data__/README.md); a missing land file gets "Unable to retrieve
 *   blob", not the logging error; test in place of it
 */

import { readFile } from 'node:fs/promises'
import { createServer } from '#/server.js'
import {
  createTestContainer,
  putTestFile
} from '#/test-helpers/test-storage.js'

// The whole path, with nothing mocked: a real metric workbook is read from the
// Azurite started by scripts/integration-test.sh, extracted by the metric
// package, and returned. The data extracted from it is checked in full in
// process-trusted-file.test.js; these check the workbook is read from storage
// and extracted.
describe('Trusted file processing with Azurite', () => {
  const blobName = 'mock-session-id/metric-upload/metric-4.1.xlsx'
  let server
  let containerName

  beforeAll(async () => {
    server = await createServer()
    containerName = await createTestContainer()
    await putTestFile(
      containerName,
      blobName,
      await readFile('src/routes/__mock-data__/metric-4.1.xlsx')
    )
  })

  afterAll(async () => {
    await server.stop()
  })

  test.each([
    'metric-upload',
    'developer-metric-upload',
    'credits-metric-upload'
  ])(
    'Should return the metric data extracted from the file in storage for %s',
    async (uploadType) => {
      const res = await server.inject({
        method: 'POST',
        url: '/api/processtrustedfile',
        payload: { uploadType, blobName, containerName }
      })

      expect(res.statusCode).toEqual(200)
      const { metricData } = JSON.parse(res.payload)
      expect(metricData.startPage).toMatchObject({
        projectName: 'Gain Site 2 for Digital',
        planningAuthority: 'Example',
        cells: { version: 4.1 }
      })
      expect(metricData.validation).toEqual({
        isMetricWorkbook: true,
        isSupportedVersion: true,
        isOffsiteDataPresent: true,
        areOffsiteTotalsCorrect: true,
        isDraftVersion: false
      })
    }
  )

  // In BNG, the function passes its context to downloadStreamIfExists as the
  // logger. The context has no warn, so for a missing file the storage code
  // failed when it logged, and land got "logger.warn is not a function". The
  // route passes request.logger, so land gets "Unable to retrieve blob". The
  // webapp shows the same upload error for both.
  test('Should return an error message for a missing land metric file', async () => {
    const res = await server.inject({
      method: 'POST',
      url: '/api/processtrustedfile',
      payload: {
        uploadType: 'metric-upload',
        blobName: 'mock-session-id/metric-upload/missing.xlsx',
        containerName
      }
    })

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({
      errorMessage: 'Unable to retrieve blob'
    })
  })
})
