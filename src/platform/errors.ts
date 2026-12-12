/**
 * 全站统一的错误定义。
 *
 * 负责：定义错误代码、对应的 HTTP 状态码，以及返回给调用方的错误结构。
 * 不负责：决定错误以页面还是数据的形式返回（见 http.ts）。
 *
 * 新增一种错误时，只需在 ERROR_STATUS 里加一行。
 */

/** 错误代码与 HTTP 状态码的对应关系。 */
export const ERROR_STATUS = {
  forbidden: 403,
  not_found: 404,
  internal: 500
} as const

export type ErrorCode = keyof typeof ERROR_STATUS

/**
 * 业务代码主动抛出的错误。
 * message 和 nextStep 会直接展示给用户，所以要写成用户看得懂的话。
 */
export class AppError extends Error {
  /** 错误代码，供程序判断。 */
  readonly code: ErrorCode
  /** 建议用户接下来怎么做。 */
  readonly nextStep: string

  /**
   * @param code 错误代码
   * @param message 发生了什么
   * @param nextStep 用户接下来可以怎么做
   * @param cause 引发这个错误的原始错误，只进日志，不返回给用户
   */
  constructor(code: ErrorCode, message: string, nextStep: string, cause?: unknown) {
    super(message, { cause })
    this.name = 'AppError'
    this.code = code
    this.nextStep = nextStep
  }

  /** 这个错误对应的 HTTP 状态码。 */
  get status(): (typeof ERROR_STATUS)[ErrorCode] {
    return ERROR_STATUS[this.code]
  }
}

/** 接口返回的错误结构。所有接口的错误都是这一种形状。 */
export type ErrorBody = {
  error: {
    code: ErrorCode
    message: string
    nextStep: string
    requestId: string
  }
}

/** 把错误转换成接口返回的结构。 */
export function toErrorBody(error: AppError, requestId: string): ErrorBody {
  return {
    error: {
      code: error.code,
      message: error.message,
      nextStep: error.nextStep,
      requestId
    }
  }
}

/** 地址不存在，或者当前访问者无权知道它存在。 */
export function notFoundError(): AppError {
  return new AppError('not_found', '没有找到这个地址。', '请检查网址是否完整，或从首页重新进入。')
}

/**
 * 访问者是谁已经清楚，但这件事他不能做。
 * @param message 发生了什么
 * @param nextStep 他接下来可以怎么做
 */
export function forbiddenError(message: string, nextStep: string): AppError {
  return new AppError('forbidden', message, nextStep)
}

/** 程序自身出了问题。原始错误只进日志，不展示给用户。 */
export function internalError(cause: unknown): AppError {
  return new AppError(
    'internal',
    '系统出了点问题，这次操作没有完成。',
    '请稍后再试。如果反复出现，请把下面的请求编号发给我们。',
    cause
  )
}
