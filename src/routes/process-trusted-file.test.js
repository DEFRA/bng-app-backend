/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/ProcessTrustedFile/__tests__/index.spec.js
 * Changes in bng-service-migration: tests are async and use
 *   isolateModulesAsync instead of done; removed spaces from the end of test
 *   names; renamed test helpers to start with expect; replaced the tests,
 *   which only checked for a 200 and some body from a 4.0 workbook the
 *   function doesn't read, with tests of each response the webapp can get,
 *   including for files that can't be read or are missing; added a test for a
 *   request with no body
 * Changes when moved: Hapi's server.inject in place of the fake Azure context;
 *   checks each response is sent as text; the 400 bodies are parsed, as the
 *   route returns them as strings; reads a copy of the 4.1 workbook without
 *   its macros or personal data (see __mock-data__/README.md); test in place
 *   of it; tests that an upload type naming another file, or something every
 *   object has, gets a 400; the test with no body expects a 500, not an error
 */

import fs from 'fs'
import { Readable } from 'stream'
import { createServer } from '#/server.js'
import { blobStorageConnector } from '#/storage/azure-blob-storage-connector.js'

jest.mock('#/storage/azure-blob-storage-connector.js')

const METRIC_FILE_PATH = 'src/routes/__mock-data__/metric-4.1.xlsx'

