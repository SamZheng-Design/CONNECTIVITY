/**
 * 认证功能的业务流程 · 开户：把一个身份从“已实名”升为“已开户”。
 *
 * “已开户”的意思是电子签和支付机构两边都开好了户，之后才能签约、出资、收款
 * （docs/PRE-SETTING.md 第 3.3 节）。
 *
 * **现在这一步是模拟的。** 真实的开户发生在外部机构那边：电子签要人脸识别、发证书，
 * 支付机构要绑卡、做风控。平台两样都不做（第 12.0 节），只发指令、接结果。
 * 演示版本里两家服务都是模拟实现，所以这里点一下即视为办完，页面上一律带“示意”。
 *
 * 有一条不能含糊：**只有两家服务都是模拟的，才允许点一下就办完。**
 * 哪天接入了真实的服务，这个入口自己关上，而不是继续把没开过户的人标成“已开户”——
 * 那等于让没有签约能力的人去签约。
 *
 * 负责：现在能不能办、不能的原因；办理。
 * 不负责：SQL（主体表归账户功能读写，语句从那里取）。
 */
import { markSubjectOnboardedStatement } from '../auth'
import { runAtomically } from '../../platform/database'
import type { Operation } from '../../platform/operation'
import { auditStatementWhenRowExists } from '../../platform/repo'
import { toIso } from '../../platform/time'
import type { Viewer } from '../../platform/viewer'

/** 办开户要用到的两家外部服务。这里只看它们叫什么、是不是模拟的。 */
export type OnboardingProviders = {
  esign: { name: string; simulated: boolean }
  payment: { name: string; simulated: boolean }
}

/**
 * 现在不能办开户的原因。
 * unverified  还没实名：级别一级一级升，先实名
 * done        已经开过户了
 * operator    当前身份是企业，而访问者只是它的经办人
 * unavailable 外部服务不是模拟的，而真实的开户流程还没有接
 */
export type OnboardingBlock = 'unverified' | 'done' | 'operator' | 'unavailable'

/** 认证页上“开户”那一块需要知道的事。 */
export type OnboardingState = {
  /** 现在不能办的原因；可以办时为 null。 */
  block: OnboardingBlock | null
  /** 是不是模拟的。模拟时页面上用“示意”标出。 */
  simulated: boolean
}

function isSimulated(providers: OnboardingProviders): boolean {
  return providers.esign.simulated && providers.payment.simulated
}

function blockOf(viewer: Viewer, providers: OnboardingProviders): OnboardingBlock | null {
  const subject = viewer.acting
  if (subject.level === 'registered') {
    return 'unverified'
  }
  if (subject.level === 'onboarded') {
    return 'done'
  }
  if (subject.kind === 'company' && subject.scope !== 'admin') {
    return 'operator'
  }
  return isSimulated(providers) ? null : 'unavailable'
}

/** 取当前身份的开户状态。 */
export function getOnboardingState(viewer: Viewer, providers: OnboardingProviders): OnboardingState {
  return { block: blockOf(viewer, providers), simulated: isSimulated(providers) }
}

/** 办理开户的结果。 */
export type OnboardResult = { status: 'onboarded' } | { status: 'blocked'; block: OnboardingBlock }

/**
 * 给当前身份办理开户。
 *
 * “写操作记录”和“升级别”在同一批里提交，而且**先记、后升**：
 * 两条语句都以“这个身份此刻还是已实名”为条件。整批是一个事务，中间插不进别的写入，
 * 所以要么两条都做，要么两条都不做。两次点击同时到达时，后到的那一批两条都落空，
 * 不会多记一条，也不会留下一条没有对应升级的记录。
 */
export async function completeOnboarding(
  database: D1Database,
  viewer: Viewer,
  providers: OnboardingProviders,
  operation: Operation
): Promise<OnboardResult> {
  const block = blockOf(viewer, providers)
  if (block !== null) {
    return { status: 'blocked', block }
  }
  const subject = viewer.acting
  const results = await runAtomically(database, [
    auditStatementWhenRowExists(
      database,
      {
        accountId: viewer.accountId,
        subjectId: subject.id,
        action: 'subject.level_changed',
        targetType: 'subject',
        targetId: subject.id,
        detail: {
          from: 'verified',
          to: 'onboarded',
          esign: providers.esign.name,
          payment: providers.payment.name,
          simulated: true
        },
        requestId: operation.requestId,
        occurredAt: operation.now
      },
      { table: 'subjects', id: subject.id, where: { column: 'level', equals: 'verified' } }
    ),
    markSubjectOnboardedStatement(database, { id: subject.id, nowIso: toIso(operation.now) })
  ])
  // 改到 0 行：打开页面之后、点下去之前，另一个窗口已经办完了。
  return results[1]?.meta.changes === 1 ? { status: 'onboarded' } : { status: 'blocked', block: 'done' }
}
