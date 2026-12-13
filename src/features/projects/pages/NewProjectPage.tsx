/**
 * 发起项目：只问三件事，叫什么、一句话、背景。
 *
 * 这一页**不问用哪个模型**。建出来的是一个空项目，进去之后在「生意」那一页再决定
 * 是套用一个已认证的 SBU，还是自己从零搭（docs/PRE-SETTING.md 第 1.2、1.7 节）。
 *
 * 为什么不在这里选：发起一个项目的那一刻，人往往还不知道自己要做成什么形状。
 * 先逼他从下拉框里挑一个模板，等于先逼他给出答案；而且项目本来就可以不依据任何 SBU。
 */
import { Button } from '../../../design/ui/Button'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { TextInput } from '../../../design/ui/TextInput'
import { Textarea } from '../../../design/ui/Textarea'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { PROJECT_PATHS } from '../paths'

type NewProjectPageProps = {
  visit: Visit
  /** 发起方的名称：当前代表的那个身份。 */
  initiatorName: string
  notice?: NoticeMessage | null
  values?: Record<string, string>
  errors?: Record<string, string>
}

export function NewProjectPage(props: NewProjectPageProps) {
  const value = (name: string) => props.values?.[name]
  const error = (name: string) => props.errors?.[name]

  return (
    <SiteShell title="发起项目" visit={props.visit}>
      {props.notice !== null && props.notice !== undefined && (
        <div class="mb-6">
          <Notice tone={props.notice.tone} title={props.notice.title}>
            {props.notice.text}
          </Notice>
        </div>
      )}

      <div data-block="projects/New">
        <PageHeading
          eyebrow="项目"
          title="发起项目"
          lead={`以「${props.initiatorName}」的身份建一个项目。先把它是什么写清楚就行，建出来是草稿，只有你看得到。`}
        />
      </div>

      <div class="mt-10">
        <Section
          id="form"
          eyebrow="01"
          title="这个项目是什么"
          description="怎么算账、有哪几方，进去之后再说。那一步可以套用一个已有的模型，也可以自己从零搭。"
        >
          <form method="post" action={PROJECT_PATHS.create} class="max-w-xl space-y-4">
            <TextInput
              name="name"
              id="project-name"
              label="项目名称"
              required
              maxlength={60}
              hint="写清楚是哪一家店、哪一场活动，例如“建邺中心店”。"
              value={value('name')}
              error={error('name')}
            />
            <TextInput
              name="summary"
              id="project-summary"
              label="一句话简介"
              required
              maxlength={200}
              hint="项目卡片上显示它。"
              value={value('summary')}
              error={error('summary')}
            />
            <Textarea
              name="background"
              id="project-background"
              label="背景"
              rows={5}
              maxlength={2000}
              hint="可以不写，之后再补。现场情况、为什么做这个项目、已经谈到哪一步了。"
              value={value('background')}
              error={error('background')}
            />
            <Button type="submit" variant="primary">
              建立项目
            </Button>
          </form>
        </Section>
      </div>
    </SiteShell>
  )
}
