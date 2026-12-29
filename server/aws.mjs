// AskSauce — small shared helpers for the AWS SDK adapters (Guardrails, Polly).
// Import-free (plain Node) so both adapters and tests can use it.

/** Region for Bedrock / Polly calls (Amplify injects BEDROCK_REGION). */
export function regionOf(env = {}) {
  return env.BEDROCK_REGION || env.AWS_REGION || env.POLLY_REGION || 'us-east-1'
}

/**
 * True when the process looks like it has an AWS credential source.
 *
 * The AWS SDK default provider chain can also read ~/.aws/credentials or an
 * EC2/ECS role, so this is only a fast, honest hint: without any of these the
 * adapter skips the network call and reports "not configured" (fail-closed)
 * instead of hanging on the instance metadata service. An injected client
 * (tests, custom providers) bypasses this check.
 */
export function hasAwsCredentialHints(env = {}) {
  return Boolean(
    env.AWS_ACCESS_KEY_ID ||
      env.AWS_PROFILE ||
      env.AWS_ROLE_ARN ||
      env.AWS_WEB_IDENTITY_TOKEN_FILE ||
      env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI ||
      env.AWS_CONTAINER_CREDENTIALS_FULL_URI ||
      env.AWS_LAMBDA_FUNCTION_NAME ||
      env.AWS_EXECUTION_ENV,
  )
}
