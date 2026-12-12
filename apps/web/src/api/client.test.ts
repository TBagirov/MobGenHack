import { it, expect } from 'vitest'
import { message, RequestError } from './client'
it('показывает понятную причину и время ожидания', () => {
  expect(message(new RequestError('LIMIT', 12))).toContain('12')
  expect(message(new RequestError('GEN_TIMEOUT'))).toContain('сохранилась')
})
