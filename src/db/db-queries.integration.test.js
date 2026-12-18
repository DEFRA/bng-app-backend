/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/Shared/__tests__/database.spec.js
 * New file in bng-service-migration: closing testing gap of the functions'
 *   database and its queries, which had no tests against a real database
 * Changes when moved: queries through the Postgres plugin's pool, not
 *   getDBConnection; scripts/integration-test.sh applies the schema, not the
 *   test, so the test data isn't deleted; removed the bng. schema prefix; left
 *   out the fn_is_point_in_england_27700 test, which is in
 *   postgres.integration.test.js; renamed the describe block; test and
 *   test.each in place of it and it.each; removed afterEach mock clean-up (the
 *   Jest config does it)
 */

import crypto, { randomUUID } from 'node:crypto'
import {
  startTestDatabaseServer,
  testDatabaseTimeout
} from '#/test-helpers/test-database.js'
import submissionStatuses from '#/common/application-statuses.js'
import {
  createApplicationReference,
  createCreditsAppReference,
  saveApplicationSession,
  deleteApplicationSession,
  getApplicationCountByContactIdAndOrganisationId,
  getApplicationSessionByReferenceContactIdAndApplicationType,
  getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType,
  isPointInEngland,
  insertApplicationStatus,
  getApplicationStatus,
  updateProjectName,
  applicationStatuses
} from './db-queries.js'

