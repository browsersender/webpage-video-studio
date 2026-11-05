export class ProviderError extends Error {
  constructor(code, message, details = undefined, options = undefined) {
    super(message, options);
    this.name = 'ProviderError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function providerError(code, message, details) {
  return new ProviderError(code, message, details);
}

export function unknownOutcome(message, details) {
  return new ProviderError('UNKNOWN_OUTCOME', message, details);
}

export function aborted(signal, stage = 'provider operation') {
  if (signal?.aborted) throw new ProviderError('ABORTED', `${stage} was cancelled before it started.`);
}
