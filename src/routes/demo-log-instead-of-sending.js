// New file, a demo stand-in for the Service Bus send in the Process* functions.

// DEMO: in place of sending the application to Natural England, log that it
// would have been sent. Only the queue name and reference are logged: the
// application itself has personal data. Replaced by publishing to SNS (POC
// plan, PR 10).
export const logInsteadOfSending = (logger, queueName, reference) => {
  logger.info(`DEMO: not sent ${reference} to ${queueName}`)
}
