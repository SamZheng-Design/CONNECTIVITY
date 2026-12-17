/**
 * 关于：DeepConnect 是什么、怎么运转、坚持什么。
 *
 * **这一页的职责，和别的页面都不一样。**
 *
 * 别的每一页都在做一件具体的事：发起项目、签合约、看分账。
 * 一个人把它们挨个点一遍，得到的印象是「一堆功能」，
 * 而不是「一个平台」——因为把它们串成一件事的那条线，
 * 不写在任何一页上。
 *
 * 这一页就是那条线。它回答三个问题，顺序不能换：
 *
 *   一、**这是什么。** 一句话，不绕。
 *   二、**凭什么是一个平台，而不是某一门生意的系统。**
 *       判据只有一句：接一门新行业的生意，要不要改代码。
 *   三、**平台不做什么。** 边界比功能更能说明一个平台是什么。
 *
 * 内容全部来自 docs/PRE-SETTING.md 第 1 节和第 12.0 节，不另起一套说法。
 */
import { Mark } from '../../../design/ui/Mark'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'

type AboutPageProps = {
  visit: Visit
}

/** 四层结构。来自 PRE-SETTING 第 1.2 节。 */
type LayerRow = { layer: string; meaning: string; example: string; keeper: string }

const LAYERS: LayerRow[] = [
  { layer: 'Sector', meaning: '行业大类，只做分类', example: 'Entertainment', keeper: 'DeepConnect' },
  {
    layer: 'BU',
    meaning: '一类生意',
    example: '网球、高尔夫、滑雪冲浪',
    keeper: 'DeepConnect 与产业合伙人'
  },
  {
    layer: 'SBU',
    meaning: '一种标准做法，带一套建议模型和默认角色',
    example: '某种规格的网球场馆；演唱会的一种艺人合作结构',
    keeper: 'DeepConnect，带版本号'
  },
  {
    layer: 'SP',
    meaning: '落在具体场景、具体团队上的项目',
    example: '某市某处的网球场馆项目；某位艺人某站的演出',
    keeper: '发起方'
  }
]

const LAYER_COLUMNS: TableColumn<LayerRow>[] = [
  { key: 'layer', header: '层', cell: (row) => <span class="font-mono text-xs">{row.layer}</span> },
  { key: 'meaning', header: '含义', cell: (row) => row.meaning },
  { key: 'example', header: '例子（示意）', cell: (row) => <span class="text-ink-mute">{row.example}</span> },
  { key: 'keeper', header: '谁维护', cell: (row) => <span class="text-ink-mute">{row.keeper}</span> }
]

/** 平台不做什么。来自 PRE-SETTING 第 12.0 节。 */
const BOUNDARIES: { work: string; who: string; platform: string }[] = [
  {
    work: '电子签约、人脸识别',
    who: '电子签平台',
    platform: '把条款整理成待签的合约内容，发起签署指令，接回结果并记录'
  },
  {
    work: '资金托管、虚拟账户、分账执行',
    who: '第三方支付机构、银行',
    platform: '算出每期该付谁多少钱，输出付款指令，接回结果记入台账'
  },
  {
    work: '身份认证、企业认证',
    who: '认证服务商',
    platform: '发起核验请求，记录结论，按认证级别决定能做什么'
  }
]

/** 十三条核心规则里，最能说明「这个平台怎么想事」的四条。 */
const RULES: { id: string; text: string; why: string }[] = [
  {
    id: 'R1',
    text: '条款只存在于角色上',
    why: '系统里不存在给某个人单独设条件的地方。谁来承担这个角色，拿的都是同一套条件。'
  },
  {
    id: 'R12',
    text: '项目内成员之间全透明',
    why: '包括彼此的角色条款。你看得到别人拿什么，别人也看得到你拿什么。项目外的人只看得到摘要。'
  },
  {
    id: 'R13',
    text: '发起方只有权限，没有专属收益通道',
    why: '发起方想取得收益，唯一的方式是像其他人一样承担一个角色。'
  },
  {
    id: 'R10',
    text: '待补的参数不当作零',
    why: '一个还没问到的数，和一个确实是零的数，在账上是两回事。平台不替你把空白填成零。'
  }
]

