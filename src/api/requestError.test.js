import { describe, expect, it } from 'vitest';
import { apiRequestError, ERROR_CODES } from './requestError';

describe('apiRequestError', () => {
  it('carries the server message as a sentence, the status and the error code', () => {
    const error = apiRequestError(409, {
      error: 'this number is a Leader or Admin of this band, so it signs in with a password on the Log in tab',
      code: 'password_sign_in',
    });
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('This number is a Leader or Admin of this band, so it signs in with a password on the Log in tab.');
    expect(error.status).toBe(409);
    expect(error.code).toBe(ERROR_CODES.passwordSignIn);
  });

  it('has an empty code when the server sends none', () => {
    const error = apiRequestError(401, { error: 'invalid team code' });
    expect(error.message).toBe('Invalid team code.');
    expect(error.code).toBe('');
  });

  it('falls back to a general message for a body without an error', () => {
    expect(apiRequestError(502, {}).message).toBe('Something went wrong on the server. Try again in a moment.');
    expect(apiRequestError(502, null).code).toBe('');
  });
});
