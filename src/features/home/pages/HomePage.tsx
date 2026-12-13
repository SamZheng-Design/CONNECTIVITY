/**
 * 平台首页。打开网站第一眼看到的就是它。
 *
 * 从上到下：平台是什么、访问者现在该做的那一件事；项目流；协作怎样进行；平台的入口以及各自开没开。
 * 项目流列的是公开的项目；平台上还没有公开项目时是空状态，不放编出来的项目。
 */
import { ButtonLink } from '../../../design/ui/Button'
import { Notice } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { CollaborationSteps } from '../components/CollaborationSteps'
import { EntryList } from '../components/EntryList'
import { ProjectFeed } from '../components/ProjectFeed'
import type { ProjectCardData } from '../../projects'
import type { HomeAction, HomeView } from '../service'

type HomePageProps = {
  view: HomeView
  /** 这次访问：谁在看、他在哪一页。 */
  visit: Visit
  /** 公开的项目，新发布的在前。 */
  cards: ProjectCardData[]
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
          <Notice title="平台正在分块建设。">
            现在开放的是注册登录、账户与身份、认证。项目、生意库等栏目建成一个、打开一个，开没开见本页最下面的“平台入口”。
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

        <Section
          id="how"
          eyebrow="02"
          title="协作怎样进行"
          description="一个项目从发起到分账，依次经过这几步。每一步谁该做什么，由平台按规则给出。"
        >
          <CollaborationSteps steps={view.steps} />
        </Section>

        <Section
          id="entries"
          eyebrow="03"
          title="平台入口"
          description={`共 ${view.entries.length} 个入口，已开放 ${view.openCount} 个。没开放的入口不是链接。`}
        >
          <EntryList entries={view.entries} />
        </Section>
      </div>
    </SiteShell>
  )
}
