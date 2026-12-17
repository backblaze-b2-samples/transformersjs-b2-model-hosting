import { describe, expect, it } from 'vitest'
import { mapB2Error } from '../src/b2.js'
import { AccessDeniedError, B2Error, NotFoundError } from '../src/errors.js'

describe('mapB2Error', () => {
  it('turns a 403 into an access-denied error naming the prefix and the setup guide', () => {
    const err = mapB2Error({ status: 403, code: 'access_denied', message: 'raw B2 text' }, 'root/models/a/b/', 'list model files')
    expect(err).toBeInstanceOf(AccessDeniedError)
    expect(err.message).toContain('root/models/a/b/')
    expect(err.message).toContain('docs/setup-b2.md#if-it-does-not-work')
    expect(err.message).not.toContain('raw B2 text')
    expect(err.exitCode).toBe(3)
  })

  it('separates not-found from other failures', () => {
    expect(mapB2Error({ status: 404, code: 'not_found' }, 'p/', 'read')).toBeInstanceOf(NotFoundError)
    expect(mapB2Error({ status: 503, code: 'service_unavailable' }, 'p/', 'read')).toBeInstanceOf(B2Error)
  })
})
