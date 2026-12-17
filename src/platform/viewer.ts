/**
 * “当前是谁在访问”的数据结构。
 *
 * 负责：定义登录之后每个请求都带着的那份身份信息的形状。
 * 不负责：怎样从登录凭证得到它（见 src/features/auth）。
 *
 * 放在通用底座里，是因为页头和所有功能都要读它，而它们不能反过来依赖账户功能。
 */
import type { SubjectLevel } from '../domain/permissions/levels'
import type { IdentityScope } from '../domain/permissions/representation'

/** 主体的种类：个人或企业。 */
export type SubjectKind = 'person' | 'company'

/** 种类的中文名称。 */
export const SUBJECT_KIND_LABELS: Record<SubjectKind, string> = {
  person: '个人',
  company: '企业'
}

/** 访问者可以代表的一个主体。 */
export type ViewerSubject = {
  id: string
  kind: SubjectKind
  name: string
  /** 这个主体的认证级别。 */
  level: SubjectLevel
  /** 访问者与这个主体的关系。 */
  scope: IdentityScope
}

/** 已登录的访问者。没登录时是 null。 */
export type Viewer = {
  /** 账户：登录的这个人。 */
  accountId: string
  /** 本次登录的会话。 */
  sessionId: string
  /** 打了码的手机号，例如 138****0000。完整的手机号不出现在页面上。 */
  phoneMasked: string
  /** 这次登录保持到什么时候，存储格式的时间。 */
  sessionExpiresAt: string
  /** 是不是 DeepConnect 的运营人员。运营人员可以进运营后台。名单见 migrations/0004_staff.sql。 */
  staff: boolean
  /** 现在代表的主体。签约、出资、收款都以它的名义。 */
  acting: ViewerSubject
  /** 可以代表的全部主体：自己的个人主体排第一，后面是所代表的企业。 */
  subjects: ViewerSubject[]
}

/** 一次页面访问：谁在看、他在哪一页。整页骨架据此显示页头，并在带人去登录时记下原处。 */
export type Visit = {
  /** 当前登录的访问者。没登录时是 null。 */
  viewer: Viewer | null
  /** 当前页面的路径和参数，例如 /showcase?tab=model。 */
  location: string
  /**
   * 还要办、而且没读过的通知有几条。没登录时是 0。
   *
   * 放在这里而不是让每个页面自己查：消息入口在页头上，**每一页都有**。
   * 让各功能的路由各查一次，总会有人忘记传，那一页的小红点就不见了。
   */
  unreadCount: number
}