// An unreadable or missing file is handled differently by upload type: land
// gets a 200 with an error message, while developer and credits get a 400
// labelled UNKNOWN-UPLOAD-TYPE.
describe('Trusted file processing', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
  })

  afterAll(async () => {
    await server.stop()
  })

  const request = {
    blobName: 'mock-session-id/metric-upload/mock-metric.xlsm',
    containerName: 'customer-uploads'
  }

  const postProcessTrustedFile = (payload) =>
    server.inject({ method: 'POST', url: '/api/processtrustedfile', payload })

  const mockDownload = (contents) =>
    blobStorageConnector.downloadStreamIfExists.mockResolvedValue({
      readableStreamBody: Readable.from([contents])
    })

  test.each([
    'metric-upload',
    'developer-metric-upload',
    'credits-metric-upload'
  ])('Should return the extracted metric data for %s', async (uploadType) => {
    mockDownload(fs.readFileSync(METRIC_FILE_PATH))

    const res = await postProcessTrustedFile({ ...request, uploadType })

    expect(res.statusCode).toEqual(200)
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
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
    expect(metricData.d1[0]).toMatchObject({
      'Broad habitat': 'Cropland',
      'Habitat type': 'Cereal crops',
      'Area (hectares)': 1,
      'Habitat reference Number': 'H1'
    })
    // The number of rows read from each sheet
    expect({
      d1: metricData.d1.length,
      d2: metricData.d2.length,
      d3: metricData.d3.length,
      e1: metricData.e1.length,
      e2: metricData.e2.length,
      e3: metricData.e3.length,
      f1: metricData.f1.length,
      f2: metricData.f2.length,
      f3: metricData.f3.length,
      habitatOffSiteGainSiteSummary:
        metricData.habitatOffSiteGainSiteSummary.length,
      hedgeOffSiteGainSiteSummary:
        metricData.hedgeOffSiteGainSiteSummary.length,
      waterCourseOffSiteGainSiteSummary:
        metricData.waterCourseOffSiteGainSiteSummary.length
    }).toEqual({
      d1: 6,
      d2: 4,
      d3: 3,
      e1: 2,
      e2: 2,
      e3: 2,
      f1: 2,
      f2: 1,
      f3: 2,
      habitatOffSiteGainSiteSummary: 4,
      hedgeOffSiteGainSiteSummary: 2,
      waterCourseOffSiteGainSiteSummary: 1
    })
    expect(blobStorageConnector.downloadStreamIfExists).toHaveBeenCalledWith(
      expect.anything(),
      { ...request, uploadType }
    )
  })

  test('Should return a 400 for an unknown upload type, without reading storage', async () => {
    const res = await postProcessTrustedFile({
      ...request,
      uploadType: 'unknown-upload-type'
    })

    expect(res.statusCode).toEqual(400)
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(JSON.parse(res.payload)).toEqual({
      code: 'UNKNOWN-UPLOAD-TYPE',
      uploadType: 'unknown-upload-type'
    })
    expect(blobStorageConnector.downloadStreamIfExists).not.toHaveBeenCalled()
  })

  // Security checks, not real upload types. BNG built the path of the module
  // to run from the upload type (`./helpers/process-${uploadType}.js`), so
  // `../../../../common/process-metric` climbed out of helpers/, loaded
  // src/common/process-metric.js and returned a 200. The route now looks the
  // upload type up in a fixed list. `constructor` checks that list is a Map:
  // a plain object would find the constructor every object has, and call it.
  test.each(['../../../../common/process-metric', 'constructor'])(
    'Should return a 400 for the upload type %s, without reading storage',
    async (uploadType) => {
      const res = await postProcessTrustedFile({ ...request, uploadType })

      expect(res.statusCode).toEqual(400)
      expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
      expect(JSON.parse(res.payload)).toEqual({
        code: 'UNKNOWN-UPLOAD-TYPE',
        uploadType
      })
      expect(blobStorageConnector.downloadStreamIfExists).not.toHaveBeenCalled()
    }
  )

  // Records today's behaviour: a request with no body is the caller's mistake,
  // so it should get a 400. It gets a 500 because the payload is null, so
  // reading its upload type throws before the route's error handling starts
  test('Should return a 500 for a request with no body', async () => {
    const res = await postProcessTrustedFile()

    expect(res.statusCode).toEqual(500)
  })

  describe('For a land metric', () => {
    test('Should return a 200 with an error message for an unreadable file', async () => {
      mockDownload(Buffer.from('not a workbook'))

      const res = await postProcessTrustedFile({
        ...request,
        uploadType: 'metric-upload'
      })

      expect(res.statusCode).toEqual(200)
      expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
      expect(JSON.parse(res.payload)).toEqual({
        errorMessage: 'Workbook is not a valid metric'
      })
    })

    test('Should return a 200 with an error message for a missing file', async () => {
      blobStorageConnector.downloadStreamIfExists.mockResolvedValue(undefined)

      const res = await postProcessTrustedFile({
        ...request,
        uploadType: 'metric-upload'
      })

      expect(res.statusCode).toEqual(200)
      expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
      expect(JSON.parse(res.payload)).toEqual({
        errorMessage: 'Unable to retrieve blob'
      })
    })
  })

  // Records today's behaviour: developer and credits answer an unreadable or
  // missing file with a 400 labelled UNKNOWN-UPLOAD-TYPE, though the upload
  // type is known, and the webapp leaves the file in storage. Land answers
  // with a 200 and an error message, and the webapp deletes the file
  describe.each(['developer-metric-upload', 'credits-metric-upload'])(
    'For %s',
    (uploadType) => {
      const unknownUploadType = {
        code: 'UNKNOWN-UPLOAD-TYPE',
        uploadType
      }

      test('Should return a 400 labelled UNKNOWN-UPLOAD-TYPE for an unreadable file', async () => {
        mockDownload(Buffer.from('not a workbook'))

        const res = await postProcessTrustedFile({ ...request, uploadType })

        expect(res.statusCode).toEqual(400)
        expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
        expect(JSON.parse(res.payload)).toEqual(unknownUploadType)
      })

      test('Should return a 400 labelled UNKNOWN-UPLOAD-TYPE for a missing file', async () => {
        blobStorageConnector.downloadStreamIfExists.mockResolvedValue(undefined)

        const res = await postProcessTrustedFile({ ...request, uploadType })

        expect(res.statusCode).toEqual(400)
        expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
        expect(JSON.parse(res.payload)).toEqual(unknownUploadType)
      })
    }
  )
})
