/**
 * 个人主页的网址，集中在这一处。
 * 账户与身份页（/me/account）归账户功能，不在这里。
 */

export const ME_PATHS = {
  /** 个人主页：待办和项目看板。 */
  home: '/me',
  /** 我的权益。随结算与分账（B12）建成。 */
  holdings: '/me/holdings'
} as const