export function AboutPage(props: AboutPageProps) {
  return (
    <SiteShell title="关于 DeepConnect" visit={props.visit} current="about">
      <div data-block="about/About">
        <PageHeading
          eyebrow="关于"
          title="同一套账，同一张合约，同一条资金路径"
          lead="DeepConnect Connectivity 是一个承载实体经济复杂协作的平台。企业和个人围绕一个个项目协作：每个人在项目里承担责任、贡献要素、取得收益；所有成员共享项目信息；条件谈定后按标准合约签约；签约后由平台结合第三方支付机构设立虚拟 SPV 和项目账户，按合约管钱和分钱。"
        />
      </div>

      <div class="mt-10">
        <Section
          id="why-platform"
          eyebrow="01"
          title="这是一个平台，不是某一门生意的系统"
          description="这一条写在最前面，因为它最容易被违反。"
        >
          <div class="space-y-4 text-sm leading-relaxed text-ink-soft">
            <p>
              平台的职责是提供<strong class="font-medium text-ink">结构</strong>
              ：两本账、角色与条款、合约、分账、权限。 某一门生意的
              <strong class="font-medium text-ink">词汇</strong>
              ——场地数、教练人数、场次、票价——一律是数据，不是代码。
            </p>
            <blockquote
              class="border-l-2 border-ink py-1 pl-4 text-base font-medium text-ink"
              data-about-test
            >
              接一门新行业的生意，要不要改代码？要改，就还不是平台。
            </blockquote>
            <p>
              配套的验收方式：平台里同时装着两类形态完全不同的生意——网球馆（长期经营、按月分成、规模看场地数）
              和演唱会（一次性、演出后一次结清、规模看场次和票价）——并且为了装下第二类，
              <strong class="font-medium text-ink">没有改过一行代码</strong>。
            </p>
            <p class="text-xs text-ink-mute">
              案例是用来验收平台的试金石，不是平台的目标。任何只服务于某个案例的代码，都不该存在。
            </p>
          </div>
        </Section>

        <Section
          id="layers"
          eyebrow="02"
          title="四层结构"
          description="从行业分类到一个具体项目，中间隔着两层。"
        >
          <Table
            caption="DeepConnect 的四层结构"
            columns={LAYER_COLUMNS}
            rows={LAYERS}
            emptyText="没有内容。"
          />
          <div class="mt-5 space-y-3 text-xs leading-relaxed text-ink-mute">
            <p>
              <strong class="font-medium text-ink">SBU 不等于「店型」。</strong>
              网球的 SBU 按店型分（接手改造、自建室内、自建气膜）， 演唱会的 SBU 按
              <strong class="font-medium text-ink">艺人怎么拿钱</strong>
              分（固定秀费、秀费加分成）。按什么分由那门生意决定，平台不预设。
            </p>
            <p>
              <strong class="font-medium text-ink">项目可以不属于任何 SBU。</strong>
              自己从零建的项目一样是一等公民：一样有两本账、角色、合约、分账，
              只是没有官方认证背书。只用平台解决一次多方合作，是完全正当的用法。
            </p>
            <p>
              <strong class="font-medium text-ink">用模板是复制，不是引用。</strong>
              从模板发起之后，参数和角色被抄一份进项目自己的表，之后各走各的：
              模板改版不影响已有项目，项目改参数也不会动到模板。项目只记下「从哪一版抄来的」作为出处。
            </p>
          </div>
        </Section>

        <Section
          id="rules"
          eyebrow="03"
          title="平台怎么想事"
          description="十三条硬规则里，最能说明立场的四条。每一条都由代码强制执行，并且有对应的自动测试。"
        >
          <ul class="border-t border-line" data-about-rules="true">
            {RULES.map((rule) => (
              <li class="flex items-start gap-4 border-b border-line py-4" data-about-rule={rule.id}>
                <span class="mt-1 shrink-0">
                  <Mark shape="solid" />
                </span>
                <div class="min-w-0">
                  <p class="text-sm text-ink">
                    <span class="mr-2 font-mono text-xs text-ink-mute">{rule.id}</span>
                    {rule.text}
                  </p>
                  <p class="mt-1.5 text-xs leading-relaxed text-ink-mute">{rule.why}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          id="boundary"
          eyebrow="04"
          title="平台不做什么"
          description="边界比功能更能说明一个平台是什么。这不是「先简化、以后自己做」。"
        >
          <div class="space-y-4">
            <p class="text-sm leading-relaxed text-ink-soft">
              平台做的是<strong class="font-medium text-ink">记录和推演</strong>
              ：把线下谈定的结果录成结构化的条款，算清楚这门生意行不行、各方分多少、 每期该付谁多少钱，
              并把这一切留痕、对所有相关方透明。
              <strong class="font-medium text-ink">
                真正要牌照、要资质、要承担金融与法律责任的环节，一律外接成熟机构，平台只输出指令。
              </strong>
            </p>
            <ul class="border-t border-line" data-about-boundary="true">
              {BOUNDARIES.map((item) => (
                <li class="grid gap-x-6 gap-y-1 border-b border-line py-4 sm:grid-cols-[180px_minmax(0,1fr)]">
                  <div>
                    <p class="text-sm text-ink">{item.work}</p>
                    <p class="mt-1 text-xs text-ink-mute">由 {item.who} 做</p>
                  </div>
                  <p class="text-xs leading-relaxed text-ink-soft">平台做：{item.platform}</p>
                </li>
              ))}
            </ul>
            <p class="text-xs leading-relaxed text-ink-mute">
              这些事平台<strong class="font-medium text-ink">永远不自己做</strong>
              ——做了就要牌照、要资金监管资质、要承担签约效力的法律责任，那是另一门生意。
            </p>
          </div>
        </Section>

        <Section
          id="honesty"
          eyebrow="05"
          title="哪些是真的，哪些是示意"
          description="两个标记含义不同，混用会让两个都失去意义。"
        >
          <div class="space-y-3 text-sm leading-relaxed text-ink-soft">
            <p>
              <strong class="font-medium text-ink">「示意」</strong>
              说的是这个<strong class="font-medium text-ink">环节</strong>
              是模拟的：短信验证码、实名核验、电子签、支付与项目账户。 界面上凡是模拟的，一律带标签。
            </p>
            <p>
              <strong class="font-medium text-ink">「for demo」</strong>
              说的是这个<strong class="font-medium text-ink">项目</strong>
              是演示示例，不是真实在发生的交易。
            </p>
            <p class="text-xs text-ink-mute">
              一个真实项目里也会有模拟的环节；一个演示项目里的条款可能完全真实。
              所以两者分开标、分开存——判断就标明是判断，示意就标明是示意。
            </p>
          </div>
        </Section>
      </div>
    </SiteShell>
  )
}
