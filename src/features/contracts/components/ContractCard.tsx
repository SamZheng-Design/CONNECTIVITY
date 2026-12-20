/**
 * 一份合约：条款正文、当前状态，以及当事方本人的签署入口。
 *
 * 几条写在界面上的规矩：
 *
 *   **只有当事方本人看得到签署按钮。** 发起方权限再大也不能替别人签字——
 *   这是整条链路上最该守住的一条，所以界面上连入口都不给。
 *
 *   **签过的那一份要写明是哪家机构签的。** 现阶段是模拟实现，
 *   所以带「示意」标签：不能让人把它当成真实发生的签约
 *   （docs/PRE-SETTING.md 第 12.0 节）。
 *
 *   **作废的那些也留着。** 方案换版之后旧合约不再有效，但要查得到——
 *   「当时差点签的是什么」同样是事实。
 */
import { Button } from '../../../design/ui/Button'
import { Money } from '../../../design/ui/Money'
import { SimulatedTag } from '../../../design/ui/Simulated'
import { Tag } from '../../../design/ui/Tag'
import type { ContractView } from '../service'

type ContractCardProps = {
  contract: ContractView
  /** 签署的提交地址。 */
  action: string
}

const STATUS_LABELS: Record<ContractView['status'], string> = {
  pending: '待签',
  signed: '已签',
  void: '已作废'
}

export function ContractCard(props: ContractCardProps) {
  const contract = props.contract
  return (
    <section class="border border-line bg-surface" data-contract={contract.id}>
      <header class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-line px-5 py-4">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 class="text-base font-medium text-ink">{contract.roleName}</h3>
            <Tag variant={contract.status === 'signed' ? 'soft' : 'outline'}>
              {STATUS_LABELS[contract.status]}
            </Tag>
            {contract.mine && <Tag>你的</Tag>}
          </div>
          <p class="mt-1.5 text-xs text-ink-mute">
            当事方 {contract.subjectName} · 依据方案 v{contract.version}
          </p>
        </div>
        <div class="text-right">
          <p class="text-xs text-ink-mute">本项金额</p>
          <p class="mt-1">
            <Money cents={contract.amountCents} />
          </p>
        </div>
      </header>

      <div class="px-5 py-4">
        <pre class="overflow-x-auto font-sans text-xs leading-relaxed whitespace-pre-wrap text-ink-soft">
          {contract.content}
        </pre>

        {contract.status === 'signed' && (
          <div class="mt-4 border-t border-line pt-3" data-signature={contract.id}>
            <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
              <p class="text-xs text-ink">
                已由 {contract.subjectName} 签署
                {contract.signedAt === null ? '' : ` · ${contract.signedAt.slice(0, 10)}`}
              </p>
              {contract.signatureProvider === 'simulated' && (
                <SimulatedTag reason="没有真的送去签。真实签约由易签宝一类的机构承担，平台只发指令、接结果。" />
              )}
            </div>
            <p class="mt-1.5 font-mono text-[11px] break-all text-ink-faint">
              签署编号 {contract.signatureExternalId}
            </p>
            <p class="mt-1.5 text-xs leading-relaxed text-ink-faint">
              平台只存这个编号和签署状态，不存签名本身——真实凭证在签约机构那里，拿这个编号去查。
            </p>
          </div>
        )}

        {contract.status !== 'void' && contract.stale && (
          <p
            class="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-ink-mute"
            data-stale={contract.id}
          >
            方案已经出了新版，这一份是照 v{contract.version} 出的。
            {contract.status === 'pending'
              ? '它签不了，等发起方按新方案重新生成。'
              : '它留着可查，但不算进当前这一版的签署进度。'}
          </p>
        )}

        {contract.status === 'pending' && contract.mine && !contract.stale && (
          <form method="post" action={props.action} class="mt-4 border-t border-line pt-3 space-y-2">
            <input type="hidden" name="contractId" value={contract.id} />
            <p class="text-xs leading-relaxed text-ink-mute">
              签署之后这一份就定了：<span class="text-ink">发起方也改不动</span>
              ，要变更得取得项目约定的授权。看清楚上面的条款再签。
            </p>
            <Button type="submit" variant="primary" size="sm">
              签署这一份
            </Button>
          </form>
        )}

        {contract.status === 'pending' && !contract.mine && (
          <p class="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-ink-faint">
            等 {contract.subjectName} 本人签。合约只能由当事方签署，谁也不能代签。
          </p>
        )}

        {contract.status === 'void' && (
          <p class="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-ink-faint">
            方案出了新版本，这一份作废了，留着可查。新的一份依据当前那一版重新生成。
          </p>
        )}
      </div>
    </section>
  )
}
