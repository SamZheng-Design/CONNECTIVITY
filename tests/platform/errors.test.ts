import { describe, expect, it } from 'vitest'
import {
  AppError,
  ERROR_STATUS,
  forbiddenError,
  internalError,
  notFoundError,
  toErrorBody
} from '../../src/platform/errors'

describe('AppError', () => {
  it('每个错误代码都对应一个 HTTP 状态码', () => {
    for (const [code, status] of Object.entries(ERROR_STATUS)) {
      const error = new AppError(code as keyof typeof ERROR_STATUS, '发生了什么', '下一步')
      expect(error.status).toBe(status)
      expect(error.code).toBe(code)
    }
  })

  it('是 Error 的子类，带有说明、下一步和原始错误', () => {
    const cause = new Error('底层原因')
    const error = new AppError('internal', '发生了什么', '下一步怎么办', cause)
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('AppError')
    expect(error.message).toBe('发生了什么')
    expect(error.nextStep).toBe('下一步怎么办')
    expect(error.cause).toBe(cause)
  })
})

describe('toErrorBody', () => {
  it('输出统一的结构：代码、说明、下一步、请求编号', () => {
    const body = toErrorBody(new AppError('not_found', '没有找到', '回首页'), 'request-1')
    expect(body).toEqual({
      error: { code: 'not_found', message: '没有找到', nextStep: '回首页', requestId: 'request-1' }
    })
  })

  it('不把原始错误带给调用方', () => {
    const body = toErrorBody(internalError(new Error('数据库密码是 123456')), 'request-2')
    expect(JSON.stringify(body)).not.toContain('123456')
  })
})

describe('预设的错误', () => {
  it('notFoundError 是 404，并告诉用户下一步', () => {
    const error = notFoundError()
    expect(error.code).toBe('not_found')
    expect(error.status).toBe(404)
    expect(error.message.length).toBeGreaterThan(0)
    expect(error.nextStep.length).toBeGreaterThan(0)
  })

  it('forbiddenError 是 403，说明和下一步都用调用方给的原话', () => {
    const error = forbiddenError('不能切换到这个身份。', '你只能切换到自己的身份。')
    expect(error).toBeInstanceOf(AppError)
    expect(error.code).toBe('forbidden')
    expect(error.status).toBe(403)
    expect(error.message).toBe('不能切换到这个身份。')
    expect(error.nextStep).toBe('你只能切换到自己的身份。')
    expect(error.cause).toBeUndefined()
  })

  it('三种错误的状态码各不相同', () => {
    const statuses = Object.values(ERROR_STATUS)
    expect(new Set(statuses).size).toBe(statuses.length)
    expect(ERROR_STATUS).toEqual({ forbidden: 403, not_found: 404, internal: 500 })
  })

  it('internalError 是 500，保留原始错误供日志使用，但对外的说明里不含原始错误的文字', () => {
    const cause = new Error('SQLITE_CONSTRAINT: secret')
    const error = internalError(cause)
    expect(error.code).toBe('internal')
    expect(error.status).toBe(500)
    expect(error.cause).toBe(cause)
    expect(error.message).not.toContain('SQLITE')
    expect(error.nextStep).not.toContain('SQLITE')
  })
})
