/**
 * 发起项目。B05 只做骨架这一步：选一个已发布的模板版本，填名称、简介、背景，建出一个草稿。
 *
 * 完整的发起向导（选模板、改模型、填背景、设角色、发布五步）是 B06、B07 的事。
 * 这里建出来的项目停在草稿上，发起方补齐之后自己发布。
 */
import { Button } from '../../../design/ui/Button'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { EmptyState } from '../../../design/ui/EmptyState'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Select } from '../../../design/ui/Select'
import type { SelectOption } from '../../../design/ui/Select'
import { TextInput } from '../../../design/ui/TextInput'
import { Textarea } from '../../../design/ui/Textarea'
import { LIBRARY_PATHS } from '../../library'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { PROJECT_PATHS } from '../paths'

/** 可以拿来发起项目的一个模板版本。 */
export type TemplateChoice = {
  id: string
  label: string
}

type NewProjectPageProps = {
  visit: Visit
  /** 全部已发布的模板版本。一个都没有时页面给空状态，不显示表单。 */
  templates: TemplateChoice[]
  /** 发起方的名称：当前代表的那个身份。 */
  initiatorName: string
  notice?: NoticeMessage | null
  values?: Record<string, string>
  errors?: Record<string, string>
}

export function NewProjectPage(props: NewProjectPageProps) {
  const value = (name: string) => props.values?.[name]
  const error = (name: string) => props.errors?.[name]
  const options: SelectOption[] = props.templates.map((template) => ({
    value: template.id,
    label: template.label
  }))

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
          lead={`以「${props.initiatorName}」的身份建一个项目。先从生意库里选一个模板版本，填上这个项目自己的情况。建出来是草稿，只有你看得到；补齐之后再发布。`}
        />
      </div>

      <div class="mt-10">
        <Section
          id="form"
          eyebrow="01"
          title="项目的基本情况"
          description="选一个模板，填名称和简介。经营账参数、角色和条款在后面的步骤里改（B06、B07）。"
        >
          {options.length === 0 ? (
            <EmptyState
              title="生意库里还没有可用的模板。"
              description="项目必须依据一个已发布的模板版本。请先让运营人员在后台建好模板并发布。"
              action={
                <a href={LIBRARY_PATHS.home} class="text-xs text-ink underline underline-offset-4">
                  去生意库看看
                </a>
              }
            />
          ) : (
            <form method="post" action={PROJECT_PATHS.create} class="max-w-xl space-y-4">
              <Select
                name="templateVersionId"
                id="project-template"
                label="用哪个模板"
                required
                hint="只列已发布的版本。草稿随时会变，不能拿来发起项目。"
                options={options}
                placeholder="请选择"
                value={value('templateVersionId')}
                error={error('templateVersionId')}
              />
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
          )}
        </Section>
      </div>
    </SiteShell>
  )
}
