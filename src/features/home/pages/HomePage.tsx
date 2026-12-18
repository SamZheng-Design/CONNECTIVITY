/**
 * 平台首页。打开网站第一眼看到的就是它。
 *
 * 从上到下：平台是什么、访问者现在该做的那一件事；项目流；协作怎样进行；平台的入口以及各自开没开。
 * 项目流列的是公开的项目；平台上还没有公开项目时是空状态。
 * 演示项目照常排在里面，名字前面带 Demo 标记（docs/PRE-SETTING.md 第 1.6 节）。
 */
import { ButtonLink } from '../../../design/ui/Button'
import { Notice } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { CollaborationSteps } from '../components/CollaborationSteps'
import { EntryList } from '../components/EntryList'
import { PlazaLatest } from '../components/PlazaLatest'
import { ProjectFeed } from '../components/ProjectFeed'
import { RecentSettlements } from '../components/RecentSettlements'
import type { ProjectCardData } from '../../projects'
import type { HomeAction, HomePost, HomeSettlement, HomeView } from '../service'

type HomePageProps = {
  view: HomeView
  /** 这次访问：谁在看、他在哪一页。 */
  visit: Visit
  /** 公开的项目，新发布的在前。 */
  cards: ProjectCardData[]
  /** 广场上最近几条还开着的帖子。 */
  posts: HomePost[]
  /** 最近几期已经分完的账。 */
  settlements: HomeSettlement[]
  /** 这两块各自「看全部」去哪里。 */
  paths: { plaza: string; trackRecord: string }
}

/** 顶部右侧的主要动作。 */
function IntroAction(props: { action: HomeAction }) {
  const { action } = props
  if (action.kind === 'sign_in') {
    return (
      <ButtonLink href={action.href} variant="primary" data-home-action="sign_in">
        登录或注册
      </ButtonLink>
    )
  }
  return (
    <div class="flex flex-col items-start gap-3 lg:items-end">
      <p class="text-xs text-ink-mute" data-home-acting>
        当前身份：<span class="text-ink">{action.actingName}</span>
        <span class="ml-2">
          {action.actingKind} · {action.actingLevel}
        </span>
      </p>
      <div class="flex flex-wrap items-center gap-3">
        {action.verifyHref !== null && (
          <ButtonLink href={action.verifyHref} variant="primary" data-home-verify>
            去办理认证
          </ButtonLink>
        )}
        <ButtonLink href={action.href} data-home-action="account">
          账户与身份
        </ButtonLink>
      </div>
    </div>
  )
}

export function HomePage(props: HomePageProps) {
  const { view } = props
  return (
    <SiteShell title="首页" visit={props.visit}>
      <div data-block="home/Intro">
        <PageHeading
          eyebrow="DeepConnect Connectivity"
          title="承载实体经济复杂协作的平台"
          lead="企业和个人围绕一个个项目协作：各自承担责任、贡献要素、取得收益。成员共享项目信息，条件谈定后按标准合约签约，签约后由项目账户按合约管钱和分钱。"
          aside={<IntroAction action={view.action} />}
        />
        <div class="mt-8 max-w-3xl">
          <Notice title="这是演示版本。">
            短信验证码、实名核验、电子签、支付与项目账户都是模拟的，页面上用斜纹的“示意”标出。名字前面带 Demo
            标记的项目、参与方和帖子是演示示例，用来展示平台怎样运转，不是真实在发生的交易。
          </Notice>
        </div>
      </div>

      <div class="mt-10">
        <Section
          id="projects"
          eyebrow="01"
          title="项目"
          description={
            props.cards.length === 0
              ? '平台上的协作都围绕项目进行。公开的项目排在这里。'
              : `平台上的协作都围绕项目进行。现在有 ${props.cards.length} 个公开的项目。`
          }
        >
          <ProjectFeed cards={props.cards} />
        </Section>

        {/*
          广场排在项目流后面、协作步骤前面，是有讲究的：
          项目流列的是**已经成形的项目**，对一个刚来的人来说那是别人的事。
          他手上有的是一块场地、一笔钱、一门手艺——广场才是他能插进来的地方。
        */}
        <Section
          id="plaza"
          eyebrow="02"
          title="广场最新供需"
          description="还没有项目的时候，碰头先发生在这里。手上有东西的发「我有」，缺某一方的发「我要」。"
        >
          <PlazaLatest posts={props.posts} href={props.paths.plaza} />
        </Section>

        {/*
          最近分账是首页上最硬的一块：别的部分都在说平台能做什么，
          只有这里说的是**平台上真的分出过钱**。
          所以演示项目的分账在这里必须带着 Demo 标记：样品不能冒充业绩。
        */}
        <Section
          id="settlements"
          eyebrow="03"
          title="最近分账"
          description="已经按合约把钱分到各方手上的那几期。带 Demo 标记的是演示项目的分账，不是真实业绩。"
        >
          <RecentSettlements settlements={props.settlements} href={props.paths.trackRecord} />
        </Section>

        <Section
          id="how"
          eyebrow="04"
          title="协作怎样进行"
          description="一个项目从发起到分账，依次经过这几步。每一步谁该做什么，由平台按规则给出。"
        >
          <CollaborationSteps steps={view.steps} />
        </Section>

        <Section
          id="entries"
          eyebrow="05"
          title="平台入口"
          description={`共 ${view.entries.length} 个入口，已开放 ${view.openCount} 个。没开放的入口不是链接。`}
        >
          <EntryList entries={view.entries} />
        </Section>
      </div>
    </SiteShell>
  )
}