// Runs against the test database started by scripts/integration-test.sh, with
// the changelog and boundary data applied. Rows are committed and left in
// place: each test makes its own data with random contact IDs and references,
// and only reads back what it made, so tests don't see each other's rows. The
// database is removed after each run.
describe('Database queries against a database', () => {
  let server
  let db

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    // The pool routes get as request.pg
    db = server.pg
  }, testDatabaseTimeout)

  afterAll(async () => {
    await server.stop()
  })

  const newRegistration = async (contactId, organisationId = null) => {
    const result = await createApplicationReference(db, [
      contactId,
      'Registration',
      organisationId
    ])
    return result.rows[0].application_reference
  }

  describe('createApplicationReference', () => {
    test('stores and returns a new registration reference', async () => {
      const contactId = randomUUID()
      const organisationId = randomUUID()

      const reference = await newRegistration(contactId, organisationId)

      expect(reference).toMatch(/^BNGREG-[0-9A-Z]{5}-A[0-9A-Z]{4}$/)
      const stored = await db.query(
        'SELECT contact_id, application_type, organisation_id FROM application_reference WHERE application_reference = $1',
        [reference]
      )
      expect(stored.rows).toEqual([
        {
          contact_id: contactId,
          application_type: 'Registration',
          organisation_id: organisationId
        }
      ])
    })

    // The SaveApplicationSession route passes on any application type it's
    // sent. Its route test mocks this refusal; this checks it
    test("refuses an application type the database doesn't know", async () => {
      await expect(
        createApplicationReference(db, [randomUUID(), 'Unknown', null])
      ).rejects.toMatchObject({ code: '22P02' })
    })
  })

  describe('createCreditsAppReference', () => {
    test('stores and returns a new credits reference', async () => {
      const result = await createCreditsAppReference(db, [
        randomUUID(),
        'CreditsPurchase',
        null
      ])

      expect(result.rows).toEqual([
        {
          application_reference: expect.stringMatching(
            /^BNGCRD-[0-9A-Z]{5}-A[0-9A-Z]{4}$/
          )
        }
      ])
    })

    // The credits purchase route passes no contact ID when the request has no
    // reference (it reads applicant.contactId, where the webapp sends
    // applicant.id). Its route test mocks this refusal; this checks it
    test('refuses a reference with no contact ID', async () => {
      await expect(
        createCreditsAppReference(db, [undefined, 'CreditsPurchase', undefined])
      ).rejects.toMatchObject({ code: '23502', column: 'contact_id' })
    })
  })

  // Two random references can be the same, so both functions try again, with
  // new random characters, when the reference they made is already taken
  describe('when the reference is already taken', () => {
    test.each([
      {
        name: 'createApplicationReference',
        createReference: createApplicationReference,
        prefix: 'BNGREG',
        applicationType: 'Registration'
      },
      {
        name: 'createCreditsAppReference',
        createReference: createCreditsAppReference,
        prefix: 'BNGCRD',
        applicationType: 'CreditsPurchase'
      }
    ])(
      '$name tries again with a new reference',
      async ({ createReference, prefix, applicationType }) => {
        const takenReference = `${prefix}-00000-A0000`
        const otherContactId = randomUUID()
        await db.query(
          'INSERT INTO application_reference (application_reference, contact_id, application_type) VALUES ($1, $2, $3)',
          [takenReference, otherContactId, applicationType]
        )
        // Each reference has 9 random characters: all '0' on the first try,
        // then all '1'
        const randomInt = jest.spyOn(crypto, 'randomInt')
        for (let i = 0; i < 9; i++) {
          randomInt.mockReturnValueOnce(0)
        }
        randomInt.mockReturnValue(1)
        const contactId = randomUUID()

        const result = await createReference(db, [
          contactId,
          applicationType,
          null
        ])

        const newReference = `${prefix}-11111-A1111`
        expect(result.rows).toEqual([{ application_reference: newReference }])
        const stored = await db.query(
          'SELECT application_reference, contact_id FROM application_reference WHERE application_reference = ANY($1) ORDER BY application_reference',
          [[takenReference, newReference]]
        )
        expect(stored.rows).toEqual([
          { application_reference: takenReference, contact_id: otherContactId },
          { application_reference: newReference, contact_id: contactId }
        ])
      }
    )
  })

  describe('saveApplicationSession', () => {
    test('stores a new session', async () => {
      const contactId = randomUUID()
      const reference = await newRegistration(contactId)

      const result = await saveApplicationSession(db, [
        reference,
        JSON.stringify({ step: 1 })
      ])

      expect(result.rows).toEqual([
        { application_session_id: expect.any(String) }
      ])
      const session =
        await getApplicationSessionByReferenceContactIdAndApplicationType(db, [
          reference,
          contactId,
          'Registration'
        ])
      expect(session.rows).toEqual([{ application_session: { step: 1 } }])
    })

    test('replaces the session already saved for the reference', async () => {
      const contactId = randomUUID()
      const reference = await newRegistration(contactId)
      const first = await saveApplicationSession(db, [
        reference,
        JSON.stringify({ step: 1 })
      ])

      const second = await saveApplicationSession(db, [
        reference,
        JSON.stringify({ step: 2 })
      ])

      expect(second.rows).toEqual(first.rows)
      const session =
        await getApplicationSessionByReferenceContactIdAndApplicationType(db, [
          reference,
          contactId,
          'Registration'
        ])
      expect(session.rows).toEqual([{ application_session: { step: 2 } }])
    })
  })

  describe('getApplicationSessionByReferenceContactIdAndApplicationType', () => {
    test('returns nothing for another contact or application type', async () => {
      const contactId = randomUUID()
      const reference = await newRegistration(contactId)
      await saveApplicationSession(db, [reference, JSON.stringify({})])

      const otherContact =
        await getApplicationSessionByReferenceContactIdAndApplicationType(db, [
          reference,
          randomUUID(),
          'Registration'
        ])
      const otherType =
        await getApplicationSessionByReferenceContactIdAndApplicationType(db, [
          reference,
          contactId,
          'Allocation'
        ])

      expect(otherContact.rows).toEqual([])
      expect(otherType.rows).toEqual([])
    })
  })

  describe('deleteApplicationSession', () => {
    test('deletes the session for the reference', async () => {
      const contactId = randomUUID()
      const reference = await newRegistration(contactId)
      await saveApplicationSession(db, [reference, JSON.stringify({})])

      const result = await deleteApplicationSession(db, [reference])

      expect(result.rowCount).toBe(1)
      const session =
        await getApplicationSessionByReferenceContactIdAndApplicationType(db, [
          reference,
          contactId,
          'Registration'
        ])
      expect(session.rows).toEqual([])
    })
  })

  describe('getApplicationCountByContactIdAndOrganisationId', () => {
    test('counts the applications for a contact and organisation', async () => {
      const contactId = randomUUID()
      const organisationId = randomUUID()
      await newRegistration(contactId, organisationId)
      await newRegistration(contactId, organisationId)
      await newRegistration(contactId)

      const result = await getApplicationCountByContactIdAndOrganisationId(db, [
        contactId,
        organisationId
      ])

      // COUNT is a bigint, which pg returns as a string
      expect(result.rows).toEqual([
        { contact_id: contactId, application_count: '2' }
      ])
    })

    test('counts the applications with no organisation when none is given', async () => {
      const contactId = randomUUID()
      await newRegistration(contactId)
      await newRegistration(contactId, randomUUID())

      const result = await getApplicationCountByContactIdAndOrganisationId(db, [
        contactId,
        null
      ])

      expect(result.rows).toEqual([
        { contact_id: contactId, application_count: '1' }
      ])
    })

    test('returns nothing for a contact with no applications', async () => {
      const result = await getApplicationCountByContactIdAndOrganisationId(db, [
        randomUUID(),
        null
      ])

      expect(result.rows).toEqual([])
    })
  })

  describe('getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType', () => {
    test('lists in progress applications, then submitted ones', async () => {
      const contactId = randomUUID()
      const inProgress = await newRegistration(contactId)
      await updateProjectName(db, [inProgress, 'Project in progress'])
      await saveApplicationSession(db, [inProgress, JSON.stringify({})])
      const received = await newRegistration(contactId)
      await insertApplicationStatus(db, [
        received,
        submissionStatuses.submitted
      ])
      // Another organisation's application, and another type, are left out.
      // Each has a saved session and a status, so the joins in both halves
      // of the query keep them, and only the filters can leave them out.
      const otherOrganisation = await newRegistration(contactId, randomUUID())
      const creditsResult = await createCreditsAppReference(db, [
        contactId,
        'CreditsPurchase',
        null
      ])
      const credits = creditsResult.rows[0].application_reference
      for (const reference of [otherOrganisation, credits]) {
        await saveApplicationSession(db, [reference, JSON.stringify({})])
        await insertApplicationStatus(db, [
          reference,
          submissionStatuses.submitted
        ])
      }

      const result =
        await getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType(
          db,
          [contactId, null, 'Registration']
        )

      expect(result.rows).toEqual([
        {
          application_reference: inProgress,
          project_name: 'Project in progress',
          date_modified: expect.any(Date),
          application_status: applicationStatuses.inProgress
        },
        {
          application_reference: received,
          project_name: null,
          date_modified: expect.any(Date),
          application_status: applicationStatuses.received
        }
      ])
    })
  })

  describe('insertApplicationStatus and getApplicationStatus', () => {
    test('stores a status and reads it back', async () => {
      const reference = await newRegistration(randomUUID())

      await insertApplicationStatus(db, [
        reference,
        submissionStatuses.submitted
      ])
      const result = await getApplicationStatus(db, [reference])

      expect(result.rows).toEqual([
        { application_status: submissionStatuses.submitted }
      ])
    })

    test('getApplicationStatus returns nothing for a reference with no status', async () => {
      const reference = await newRegistration(randomUUID())

      const result = await getApplicationStatus(db, [reference])

      expect(result.rows).toEqual([])
    })
  })

  describe('updateProjectName', () => {
    test('changes the project name only when it is different', async () => {
      const reference = await newRegistration(randomUUID())

      const changed = await updateProjectName(db, [reference, 'My project'])
      const unchanged = await updateProjectName(db, [reference, 'My project'])

      expect(changed.rowCount).toBe(1)
      expect(unchanged.rowCount).toBe(0)
      const stored = await db.query(
        'SELECT project_name FROM application_reference WHERE application_reference = $1',
        [reference]
      )
      expect(stored.rows).toEqual([{ project_name: 'My project' }])
    })
  })

  describe('isPointInEngland', () => {
    // The column name is what the IsPointInEngland function reads
    test.each([
      {
        place: 'Westminster',
        easting: 530000,
        northing: 179500,
        expected: true
      },
      { place: 'Edinburgh', easting: 325900, northing: 673500, expected: false }
    ])(
      'gives $expected for $place',
      async ({ easting, northing, expected }) => {
        const result = await isPointInEngland(db, [easting, northing])

        expect(result.rows).toEqual([
          { fn_is_point_in_england_27700: expected }
        ])
      }
    )
  })
})
