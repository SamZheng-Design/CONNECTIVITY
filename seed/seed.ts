/**
 * 演示数据（积木 B16）：把平台灌成“一打开就看得出它是干什么的”的样子。
 *
 * 用法：
 *   npm run seed          往当前的本地库里灌。库里已经有演示数据时拒绝执行
 *   npm run seed:reset    先把本地库清空重建，再灌。本地库里原有的数据全部丢掉
 *
 * 三条规矩（docs/PRE-SETTING.md）：
 *   一、只走各功能已有的入口。每一条数据都是向运行着的站点提交真实的表单得来的：
 *       注册、实名、开户、建模板、发起项目、确认方案、认购、签约、到位、分账、互评、发帖。
 *       不直接改业务表。所以这份脚本跑得通，本身就说明这些入口是通的。
 *       只有两处例外，因为站点上本来就没有页面能改它们：演示手机号名单、运营人员名单。
 *       另外会**读**本地库来取编号（邀请码、合约编号等），只读不写。
 *   二、全部是演示数据。手机号先登记进演示名单再注册，所以每个人、每个项目都带 Demo 标记。
 *   三、人名、企业名、艺人名全部是虚构的。数字是示意，不是真实经营结果。
 *
 * 一件要知道的事：所有记录的发生时间都是灌入的那一刻。结算期的名字写着“2026 年 3 月”，
 * 但它在库里的时间是今天——走真实入口就只能这样，平台没有“补录过去”的入口。
 */
import { execFileSync } from 'node:child_process'
import { readdirSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const BASE_URL = process.env['SEED_BASE_URL'] ?? 'http://localhost:3000'
const DATABASE_NAME = 'webapp-production'
const D1_DIRECTORY = '.wrangler/state/v3/d1'
/** 脚本自己用的运营人员：建模板、审核实名都由它办。 */
const STAFF_PHONE = '19900000000'
/** Sam 登录后台用的号码。重建之后重新登记，不然后台进不去。 */
const OWNER_STAFF_PHONE = '13800000000'
/** 演示用户的手机号从这里往后排：19900000101、19900000102…… */
const FIRST_DEMO_PHONE = 19900000101

// ------------------------------------------------------------------ 内容：人和企业

type Level = 'onboarded' | 'registered' | 'pending' | 'rejected'
type Company = { key: string; name: string; level: 'onboarded' | 'pending' }
type Person = { key: string; name: string; note: string; level: Level; companies?: Company[] }

const PEOPLE: Person[] = [
  {
    key: 'zhou',
    name: '周砚青',
    note: '网球品牌方主理人',
    level: 'onboarded',
    companies: [{ key: 'chengwan', name: '澄湾体育管理有限公司', level: 'onboarded' }]
  },
  {
    key: 'xu',
    name: '许闻笛',
    note: '网球馆运营负责人',
    level: 'onboarded',
    companies: [{ key: 'tinglan', name: '汀岚体育运营有限公司', level: 'onboarded' }]
  },
  {
    key: 'gu',
    name: '顾南乔',
    note: '气膜馆发起人',
    level: 'onboarded',
    companies: [{ key: 'langqiao', name: '朗桥文体发展有限公司', level: 'onboarded' }]
  },
  {
    key: 'shen',
    name: '沈知遥',
    note: '演出制作人',
    level: 'onboarded',
    companies: [{ key: 'yaoshi', name: '曜石现场文化传播有限公司', level: 'onboarded' }]
  },
  {
    key: 'lu',
    name: '陆辰安',
    note: '演出主办方',
    level: 'onboarded',
    companies: [{ key: 'chaoyu', name: '潮屿演出经纪有限公司', level: 'onboarded' }]
  },
  { key: 'qin', name: '秦若岚', note: '个人投资人', level: 'onboarded' },
  {
    key: 'he',
    name: '何以宁',
    note: '个人投资人',
    level: 'onboarded',
    companies: [{ key: 'ninghe', name: '宁和投资管理有限公司', level: 'pending' }]
  },
  {
    key: 'fang',
    name: '方启明',
    note: '机构投资人',
    level: 'onboarded',
    companies: [
      { key: 'qishan', name: '栖山产业投资有限公司', level: 'onboarded' },
      { key: 'yuchuan', name: '屿川文化投资有限公司', level: 'onboarded' }
    ]
  },
  {
    key: 'song',
    name: '宋清和',
    note: '场地方',
    level: 'onboarded',
    companies: [
      { key: 'binhe', name: '滨河商业管理有限公司', level: 'onboarded' },
      { key: 'yunqi', name: '云栖置业有限公司', level: 'onboarded' }
    ]
  },
  { key: 'ye', name: '叶一舟', note: '主理教练', level: 'onboarded' },
  {
    key: 'bai',
    name: '白露',
    note: '艺人经纪与场馆',
    level: 'onboarded',
    companies: [
      { key: 'xingyu', name: '星屿艺人经纪有限公司', level: 'onboarded' },
      { key: 'xiling', name: '西岭场馆运营有限公司', level: 'onboarded' }
    ]
  },
  { key: 'tang', name: '唐棣', note: '刚注册，还没实名', level: 'registered' },
  { key: 'su', name: '苏木', note: '刚注册，还没实名', level: 'registered' },
  { key: 'lin', name: '林深', note: '实名审核中', level: 'pending' },
  { key: 'jiang', name: '江予安', note: '实名审核中', level: 'pending' },
  { key: 'wen', name: '温如许', note: '实名被驳回', level: 'rejected' }
]

// ------------------------------------------------------------------ 内容：生意库

type Source = 'fact' | 'reference' | 'assumption' | 'todo'
type Flow = 'revenue' | 'cost' | 'investment' | 'info'
/** 一条参数：名字、算在哪、金额（元；null 表示待补）、单位、来源、跟着哪个规模项变。 */
type ParameterSpec = [string, Flow, number | null, string, Source, string?]
type RoleSpec = {
  name: string
  category: 'capital' | 'labor' | 'resource' | 'coordination'
  reward: 'fixed' | 'revenue_share' | 'equity'
  stage: 'cost' | 'distribution'
  priority: number
  basis: string
  contribution: string
  benefit: string
  amount?: number
  percent?: string
  base?: 'revenue' | 'profit' | 'distributable'
  weight?: number
  /** 一份带几份收入分成、带几股（docs/PRE-SETTING.md 第 4.5 节）。不给就是不带。 */
  shareUnits?: number
  equityUnits?: number
}
/** 收入分成的条款：全部认满时合计分可分配收入的百分之几、一共多少份。 */
type ShareSpec = { percent: string; totalUnits: number }
type TemplateSpec = {
  summary: string
  note: string
  mode: 'recurring' | 'one_off'
  quantity: { key: string; label: string; unit: string; value: number }
  parameters: ParameterSpec[]
  roles: RoleSpec[]
  /** 没有收入分成这一类时不给。 */
  share?: ShareSpec
}

/**
 * 网球模板默认的收入分成：合计分可分配收入的 30%，按 100 份算。
 * 这是一个假设的数，不是从哪一家店反推出来的；项目里照线下谈定的改。
 */
const TENNIS_SHARE: ShareSpec = { percent: '30', totalUnits: 100 }

/**
 * 网球馆的四个默认角色。三种店型结构相同，只是数不同。
 *
 * 场地方、运营团队、发起方拿的是费用（成本段）；股东只有投资人，
 * 按出资比例持股，并带同样比例的收入分成（docs/WORKFLOW.md DR-057）。
 */
function tennisRoles(rent: number, staff: number): RoleSpec[] {
  return [
    {
      name: '场地方',
      category: 'resource',
      reward: 'fixed',
      stage: 'cost',
      priority: 10,
      amount: rent,
      basis: '每月固定租金，已含在成本里',
      contribution: '提供场地并保证合作期内可用',
      benefit: '每月收取固定租金'
    },
    {
      name: '运营团队',
      category: 'labor',
      reward: 'fixed',
      stage: 'cost',
      priority: 20,
      amount: staff,
      basis: '每月人工与教练课时费包干，已含在成本里',
      contribution: '负责日常运营、排课与教练管理',
      benefit: '每月按包干金额结算'
    },
    {
      name: '发起方',
      category: 'coordination',
      reward: 'fixed',
      stage: 'cost',
      priority: 30,
      amount: 10_000,
      basis: '每月固定管理费，已含在成本里（假设）',
      contribution: '牵头组局，负责对各方的沟通和每月的账',
      benefit: '每月收取固定管理费'
    },
    {
      name: '投资人',
      category: 'capital',
      // 分配段的角色，收益形式这一栏不参与计算：试算和结算都只看投资权益。
      reward: 'revenue_share',
      stage: 'distribution',
      priority: 40,
      percent: TENNIS_SHARE.percent,
      base: 'distributable',
      shareUnits: 1,
      equityUnits: 1,
      basis: '按可分配收入的固定比例分成；按出资比例持股，归股东的钱留在项目里',
      contribution: '出资，用于建店投入',
      benefit: '按月取得收入分成，并按出资比例持股'
    }
  ]
}

/** 演唱会的收入分成只有一份：项目方不出钱的那 20% 提成。 */
const CONCERT_SHARE: ShareSpec = { percent: '20', totalUnits: 1 }

/**
 * 演唱会的五个默认角色。
 *
 * 艺人和场馆拿的是费用；「项目方提成」是不出钱的收入分成；
 * 投资人和项目方跟投是股东，按出的钱持股（docs/WORKFLOW.md DR-056）。
 */
function concertRoles(artist: number, artistBasis: string, venue: number): RoleSpec[] {
  return [
    {
      name: '艺人方',
      category: 'labor',
      reward: 'fixed',
      stage: 'cost',
      priority: 10,
      amount: artist,
      basis: artistBasis,
      contribution: '按约定场次完成演出',
      benefit: '取得秀费'
    },
    {
      name: '场馆方',
      category: 'resource',
      reward: 'fixed',
      stage: 'cost',
      priority: 20,
      amount: venue,
      basis: '场馆租金，已含在场馆与制作成本里',
      contribution: '提供演出场馆与基础保障',
      benefit: '收取场馆租金'
    },
    {
      name: '项目方提成',
      category: 'coordination',
      reward: 'revenue_share',
      stage: 'distribution',
      priority: 30,
      percent: '20',
      base: 'distributable',
      shareUnits: 1,
      basis: '可分配收入的 20% 归项目方，不出钱',
      contribution: '主办、制作与全程执行',
      benefit: '取得可分配收入的提成'
    },
    {
      name: '投资人',
      category: 'capital',
      reward: 'equity',
      stage: 'distribution',
      priority: 40,
      weight: 80,
      equityUnits: 1,
      basis: '提成之后剩下的归股东，按出的钱持股；留在项目里，分红或清算时再分',
      contribution: '出资，用于演出前的垫付',
      benefit: '按持股比例拥有剩余收益'
    },
    {
      name: '项目方跟投',
      category: 'capital',
      reward: 'equity',
      stage: 'distribution',
      priority: 40,
      weight: 20,
      equityUnits: 1,
      basis: '提成之后剩下的归股东，按出的钱持股；留在项目里，分红或清算时再分',
      contribution: '项目方自己出的那部分钱',
      benefit: '按持股比例拥有剩余收益'
    }
  ]
}

const COURTS = { key: 'courts', label: '场地数', unit: '片', value: 4 }
const SHOWS = { key: 'shows', label: '场次', unit: '场', value: 2 }

/** 接手改造。两版只差在场地租金：第一版是自己估的，第二版按打听来的参考水平填。 */
function takeover(rent: number, rentSource: Source, summary: string): TemplateSpec {
  return {
    summary,
    note: '标准假设：4 片场地，稳定期。数字是模型算出来的，不是某一家店的真实经营结果。',
    mode: 'recurring',
    quantity: COURTS,
    parameters: [
      ['场地与课程收入', 'revenue', 686_000, '元 / 月', 'assumption', 'courts'],
      ['场地租金', 'cost', rent, '元 / 月', rentSource],
      ['人工与教练课时费', 'cost', 215_000, '元 / 月', 'assumption'],
      ['水电与物业', 'cost', 45_400, '元 / 月', 'assumption'],
      ['营销与平台费', 'cost', 30_000, '元 / 月', 'assumption'],
      ['其他日常支出', 'cost', 30_000, '元 / 月', 'assumption'],
      ['建店投入（一次性，不计入月度账）', 'info', 428_100, '元', 'assumption']
    ],
    roles: tennisRoles(rent, 215_000),
    share: TENNIS_SHARE
  }
}

const TN2: TemplateSpec = {
  summary: '租一处室内空间，从零建一家室内网球中心。',
  note: '标准假设：4 片场地，稳定期。',
  mode: 'recurring',
  quantity: COURTS,
  parameters: [
    ['场地与课程收入', 'revenue', 637_000, '元 / 月', 'assumption', 'courts'],
    ['场地租金', 'cost', 110_000, '元 / 月', 'assumption'],
    ['人工与教练课时费', 'cost', 205_000, '元 / 月', 'assumption'],
    ['水电与物业', 'cost', 50_000, '元 / 月', 'assumption'],
    ['营销及其他', 'cost', 45_000, '元 / 月', 'assumption'],
    ['建店投入（一次性，不计入月度账）', 'info', 785_200, '元', 'assumption']
  ],
  roles: tennisRoles(110_000, 205_000),
  share: TENNIS_SHARE
}

const TN3: TemplateSpec = {
  summary: '在空地上搭气膜，建一家气膜网球中心。',
  note: '标准假设：3 片场地，稳定期。气膜的保险与年检费用各地差别大，留作待补。',
  mode: 'recurring',
  quantity: { ...COURTS, value: 3 },
  parameters: [
    ['场地与课程收入', 'revenue', 480_200, '元 / 月', 'assumption', 'courts'],
    ['地块租金', 'cost', 60_000, '元 / 月', 'assumption'],
    ['人工与教练课时费', 'cost', 170_000, '元 / 月', 'assumption'],
    ['气膜能耗与维护', 'cost', 62_600, '元 / 月', 'reference'],
    ['营销及其他', 'cost', 34_000, '元 / 月', 'assumption'],
    ['气膜保险与年检', 'cost', null, '元 / 月', 'todo'],
    ['建店投入（一次性，不计入月度账）', 'info', 1_544_000, '元', 'assumption']
  ],
  roles: tennisRoles(60_000, 170_000),
  share: TENNIS_SHARE
}

const CT1: TemplateSpec = {
  summary: '艺人拿固定秀费，票房好坏都由项目方和投资人承担。',
  note: '标准假设：2 场，每场可售 44,000 张，按计划全部售出。一次性结清。',
  mode: 'one_off',
  quantity: SHOWS,
  parameters: [
    ['净票房收入', 'revenue', 118_698_000, '元', 'assumption', 'shows'],
    ['净赞助和补贴', 'revenue', 19_881_000, '元', 'assumption'],
    ['艺人秀费', 'cost', 30_000_000, '元', 'assumption'],
    ['场馆与制作', 'cost', 28_000_000, '元', 'assumption'],
    ['宣发与票务', 'cost', 9_604_000, '元', 'assumption'],
    ['运营及其他', 'cost', 10_000_000, '元', 'assumption'],
    ['税费（估）', 'cost', 9_147_000, '元', 'assumption'],
    ['演出前要垫的钱（不计入账）', 'info', 72_663_000, '元', 'assumption']
  ],
  roles: concertRoles(30_000_000, '固定秀费，已含在成本里', 12_000_000),
  share: CONCERT_SHARE
}

const CT2: TemplateSpec = {
  summary: '艺人拿较低的保底秀费，再按票房分成，和项目方一起承担票房。',
  note: '标准假设：2 场，每场可售 44,000 张，按计划全部售出。一次性结清。',
  mode: 'one_off',
  quantity: SHOWS,
  parameters: [
    ['净票房收入', 'revenue', 118_698_000, '元', 'assumption', 'shows'],
    ['净赞助和补贴', 'revenue', 19_881_000, '元', 'assumption'],
    ['艺人保底秀费与票房分成', 'cost', 34_625_000, '元', 'assumption'],
    ['场馆与制作', 'cost', 28_000_000, '元', 'assumption'],
    ['宣发与票务', 'cost', 9_604_000, '元', 'assumption'],
    ['运营及其他', 'cost', 10_000_000, '元', 'assumption'],
    ['税费（估）', 'cost', 8_453_000, '元', 'assumption'],
    ['演出前要垫的钱（不计入账）', 'info', 46_308_000, '元', 'assumption']
  ],
  roles: concertRoles(34_625_000, '保底秀费加票房分成，按标准假设折算，已含在成本里', 12_000_000),
  share: CONCERT_SHARE
}

/** 一个店型：已发布的各版按顺序排；draft 是还没发布的下一版。 */
type SbuSpec = {
  key: string
  slug: string
  name: string
  summary: string
  versions: TemplateSpec[]
  draft?: TemplateSpec
}
type UnitSpec = { slug: string; name: string; summary: string; sbus: SbuSpec[] }

const SECTOR = { slug: 'entertainment', name: '文体娱乐', summary: '人们花时间和钱去运动、看演出的生意。' }

const UNITS: UnitSpec[] = [
  {
    slug: 'tennis',
    name: '网球',
    summary: '开一家网球馆：场地出租加课程，按月经营、按月分账。',
    sbus: [
      {
        key: 'TN1',
        slug: 'dc-tn1',
        name: 'DC-TN1 接手改造',
        summary: '接手成熟的室内馆，改造后继续经营',
        versions: [
          takeover(120_000, 'assumption', '第一版标准假设。场地租金是估的。'),
          takeover(129_600, 'reference', '第二版：场地租金改按打听来的参考水平填。')
        ],
        draft: takeover(129_600, 'reference', '第三版草稿：打算把水电和物业拆成两项，还没填完。')
      },
      {
        key: 'TN2',
        slug: 'dc-tn2',
        name: 'DC-TN2 自建室内',
        summary: '租室内空间，从零建馆',
        versions: [TN2]
      },
      {
        key: 'TN3',
        slug: 'dc-tn3',
        name: 'DC-TN3 自建气膜',
        summary: '在空地上搭气膜建馆',
        versions: [TN3]
      }
    ]
  },
  {
    slug: 'concert',
    name: '演唱会',
    summary: '办一轮演唱会：演出前垫钱，演出后一次结清。',
    sbus: [
      {
        key: 'CT1',
        slug: 'dc-ct1',
        name: 'DC-CT1 固定秀费',
        summary: '艺人拿固定秀费',
        versions: [CT1]
      },
      {
        key: 'CT2',
        slug: 'dc-ct2',
        name: 'DC-CT2 秀费加分成',
        summary: '艺人拿保底加票房分成',
        versions: [CT2]
      }
    ]
  }
]

// ------------------------------------------------------------------ 内容：项目

type Stage = 'draft' | 'forming' | 'confirming' | 'funding' | 'signing' | 'funded' | 'operating' | 'closed'
const MAIN_LINE: Stage[] = [
  'draft',
  'forming',
  'confirming',
  'funding',
  'signing',
  'funded',
  'operating',
  'closed'
]

type PeriodSpec = {
  label: string
  revenue: number
  cost: number
  /** 这一期走到哪：分完了；各方还在确认；有人提了异议。 */
  end: 'settled' | 'confirming' | 'disputed'
  /** 提异议的人和他说的话。 */
  dispute?: [string, string]
  /** 只有这几方已经确认。不给就是全部确认。 */
  agreed?: string[]
  /**
   * 这一期各方谈定的实付办法：别人照付，这个角色先少拿，差额记成欠款以后补。
   * 少拿多少：这一期的收入不够付成本的那一截。
   * 给的是角色名和「各方是怎么谈定的」那句话。
   */
  plan?: { defer: string; note: string }
}

type OfferSpec = {
  role: string
  unitPrice: number
  units: number
  note: string
  subscribers: [string, number][]
}

/** 自己从零搭的账：不照任何模型，规模、收支和角色都自己填。 */
type OwnModel = {
  quantity: { key: string; label: string; unit: string; value: number }
  parameters: ParameterSpec[]
  roles: {
    name: string
    category: RoleSpec['category']
    stage: 'cost' | 'distribution'
    reward: 'fixed' | 'share_of_base' | 'residual'
    amount?: number
    priority: number
    basis: string
    /** 一份带几股。不给就是不持股。 */
    equityUnits?: number
  }[]
}

type ProjectSpec = {
  key: string
  name: string
  summary: string
  background: string
  owner: string
  /** 套用哪个店型的最新一版。不给就是自己从零搭。 */
  sbu?: string
  own?: OwnModel
  target: Stage
  quantity?: [string, number]
  /** 套用之后照线下谈定的结果改的数：参数名 → 元。 */
  parameters?: [string, number][]
  /** 角色名 → 新的数（固定金额填元，分成填百分比，分剩下的填权重）。 */
  roles?: [string, string][]
  /**
   * 照线下谈定的结果改收入分成的条款：合计百分之几、一共多少份（开放认购时等于要约的份数）。
   * 不给就沿用模板的。
   */
  share?: [string, number]
  /** 谁承担哪个角色：角色名、身份。 */
  parties?: [string, string][]
  offer?: OfferSpec
  /** 发起方自己出的那一份钱：开一份只有自己认的要约，认满即停。角色名、每份多少元、几份。 */
  ownStake?: [string, number, number]
  /** 方案只有这几方确认了。不给就是全部确认。 */
  confirmedBy?: string[]
  signedBy?: string[]
  deliveredBy?: string[]
  verifiedFor?: string[]
  periods?: PeriodSpec[]
  applicants?: [string, string][]
  followers?: string[]
}

const PROJECTS: ProjectSpec[] = [
  {
    key: 'A',
    name: '建邺澄湾室内网球馆',
    summary: '接手一家经营三年的室内网球馆，翻新面层和灯光后继续经营。4 片场地。',
    background:
      '原经营方退出，场地和会员基础都在。这次合作把场地方、运营团队和投资人放到同一张账上：租金、人工和发起方的管理费先付；投资人按出资比例持股，并按可分配收入分成；剩下的归股东，留在项目里。',
    owner: 'chengwan',
    sbu: 'TN1',
    target: 'operating',
    parameters: [
      ['场地与课程收入', 580_000],
      ['人工与教练课时费', 195_000],
      ['水电与物业', 39_100],
      ['营销与平台费', 25_000],
      ['其他日常支出', 25_000],
      ['建店投入（一次性，不计入月度账）', 442_400]
    ],
    roles: [
      ['运营团队', '195000'],
      ['投资人', '26.2']
    ],
    share: ['26.2', 44],
    parties: [
      ['场地方', 'binhe'],
      ['运营团队', 'ye'],
      ['发起方', 'chengwan']
    ],
    offer: {
      role: '投资人',
      unitPrice: 10_000,
      units: 44,
      note: '用于翻新面层、灯光和更衣室。按出资比例持股，并按可分配收入分成，认满合计 26.2%（假设）。',
      subscribers: [
        ['qin', 14],
        ['qishan', 30]
      ]
    },
    periods: [
      { label: '2026 年 3 月', revenue: 431_000, cost: 395_000, end: 'settled' },
      { label: '2026 年 4 月', revenue: 468_000, cost: 398_500, end: 'settled' },
      { label: '2026 年 5 月', revenue: 497_000, cost: 402_000, end: 'settled' },
      { label: '2026 年 6 月', revenue: 521_000, cost: 405_800, end: 'settled' },
      { label: '2026 年 7 月', revenue: 548_000, cost: 409_600, end: 'settled' },
      { label: '2026 年 8 月', revenue: 566_000, cost: 412_200, end: 'settled' },
      { label: '2026 年 9 月', revenue: 574_000, cost: 413_700, end: 'settled' },
      { label: '2026 年 10 月', revenue: 579_000, cost: 413_700, end: 'settled' },
      {
        label: '2026 年 11 月',
        revenue: 581_000,
        cost: 414_100,
        end: 'confirming',
        agreed: ['binhe', 'ye']
      }
    ],
    followers: ['tang', 'he']
  },
  {
    key: 'B',
    name: '滨江汀岚室内网球中心',
    summary: '租下江边一处闲置的室内空间，从零建一家 4 片场地的网球中心。',
    background: '发起方自己带运营团队。建店投入由两位投资人出，按出资比例持股，并按可分配收入分成。',
    owner: 'tinglan',
    sbu: 'TN2',
    target: 'operating',
    parameters: [
      ['场地与课程收入', 560_000],
      ['人工与教练课时费', 180_000],
      ['水电与物业', 47_100],
      ['营销及其他', 42_000],
      ['建店投入（一次性，不计入月度账）', 951_000]
    ],
    roles: [
      ['运营团队', '180000'],
      ['投资人', '28.8']
    ],
    share: ['28.8', 95],
    parties: [
      ['场地方', 'yunqi'],
      ['运营团队', 'tinglan'],
      ['发起方', 'tinglan']
    ],
    offer: {
      role: '投资人',
      unitPrice: 10_000,
      units: 95,
      note: '用于建店：面层、围网、灯光、前台和更衣室。',
      subscribers: [
        ['he', 40],
        ['qishan', 55]
      ]
    },
    periods: [
      {
        label: '2026 年 8 月（试营业）',
        revenue: 298_000,
        cost: 371_000,
        end: 'settled',
        plan: {
          defer: '运营团队',
          note: '8 月只营业了半个月，收入不够付这一期的成本。各方商量后同意：场地租金照付，运营团队这一期先少拿，差额记成欠款，下一期先补。（演示数据）'
        }
      },
      { label: '2026 年 9 月', revenue: 512_000, cost: 371_000, end: 'settled' },
      { label: '2026 年 10 月', revenue: 541_000, cost: 376_500, end: 'settled' },
      {
        label: '2026 年 11 月',
        revenue: 557_000,
        cost: 379_100,
        end: 'disputed',
        dispute: ['he', '11 月的营业收入和我在门店系统里看到的对不上，请把团课那部分收入核一下。']
      }
    ],
    followers: ['su']
  },
  {
    key: 'C',
    name: '青浦朗桥气膜网球中心',
    summary: '在一块闲置地块上搭气膜，建 3 片场地的网球中心。正在募资。',
    background: '地块已经谈定，气膜方案已出。现在开放投资人这个角色的认购，募满之后进入签约。',
    owner: 'langqiao',
    sbu: 'TN3',
    target: 'funding',
    parameters: [
      ['场地与课程收入', 460_000],
      ['人工与教练课时费', 162_000],
      ['营销及其他', 28_400],
      ['气膜保险与年检', 4_000],
      ['建店投入（一次性，不计入月度账）', 1_599_700]
    ],
    roles: [['运营团队', '162000']],
    share: ['30', 160],
    parties: [
      ['场地方', 'binhe'],
      ['运营团队', 'tinglan'],
      ['发起方', 'langqiao']
    ],
    offer: {
      role: '投资人',
      unitPrice: 10_000,
      units: 160,
      note: '用于气膜、地基、面层和配套。按出资比例持股，并按可分配收入分成，认满合计 30%（假设）。',
      subscribers: [
        ['qishan', 50],
        ['qin', 12]
      ]
    },
    followers: ['he', 'tang', 'ye']
  },
  {
    key: 'D',
    name: 'Kessa Lune 成都站',
    summary: '两场体育场演唱会，固定秀费。已经演完、结算、清算，项目已经结束。',
    background:
      '艺人拿固定秀费，票房的好坏由项目方和投资人承担。两场演完之后结算：先付艺人和场馆，项目方拿可分配收入的 20%，剩下的归股东（投资人和项目方跟投）。结算之后全体股东确认清算，账上的钱按持股分完，项目结束。',
    owner: 'yaoshi',
    sbu: 'CT1',
    // 走到结束：结算完之后发起方提出清算，每个股东确认，执行完项目自动结束。
    target: 'closed',
    parameters: [
      ['净票房收入', 90_062_000],
      ['净赞助和补贴', 13_411_000],
      ['场馆与制作', 24_000_000],
      ['宣发与票务', 8_115_000],
      ['运营及其他', 9_000_000],
      ['税费（估）', 4_854_000],
      ['演出前要垫的钱（不计入账）', 67_410_000]
    ],
    parties: [
      ['艺人方', 'xingyu'],
      ['场馆方', 'xiling'],
      ['项目方提成', 'yaoshi']
    ],
    ownStake: ['项目方跟投', 100_000, 135],
    offer: {
      role: '投资人',
      unitPrice: 100_000,
      units: 540,
      note: '用于演出前的垫付：艺人定金、场馆定金、制作和宣发。',
      subscribers: [
        ['qishan', 300],
        ['yuchuan', 180],
        ['qin', 60]
      ]
    },
    periods: [{ label: '两场演出结算', revenue: 103_473_000, cost: 75_969_000, end: 'settled' }]
  },
  {
    key: 'E',
    name: 'Oriel Kade 深圳站',
    summary: '三场体育馆演唱会，艺人拿保底秀费加票房分成。各方正在签约。',
    background: '艺人和项目方一起承担票房。认购已经募满，合约已生成，还有几方没签。',
    owner: 'chaoyu',
    sbu: 'CT2',
    target: 'signing',
    quantity: ['shows', 3],
    parameters: [
      // 这一条跟着场次变：模板的基准是 2 场，这里填的是 2 场的数，改成 3 场后页面上是它的 1.5 倍。
      ['净票房收入', 23_586_000],
      ['净赞助和补贴', 3_360_000],
      ['艺人保底秀费与票房分成', 12_000_000],
      ['场馆与制作', 12_500_000],
      ['宣发与票务', 4_553_000],
      ['运营及其他', 5_000_000],
      ['税费（估）', 702_000],
      ['演出前要垫的钱（不计入账）', 22_113_000]
    ],
    roles: [
      ['艺人方', '12000000'],
      ['场馆方', '6000000']
    ],
    parties: [
      ['艺人方', 'xingyu'],
      ['场馆方', 'xiling'],
      ['项目方提成', 'chaoyu']
    ],
    ownStake: ['项目方跟投', 100_000, 44],
    offer: {
      role: '投资人',
      unitPrice: 100_000,
      units: 177,
      note: '用于演出前的垫付。',
      subscribers: [
        ['yuchuan', 100],
        ['he', 30],
        ['qin', 47]
      ]
    },
    signedBy: ['chaoyu', 'yuchuan', 'xingyu']
  },
  {
    key: 'F',
    name: '河西星澜网球馆',
    summary: '商场顶层一家老网球馆要转手，打算接下来改造。正在找运营团队和投资人。',
    background: '场地方已经谈定，愿意把租金降到每月 11.8 万。还缺运营团队和投资人。',
    owner: 'chengwan',
    sbu: 'TN1',
    target: 'forming',
    parameters: [['场地租金', 118_000]],
    roles: [['场地方', '118000']],
    parties: [['场地方', 'binhe']],
    applicants: [['ye', '我带过两家馆的教练团队，想聊聊运营团队这个角色。']],
    followers: ['qin', 'su']
  },
  {
    key: 'G',
    name: '钱塘云栖室内网球中心',
    summary: '第二家自建室内中心。方案已经发出，等各方确认。',
    background: '条件线下已经谈定，发起方把它录成了第一版方案，各方逐项确认之后进入募资。',
    owner: 'tinglan',
    sbu: 'TN2',
    target: 'confirming',
    parties: [
      ['场地方', 'yunqi'],
      ['运营团队', 'tinglan'],
      ['发起方', 'tinglan']
    ],
    confirmedBy: ['tinglan']
  },
  {
    key: 'H',
    name: '松江九峰气膜网球公园',
    summary: '气膜已经下单。合约全部签完，各方的钱和场地正在到位。',
    background: '投资人的钱一部分已经到账，场地已经交付，还差一位投资人的出资。',
    owner: 'langqiao',
    sbu: 'TN3',
    target: 'funded',
    parameters: [['气膜保险与年检', 4_500]],
    share: ['30', 150],
    parties: [
      ['场地方', 'yunqi'],
      ['运营团队', 'ye'],
      ['发起方', 'langqiao']
    ],
    offer: {
      role: '投资人',
      unitPrice: 10_000,
      units: 150,
      note: '用于气膜、地基、面层和配套。',
      subscribers: [
        ['qishan', 100],
        ['he', 50]
      ]
    },
    deliveredBy: ['qishan', 'yunqi'],
    verifiedFor: ['qishan']
  },
  {
    key: 'I',
    name: 'Mira Solen 杭州站',
    summary: '两场体育场演唱会，保底秀费加票房分成。正在募资。',
    background: '艺人和场馆已经谈定。现在开放投资人这个角色的认购。',
    owner: 'yaoshi',
    sbu: 'CT2',
    target: 'funding',
    parties: [
      ['艺人方', 'xingyu'],
      ['场馆方', 'xiling'],
      ['项目方提成', 'yaoshi']
    ],
    ownStake: ['项目方跟投', 100_000, 93],
    offer: {
      role: '投资人',
      unitPrice: 100_000,
      units: 370,
      note: '用于演出前的垫付：艺人保底、场馆定金、制作和宣发。',
      subscribers: [['yuchuan', 120]]
    },
    followers: ['he', 'lin']
  },
  {
    key: 'J',
    name: '城南旧厂房网球训练营',
    summary: '不照任何现成的模型：按学员数算账的青少年训练营。发起人自己从零搭的账。',
    background: '生意库里没有现成的模型，所以规模、收支和各方条款都是发起人自己填的。',
    owner: 'zhou',
    own: {
      quantity: { key: 'students', label: '学员数', unit: '人', value: 60 },
      parameters: [
        ['学费收入', 'revenue', 180_000, '元 / 月', 'assumption', 'students'],
        ['场地租金', 'cost', 35_000, '元 / 月', 'fact'],
        ['教练课时费', 'cost', 72_000, '元 / 月', 'assumption', 'students'],
        ['器材与保险', 'cost', null, '元 / 月', 'todo']
      ],
      roles: [
        {
          name: '场地方',
          category: 'resource',
          stage: 'cost',
          reward: 'fixed',
          amount: 35_000,
          priority: 10,
          basis: '每月固定租金，已含在成本里'
        },
        {
          name: '教练团队',
          category: 'labor',
          stage: 'cost',
          reward: 'fixed',
          amount: 72_000,
          priority: 20,
          basis: '按课时结算，已含在成本里'
        },
        {
          name: '发起方',
          category: 'coordination',
          stage: 'distribution',
          reward: 'residual',
          priority: 40,
          basis: '付完各方之后剩下的归发起方：发起方持股',
          equityUnits: 1
        }
      ]
    },
    target: 'forming',
    followers: ['ye']
  },
  {
    key: 'L',
    name: '苏州湾室内网球中心',
    summary: '还在草稿里，没有公开。',
    background: '',
    owner: 'chengwan',
    sbu: 'TN2',
    target: 'draft'
  }
]

type PostKind = 'supply' | 'demand' | 'update'
/** 广场帖子：谁发的、类型、标题、正文、关联的项目、关联的角色。 */
const POSTS: [string, PostKind, string, string, string?, string?][] = [
  [
    'chengwan',
    'demand',
    '河西星澜网球馆找运营团队',
    '4 片室内场地，会员基础在。想找带过整馆的教练团队，按月包干。',
    'F',
    '运营团队'
  ],
  [
    'chengwan',
    'demand',
    '河西星澜网球馆找投资人',
    '改造投入 40 多万，投资人按出资比例持股，并按可分配收入分成。条款写在项目里。',
    'F',
    '投资人'
  ],
  [
    'langqiao',
    'demand',
    '青浦朗桥气膜网球中心还差 98 份',
    '每份 1 万，按出资比例持股，并按可分配收入分成。认购在项目的募资页。',
    'C',
    '投资人'
  ],
  [
    'yaoshi',
    'demand',
    'Mira Solen 杭州站开放认购',
    '每份 10 万，用于演出前的垫付。演出后一次结清。',
    'I',
    '投资人'
  ],
  [
    'tinglan',
    'demand',
    '钱塘云栖室内网球中心方案已发出',
    '等场地方确认。确认完就开放认购，有兴趣的可以先关注。',
    'G',
    '投资人'
  ],
  [
    'zhou',
    'demand',
    '青少年训练营找合作的学校和教练',
    '按学员数算账，不照现成的模型。想找两位青训教练。',
    'J',
    '教练团队'
  ],
  ['binhe', 'supply', '城西有一处 2,400 平的商场顶层空间', '层高 9 米，无柱。之前做过羽毛球馆，可以长租。'],
  ['yunqi', 'supply', '园区里有一块 3,000 平的硬化空地', '可以搭气膜，水电到位。希望找长期经营的团队。'],
  [
    'ye',
    'supply',
    '教练团队 6 人，可以整馆托管',
    '带过两家室内馆，青训和成人课都能排。按月包干或保底加提成都可以谈。'
  ],
  ['qin', 'supply', '个人资金，想找按月分账的线下生意', '单个项目 10 到 60 万。看重账清楚、按月能对上。'],
  [
    'qishan',
    'supply',
    '栖山产业投资：文体类线下项目',
    '单个项目 30 到 300 万，按营业收入分成或按出资占比分都可以。'
  ],
  ['yuchuan', 'supply', '屿川文化投资：现场演出', '只做有明确场次和结算日的演出，演出后一次结清。'],
  [
    'xingyu',
    'supply',
    '星屿艺人经纪：可以谈 2027 年的档期',
    '体育馆和体育场级别都有。固定秀费或保底加分成都可以。'
  ],
  ['xiling', 'supply', '西岭场馆运营：万人馆档期', '2027 年上半年还有 6 个周末。可以按场租或者参与分成。'],
  [
    'tang',
    'demand',
    '想在社区里开一个 2 片的小网球馆',
    '刚注册，还在了解。有没有人做过这种小馆，想请教一下账怎么算。'
  ],
  [
    'chengwan',
    'update',
    '建邺澄湾室内网球馆：10 月已分账',
    '营业收入 57.9 万，各方已确认，这一期已经分完。',
    'A'
  ],
  [
    'yaoshi',
    'update',
    'Kessa Lune 成都站已清算',
    '两场演完，这一期已经结算；全体股东确认之后做了清算，账上的钱按持股分完，项目结束。',
    'D'
  ],
  ['langqiao', 'update', '松江九峰气膜网球公园：合约全部签完', '场地已交付，投资人的钱正在到位。', 'H']
]

type Category = RoleSpec['category']
/** 互评：在哪个项目里、谁评、评谁、评他的哪一类角色、几星、评语。只有分过账的项目里的评价算数。 */
const RATINGS: [string, string, string, Category, number, string][] = [
  ['D', 'yaoshi', 'xingyu', 'labor', 5, '两场都按时到场，彩排配合得很好。'],
  ['D', 'yaoshi', 'xiling', 'resource', 4, '场馆保障到位，进场时间比约定晚了半天。'],
  ['D', 'qishan', 'yaoshi', 'coordination', 5, '账很清楚，结算单和合约对得上。'],
  ['D', 'yuchuan', 'yaoshi', 'coordination', 4, '执行稳，赞助回款比计划慢了一些。'],
  ['D', 'xingyu', 'yaoshi', 'coordination', 5, '秀费按约定时间到账。'],
  ['D', 'qin', 'yaoshi', 'coordination', 4, '第一次投演出，过程讲得明白。'],
  ['D', 'xiling', 'yaoshi', 'coordination', 4, '沟通顺畅。'],
  ['A', 'chengwan', 'binhe', 'resource', 5, '场地交付干净，物业配合。'],
  ['A', 'chengwan', 'ye', 'labor', 5, '接手两个月把课排满了。'],
  ['A', 'qin', 'chengwan', 'coordination', 5, '每个月的账都能对上。'],
  ['A', 'ye', 'chengwan', 'coordination', 4, '包干按月结，没有拖过。'],
  ['A', 'qishan', 'chengwan', 'coordination', 4, '爬坡比预期慢一点，但数据给得及时。']
]

// ------------------------------------------------------------------ 执行：工具

function fail(message: string): never {
  console.error(`\n灌入中断：${message}`)
  process.exit(1)
}

function need<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) {
    fail(`找不到${what}`)
  }
  return value
}

/** 把一段文字写成 SQL 里的字符串。 */
function quote(text: string): string {
  return `'${text.replaceAll("'", "''")}'`
}

/** 用 wrangler 在本地库上执行一条写入。只用于演示名单和运营人员名单这两张没有页面的表。 */
function writeLocal(sql: string): void {
  execFileSync('npx', ['wrangler', 'd1', 'execute', DATABASE_NAME, '--local', '--command', sql], {
    encoding: 'utf8',
    env: { ...process.env, CI: '1' },
    stdio: ['ignore', 'pipe', 'pipe']
  })
}

let database: DatabaseSync | null = null

/** 以只读方式打开本地库。只用来取编号和最后的核对，不写。 */
function openDatabase(): void {
  const directory = `${D1_DIRECTORY}/miniflare-D1DatabaseObject`
  const file = readdirSync(directory).find((name) => name.endsWith('.sqlite') && !name.startsWith('metadata'))
  database = new DatabaseSync(`${directory}/${need(file, '本地数据库文件')}`, { readOnly: true })
}

type Value = string | number
function rows(sql: string, ...values: Value[]): Record<string, unknown>[] {
  return need(database, '数据库连接')
    .prepare(sql)
    .all(...values) as Record<string, unknown>[]
}

/** 查一个值。查不到时返回 null。 */
function find(sql: string, ...values: Value[]): string | null {
  const first = rows(sql, ...values)[0]
  const value = first === undefined ? undefined : Object.values(first)[0]
  return value === undefined || value === null ? null : String(value)
}

/** 查一个值。查不到就中断：后面的步骤都要用它。 */
function lookup(what: string, sql: string, ...values: Value[]): string {
  return need(find(sql, ...values), what)
}

function count(sql: string, ...values: Value[]): number {
  return Number(lookup('计数', sql, ...values))
}

/** 失败页面上那句提示，方便看出是哪条规则拦住了。 */
function reasonOf(page: string): string {
  const notice = /data-notice="(?:error|warning)"[\s\S]{0,900}/.exec(page)?.[0] ?? ''
  const invalid = /data-field="invalid"[\s\S]{0,900}/.exec(page)?.[0] ?? ''
  const text = `${notice} ${invalid}`
    .replace(/<[^>]*>/g, ' ')
    .replace(/^[^>]*>/, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text === '' ? '页面上没有给出原因' : text.slice(0, 220)
}

async function send(cookie: string | null, path: string, fields: Record<string, string>): Promise<Response> {
  return await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    body: new URLSearchParams(fields),
    headers: cookie === null ? {} : { cookie },
    redirect: 'manual'
  })
}

/**
 * 提交一张表单，并确认它办成了。
 *
 * 站点的规矩是：办成了跳转（303），没办成原页重显（422）。被门槛挡住时也是跳转，
 * 只是跳去登录或认证页，所以这两种跳转单独认出来，当作没办成。
 * @returns 跳转去的地址
 */
async function submit(cookie: string, path: string, fields: Record<string, string>): Promise<string> {
  const response = await send(cookie, path, fields)
  const location = response.headers.get('location') ?? ''
  const bounced =
    location.startsWith('/login') || (location.startsWith('/verify') && !path.startsWith('/verify'))
  if (response.status !== 303 || bounced) {
    const reason = bounced ? '被带去登录或认证了' : reasonOf(await response.text())
    fail(
      `${path} 没有办成（${response.status} ${location}）：${reason}\n提交的内容：${JSON.stringify(fields)}`
    )
  }
  return location
}

/** 走一遍真实的登录：要验证码、从页面上读出模拟显示的验证码、提交。第一次用这个号码就是注册。 */
async function signIn(phone: string): Promise<string> {
  const asked = await send(null, '/login', { phone })
  const codePage = asked.headers.get('location')
  if (asked.status !== 303 || codePage === null) {
    fail(`${phone} 要验证码没有成功（${asked.status}）`)
  }
  const page = await (await fetch(`${BASE_URL}${codePage}`)).text()
  const id = /name="id" value="([^"]+)"/.exec(page)?.[1]
  const code = /data-simulated-code[^>]*>(\d+)</.exec(page)?.[1]
  const response = await send(null, '/login/code', {
    id: need(id, '验证码编号'),
    code: need(code, '页面上的验证码')
  })
  const session = response.headers
    .getSetCookie()
    .map((line) => /dc_session=([^;]+)/.exec(line)?.[1])
    .find((value) => value !== undefined && value !== '')
  if (response.status !== 303 || session === undefined) {
    fail(`${phone} 登录没有成功（${response.status}）`)
  }
  return `dc_session=${session}`
}

/** 一个校验位算得对的身份证号。号码是编的，只为了过格式校验。 */
function idNumberOf(index: number): string {
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
  const month = String(1 + (index % 12)).padStart(2, '0')
  const day = String(1 + ((index * 7) % 28)).padStart(2, '0')
  const body = `110105${1970 + index}${month}${day}${String(100 + index)}`
  const sum = weights.reduce((total, weight, at) => total + Number(body.charAt(at)) * weight, 0)
  return `${body}${'10X98765432'.charAt(sum % 11)}`
}

/** 一个校验位算得对的统一社会信用代码。同样是编的。 */
function creditCodeOf(index: number): string {
  const chars = '0123456789ABCDEFGHJKLMNPQRTUWXY'
  const weights = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28]
  const body = `91110105${String(700000000 + index * 1013)}`
  const sum = weights.reduce((total, weight, at) => total + chars.indexOf(body.charAt(at)) * weight, 0)
  return `${body}${chars.charAt((31 - (sum % 31)) % 31)}`
}

// ------------------------------------------------------------------ 执行：身份

type Account = { phone: string; cookie: string; acting: string }
type Identity = { account: Account; subjectId: string; name: string }

const identities = new Map<string, Identity>()
const keyBySubject = new Map<string, string>()
let staffCookie = ''

function identityOf(key: string): Identity {
  return need(identities.get(key), `身份 ${key}`)
}

function remember(key: string, identity: Identity): void {
  identities.set(key, identity)
  keyBySubject.set(identity.subjectId, key)
}

/** 以某个身份办一件事。一个账户有几个身份时，先切到要用的那个。 */
async function act(key: string, path: string, fields: Record<string, string>): Promise<string> {
  const identity = identityOf(key)
  if (identity.account.acting !== identity.subjectId) {
    await submit(identity.account.cookie, '/identity', { subject: identity.subjectId })
    identity.account.acting = identity.subjectId
  }
  return await submit(identity.account.cookie, path, fields)
}

/** 这个手机号最近提交的那份认证申请。 */
function latestRequestOf(phone: string): string {
  return lookup(
    `${phone} 的认证申请`,
    `SELECT r.id FROM verification_requests AS r
       JOIN accounts AS a ON a.id = r.submitted_by_account_id
      WHERE a.phone = ? ORDER BY r.submitted_at DESC, r.rowid DESC LIMIT 1`,
    phone
  )
}

async function approve(phone: string): Promise<void> {
  await submit(staffCookie, `/admin/verifications/${latestRequestOf(phone)}/approve`, { note: '' })
}

function phoneOf(index: number): string {
  return String(FIRST_DEMO_PHONE + index)
}

async function seedPeople(): Promise<void> {
  let companyIndex = 0
  for (const [index, person] of PEOPLE.entries()) {
    const phone = phoneOf(index)
    const cookie = await signIn(phone)
    const subjectId = lookup(
      `${person.name} 的个人身份`,
      `SELECT s.id FROM subjects AS s JOIN accounts AS a ON a.id = s.owner_account_id
        WHERE a.phone = ? AND s.kind = 'person'`,
      phone
    )
    const account: Account = { phone, cookie, acting: subjectId }
    remember(person.key, { account, subjectId, name: person.name })
    await submit(cookie, '/me/account/name', { name: person.name })

    if (person.level !== 'registered') {
      await submit(cookie, '/verify/person', { legalName: person.name, idNumber: idNumberOf(index) })
    }
    if (person.level === 'rejected') {
      await submit(staffCookie, `/admin/verifications/${latestRequestOf(phone)}/reject`, {
        note: '证件号码和姓名对不上，请核对后重新提交。'
      })
    }
    if (person.level === 'onboarded') {
      await approve(phone)
      await submit(cookie, '/verify/onboard', {})
    }

    for (const company of person.companies ?? []) {
      companyIndex += 1
      await submit(cookie, '/me/account/companies', { name: company.name })
      const companyId = lookup(
        company.name,
        `SELECT id FROM subjects WHERE kind = 'company' AND name = ?
            AND created_by_account_id = (SELECT id FROM accounts WHERE phone = ?)`,
        company.name,
        phone
      )
      remember(company.key, { account, subjectId: companyId, name: company.name })
      // 企业认证和开户都要以这家企业的名义办。
      await act(company.key, '/verify/company', {
        creditCode: creditCodeOf(companyIndex),
        legalRepresentative: person.name
      })
      if (company.level === 'onboarded') {
        await approve(phone)
        await act(company.key, '/verify/onboard', {})
      }
    }
    console.log(
      `  ${person.name}（${person.note}）${(person.companies ?? []).map((item) => ` + ${item.name}`).join('')}`
    )
  }
}

// ------------------------------------------------------------------ 执行：生意库

const TEMPLATES = '/admin/templates'
/** 店型的标识 → 最新一版已发布模板的编号。 */
const latestVersion = new Map<string, string>()

async function fillDraft(sbuId: string, spec: TemplateSpec): Promise<string> {
  const location = await submit(staffCookie, `${TEMPLATES}/drafts`, {
    sbuId,
    summary: spec.summary,
    note: spec.note,
    settlementMode: spec.mode
  })
  const versionId = need(/\/admin\/templates\/([0-9a-f-]{36})/.exec(location)?.[1], '新建的草稿')
  await submit(staffCookie, `${TEMPLATES}/${versionId}/quantities`, {
    key: spec.quantity.key,
    label: spec.quantity.label,
    unit: spec.quantity.unit,
    value: String(spec.quantity.value),
    position: '0'
  })
  for (const [position, [label, flow, amount, unit, source, driver]] of spec.parameters.entries()) {
    await submit(staffCookie, `${TEMPLATES}/${versionId}/parameters`, {
      label,
      kind: 'money',
      // 待补的不填数：待补不当作零。
      value: amount === null ? '' : String(amount),
      unit,
      source,
      flow,
      driver: driver ?? '',
      period: '',
      position: String(position)
    })
  }
  if (spec.share !== undefined) {
    await submit(staffCookie, `${TEMPLATES}/${versionId}/capital/share`, {
      sharePercent: spec.share.percent,
      shareTotalUnits: String(spec.share.totalUnits)
    })
  }
  for (const [position, role] of spec.roles.entries()) {
    await submit(staffCookie, `${TEMPLATES}/${versionId}/roles`, {
      name: role.name,
      category: role.category,
      reward: role.reward,
      stage: role.stage,
      priority: String(role.priority),
      amount: role.amount === undefined ? '' : String(role.amount),
      percent: role.percent ?? '',
      base: role.base ?? '',
      weight: role.weight === undefined ? '' : String(role.weight),
      shareUnits: String(role.shareUnits ?? 0),
      equityUnits: String(role.equityUnits ?? 0),
      basis: role.basis,
      contribution: role.contribution,
      benefit: role.benefit,
      position: String(position)
    })
  }
  return versionId
}

async function seedLibrary(): Promise<void> {
  await submit(staffCookie, `${TEMPLATES}/sectors`, { ...SECTOR, position: '0' })
  const sectorId = lookup('行业', 'SELECT id FROM sectors WHERE slug = ?', SECTOR.slug)
  for (const [unitPosition, unit] of UNITS.entries()) {
    await submit(staffCookie, `${TEMPLATES}/business-units`, {
      sectorId,
      slug: unit.slug,
      name: unit.name,
      summary: unit.summary,
      position: String(unitPosition)
    })
    const buId = lookup(
      unit.name,
      'SELECT id FROM business_units WHERE sector_id = ? AND slug = ?',
      sectorId,
      unit.slug
    )
    for (const [sbuPosition, sbu] of unit.sbus.entries()) {
      await submit(staffCookie, `${TEMPLATES}/sbus`, {
        buId,
        slug: sbu.slug,
        name: sbu.name,
        summary: sbu.summary,
        position: String(sbuPosition)
      })
      const sbuId = lookup(sbu.name, 'SELECT id FROM sbus WHERE bu_id = ? AND slug = ?', buId, sbu.slug)
      for (const version of sbu.versions) {
        const versionId = await fillDraft(sbuId, version)
        await submit(staffCookie, `${TEMPLATES}/${versionId}/publish`, {})
        latestVersion.set(sbu.key, versionId)
      }
      if (sbu.draft !== undefined) {
        await fillDraft(sbuId, sbu.draft)
      }
      console.log(
        `  ${unit.name} / ${sbu.name}：${sbu.versions.length} 版已发布${sbu.draft === undefined ? '' : '，另有 1 份草稿'}`
      )
    }
  }
}

// ------------------------------------------------------------------ 执行：项目

const projectIds = new Map<string, string>()

function projectIdOf(key: string): string {
  return need(projectIds.get(key), `项目 ${key}`)
}

function roleOf(projectId: string, name: string): { id: string; reward: string } {
  const found = need(
    rows('SELECT id, reward FROM project_roles WHERE project_id = ? AND name = ?', projectId, name)[0],
    `角色「${name}」`
  )
  return { id: String(found['id']), reward: String(found['reward']) }
}

/** 库里的一个主体编号是演示数据里的哪个身份。 */
function keyOf(subjectId: unknown): string {
  return need(keyBySubject.get(String(subjectId)), `编号 ${String(subjectId)} 对应的身份`)
}

/** 这个项目里承担了角色的全部身份。 */
function participantsOf(projectId: string): string[] {
  return rows('SELECT DISTINCT subject_id FROM project_participations WHERE project_id = ?', projectId).map(
    (row) => keyOf(row['subject_id'])
  )
}

/** 把线下谈定的结果录进来：套用一个模型再改数，或者自己从零搭。 */
async function buildModel(spec: ProjectSpec, projectId: string): Promise<void> {
  const model = `/p/${projectId}/model`
  if (spec.sbu !== undefined) {
    await act(spec.owner, `${model}/apply`, {
      templateVersionId: need(latestVersion.get(spec.sbu), `店型 ${spec.sbu} 的已发布版本`)
    })
  }
  if (spec.own !== undefined) {
    const own = spec.own
    await act(spec.owner, `${model}/quantities`, {
      key: own.quantity.key,
      label: own.quantity.label,
      unit: own.quantity.unit,
      value: String(own.quantity.value)
    })
    for (const [label, flow, amount, unit, source, driver] of own.parameters) {
      await act(spec.owner, `${model}/parameters`, {
        label,
        flow,
        amount: amount === null ? '' : String(amount),
        unit,
        source,
        driver: driver ?? '',
        period: ''
      })
    }
    for (const role of own.roles) {
      await act(spec.owner, `${model}/roles`, {
        name: role.name,
        category: role.category,
        stage: role.stage,
        reward: role.reward,
        amount: role.amount === undefined ? '' : String(role.amount),
        percent: '',
        base: '',
        priority: String(role.priority),
        basis: role.basis,
        contribution: '',
        benefit: ''
      })
      if (role.equityUnits !== undefined) {
        await act(spec.owner, `${model}/roles/rights`, {
          roleId: roleOf(projectId, role.name).id,
          shareUnits: '0',
          equityUnits: String(role.equityUnits)
        })
      }
    }
  }
  if (spec.quantity !== undefined) {
    await act(spec.owner, `${model}/quantities/set`, {
      key: spec.quantity[0],
      value: String(spec.quantity[1])
    })
  }
  for (const [label, amount] of spec.parameters ?? []) {
    const parameterId = lookup(
      `参数「${label}」`,
      'SELECT id FROM project_parameters WHERE project_id = ? AND label = ?',
      projectId,
      label
    )
    await act(spec.owner, `${model}/parameters/set`, { parameterId, amount: String(amount) })
  }
  for (const [name, value] of spec.roles ?? []) {
    const role = roleOf(projectId, name)
    await act(spec.owner, `${model}/roles/set`, { roleId: role.id, reward: role.reward, value })
  }
  if (spec.share !== undefined) {
    await act(spec.owner, `${model}/capital/share`, {
      sharePercent: spec.share[0],
      shareTotalUnits: String(spec.share[1])
    })
  }
}

/** 发起方发一张邀请，对方凭它加入。这是真实路径：线下谈好之后，对方再进到平台上来。 */
async function bringIn(
  spec: ProjectSpec,
  projectId: string,
  key: string,
  joined: Set<string>
): Promise<void> {
  if (key === spec.owner || joined.has(key)) {
    return
  }
  await act(spec.owner, `/p/${projectId}/invites`, {
    note: `邀请${identityOf(key).name}`.slice(0, 60),
    roleId: ''
  })
  const code = lookup(
    '邀请码',
    `SELECT code FROM project_invites WHERE project_id = ? AND revoked_at IS NULL
      ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    projectId
  )
  await act(key, `/p/${projectId}/join/${code}`, {})
  joined.add(key)
}

/** 发起方把谈定的结果定格成一版方案。 */
async function publishProposal(spec: ProjectSpec, projectId: string, summary: string): Promise<void> {
  await act(spec.owner, `/p/${projectId}/proposal/versions`, { summary })
}

/** 这几方逐项确认当前这一版方案：认可要做的事，认可拿到的利。 */
async function confirmProposal(projectId: string, keys: string[]): Promise<void> {
  const versionId = lookup(
    '当前的方案版本',
    `SELECT id FROM proposal_versions WHERE project_id = ? AND status = 'published'`,
    projectId
  )
  for (const key of keys) {
    for (const kind of ['work', 'benefit']) {
      await act(key, `/p/${projectId}/proposal/confirmations`, { versionId, kind, note: '' })
    }
  }
}

/** 开一份要约，让人认购。stop 为真时认完就停止认购。 */
async function runOffer(
  spec: ProjectSpec,
  projectId: string,
  offer: OfferSpec,
  stop: boolean
): Promise<void> {
  const role = roleOf(projectId, offer.role)
  await act(spec.owner, `/p/${projectId}/funding/offers`, {
    roleId: role.id,
    unitPriceYuan: String(offer.unitPrice),
    totalUnits: String(offer.units),
    minUnits: '1',
    closesAt: '2027-06-30',
    note: offer.note
  })
  const offerId = lookup(
    '要约',
    'SELECT id FROM funding_offers WHERE project_id = ? AND role_id = ?',
    projectId,
    role.id
  )
  for (const [key, units] of offer.subscribers) {
    await act(key, `/p/${projectId}/funding/subscribe`, { offerId, units: String(units), note: '' })
  }
  if (stop) {
    await act(spec.owner, `/p/${projectId}/funding/close`, { offerId })
  }
}

/** 走完一个结算期：开期、录经营数据、核算、各方确认、分配。 */
async function runPeriod(spec: ProjectSpec, projectId: string, period: PeriodSpec): Promise<void> {
  const base = `/p/${projectId}/settlement`
  await act(spec.owner, `${base}/periods`, { label: period.label })
  const periodId = lookup(
    '结算期',
    'SELECT id FROM settlement_periods WHERE project_id = ? ORDER BY sequence DESC LIMIT 1',
    projectId
  )
  await act(spec.owner, `${base}/figures`, {
    periodId,
    revenueYuan: String(period.revenue),
    costYuan: String(period.cost),
    source: '门店系统导出，发起方录入（演示数据）'
  })
  await act(spec.owner, `${base}/compute`, { periodId })
  if (period.plan !== undefined) {
    // 把「线下谈定」的办法录成实付方案：这一期的收入不够付成本的那一截，由约好的那个角色先少拿。
    // 差多少照库里的数算，不在这里另写一个数。
    const lines = rows(
      'SELECT id, role_name, stage, amount_cents FROM payout_lines WHERE period_id = ?',
      periodId
    )
    const due = lines.reduce((sum, line) => sum + Number(line['amount_cents']), 0)
    const costStage = lines
      .filter((line) => line['stage'] === 'cost')
      .reduce((sum, line) => sum + Number(line['amount_cents']), 0)
    const expense = Math.max(0, period.cost * 100 - costStage)
    const surplus = count(
      `SELECT COALESCE(SUM(CASE direction WHEN 'in' THEN amount_cents ELSE -amount_cents END), 0)
         FROM ledger_entries WHERE project_id = ? AND kind <> 'contribution'`,
      projectId
    )
    const shortfall = due + expense - period.revenue * 100 - surplus
    const fields: Record<string, string> = {
      periodId,
      payoutIds: lines.map((line) => String(line['id'])).join(','),
      note: period.plan.note
    }
    for (const line of lines) {
      const amount = Number(line['amount_cents'])
      const pay = line['role_name'] === period.plan.defer ? amount - shortfall : amount
      fields[`pay_${String(line['id'])}`] = String(pay / 100)
      fields[`rest_${String(line['id'])}`] = 'deferred'
    }
    await act(spec.owner, `${base}/plan`, fields)
  }
  for (const line of rows('SELECT id, subject_id FROM payout_lines WHERE period_id = ?', periodId)) {
    const key = keyOf(line['subject_id'])
    const disputes = period.dispute !== undefined && period.dispute[0] === key
    if (!disputes && period.agreed !== undefined && !period.agreed.includes(key)) {
      continue
    }
    await act(key, `${base}/respond`, {
      payoutId: String(line['id']),
      agree: disputes ? 'no' : 'yes',
      note: disputes ? (period.dispute?.[1] ?? '') : ''
    })
  }
  if (period.end === 'settled') {
    await act(spec.owner, `${base}/settle`, { periodId })
  }
}

async function advance(spec: ProjectSpec, projectId: string, stage: Stage): Promise<void> {
  await act(spec.owner, `/p/${projectId}/advance`, { stage })
}

/** 项目外的人：申请加入的、关注的。 */
async function addOnlookers(spec: ProjectSpec, projectId: string): Promise<void> {
  for (const [key, note] of spec.applicants ?? []) {
    await act(key, `/p/${projectId}/apply`, { note })
  }
  for (const key of spec.followers ?? []) {
    await act(key, `/p/${projectId}/follow`, {})
  }
}

/**
 * 把一个项目从发起一路走到它该停的那个阶段。
 * 每一步都是页面上本来就有的那个动作，顺序也和真实的项目一样。
 */
async function runProject(spec: ProjectSpec): Promise<void> {
  const reaches = (stage: Stage) => MAIN_LINE.indexOf(spec.target) >= MAIN_LINE.indexOf(stage)
  const location = await act(spec.owner, '/projects/new', {
    name: spec.name,
    summary: spec.summary,
    background: spec.background
  })
  const projectId = need(/^\/p\/([0-9a-f-]{36})/.exec(location)?.[1], `新建的项目「${spec.name}」`)
  projectIds.set(spec.key, projectId)
  await buildModel(spec, projectId)
  if (!reaches('forming')) {
    return
  }

  // 组局：公开发布，把线下谈好的各方请进来，各就各位。
  await act(spec.owner, `/p/${projectId}/publish`, { visibility: 'public' })
  const joined = new Set<string>()
  const parties = spec.parties ?? []
  for (const [roleName, key] of parties) {
    await bringIn(spec, projectId, key, joined)
    await act(spec.owner, `/p/${projectId}/roles/participations`, {
      roleId: roleOf(projectId, roleName).id,
      subjectId: identityOf(key).subjectId,
      units: '1',
      note: ''
    })
  }
  if (!reaches('confirming')) {
    await addOnlookers(spec, projectId)
    return
  }

  // 确认：先把谈定的结果发布成第一版方案，再进入确认——进入确认的条件就是有一版方案
  // （docs/PRE-SETTING.md 第 4.1 节）。然后已经就位的各方逐项确认。
  await publishProposal(spec, projectId, '第一版：把线下谈定的条件录成方案。')
  await advance(spec, projectId, 'confirming')
  await confirmProposal(projectId, spec.confirmedBy ?? [...new Set(parties.map(([, key]) => key))])
  if (!reaches('funding')) {
    await addOnlookers(spec, projectId)
    return
  }

  // 募资：发起方自己出的那一份先认满；投资人那一份开放认购。
  await advance(spec, projectId, 'funding')
  const pastFunding = reaches('signing')
  if (spec.ownStake !== undefined) {
    const [role, unitPrice, units] = spec.ownStake
    await runOffer(
      spec,
      projectId,
      { role, unitPrice, units, note: '项目方自己出的那一部分。', subscribers: [[spec.owner, units]] },
      true
    )
  }
  if (spec.offer !== undefined) {
    await runOffer(spec, projectId, spec.offer, pastFunding)
  }
  if (!pastFunding) {
    await addOnlookers(spec, projectId)
    return
  }

  // 签约：认购的人进来之后方案要出第二版，所有人重新确认，再按它生成合约。
  await publishProposal(spec, projectId, '第二版：认购结束，把认购的各方和份数写进方案。')
  await confirmProposal(projectId, participantsOf(projectId))
  await advance(spec, projectId, 'signing')
  await act(spec.owner, `/p/${projectId}/contracts/generate`, {})
  for (const contract of rows(
    `SELECT id, subject_id FROM contracts WHERE project_id = ? AND status = 'pending'`,
    projectId
  )) {
    const key = keyOf(contract['subject_id'])
    if (spec.signedBy === undefined || spec.signedBy.includes(key)) {
      await act(key, `/p/${projectId}/contracts/sign`, { contractId: String(contract['id']) })
    }
  }
  if (!reaches('funded')) {
    await addOnlookers(spec, projectId)
    return
  }

  // 到位：开项目账户，列出各方应到位的，各方交付，发起方核验。
  await advance(spec, projectId, 'funded')
  await act(spec.owner, `/p/${projectId}/ledger/account`, {})
  await act(spec.owner, `/p/${projectId}/ledger/list`, {})
  for (const item of rows('SELECT id, subject_id FROM contributions WHERE project_id = ?', projectId)) {
    const key = keyOf(item['subject_id'])
    const contributionId = String(item['id'])
    if (spec.deliveredBy !== undefined && !spec.deliveredBy.includes(key)) {
      continue
    }
    await act(key, `/p/${projectId}/ledger/deliver`, { contributionId, note: '' })
    if (spec.verifiedFor === undefined || spec.verifiedFor.includes(key)) {
      await act(spec.owner, `/p/${projectId}/ledger/verify`, { contributionId })
    }
  }
  if (!reaches('operating')) {
    await addOnlookers(spec, projectId)
    return
  }

  // 运营：一期一期走账。
  await advance(spec, projectId, 'operating')
  for (const period of spec.periods ?? []) {
    await runPeriod(spec, projectId, period)
  }
  // 互评：合作过的人互相留一句评价。
  for (const [, rater, rated, category, stars, note] of RATINGS.filter((rating) => rating[0] === spec.key)) {
    await act(rater, `/p/${projectId}/ratings`, {
      ratedSubjectId: identityOf(rated).subjectId,
      category,
      stars: String(stars),
      note
    })
  }
  if (reaches('closed')) {
    await liquidateProject(spec, projectId)
    return
  }
  await addOnlookers(spec, projectId)
}

/**
 * 项目结束前的清算：发起方提出，每个股东本人确认，发起方执行。
 * 账上还有钱时项目不能直接推进到结束，执行完清算项目自己进入结束。
 */
async function liquidateProject(spec: ProjectSpec, projectId: string): Promise<void> {
  const base = `/p/${projectId}/settlement/resolutions`
  await act(spec.owner, base, { kind: 'liquidation', note: '' })
  const pending = rows(
    `SELECT l.id, l.subject_id FROM equity_resolution_lines AS l
       JOIN equity_resolutions AS r ON r.id = l.resolution_id
      WHERE r.project_id = ? AND r.status = 'proposed' AND l.status = 'pending'`,
    projectId
  )
  for (const line of pending) {
    await act(keyOf(line['subject_id']), `${base}/respond`, {
      lineId: String(line['id']),
      agree: 'yes',
      note: ''
    })
  }
  await act(spec.owner, `${base}/execute`, {})
}

async function seedPosts(): Promise<void> {
  for (const [key, kind, title, body, projectKey, roleName] of POSTS) {
    const projectId = projectKey === undefined ? '' : projectIdOf(projectKey)
    const roleId = roleName === undefined ? '' : roleOf(projectId, roleName).id
    const location = await act(key, '/plaza/posts', { kind, title, body, projectId, roleId })
    // 广场发帖没办成时也是跳转，只是带的提示不同，所以这里单独认一下。
    if (!location.includes('notice=posted')) {
      fail(`帖子「${title}」没有发出去：${location}`)
    }
  }
}

// ------------------------------------------------------------------ 执行：准备、核对、入口

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

async function waitForSite(): Promise<void> {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    try {
      const response = await fetch(`${BASE_URL}/api/health`)
      if (response.ok) {
        return
      }
    } catch {
      // 站点还没起来，接着等。
    }
    await sleep(1000)
  }
  fail(`站点一直没有起来：${BASE_URL}`)
}

/** 登记演示手机号和运营人员。这两张名单站点上没有页面能改，只能直接写。 */
function writeLists(): void {
  const at = quote(new Date().toISOString())
  const demo = [
    `(${quote(STAFF_PHONE)}, ${quote('演示数据脚本用的运营人员')}, ${at})`,
    ...PEOPLE.map(
      (person, index) => `(${quote(phoneOf(index))}, ${quote(`${person.name}：${person.note}`)}, ${at})`
    )
  ]
  writeLocal(`INSERT OR IGNORE INTO demo_phones (phone, note, created_at) VALUES ${demo.join(', ')}`)
  writeLocal(
    `INSERT INTO staff (phone, note, created_at) VALUES
       (${quote(STAFF_PHONE)}, ${quote('演示数据脚本用的运营人员')}, ${at}),
       (${quote(OWNER_STAFF_PHONE)}, ${quote('Sam')}, ${at})
     ON CONFLICT (phone) DO UPDATE SET note = excluded.note`
  )
}

/** 把本地库清空重建。站点要先停下来：它开着库文件，删不干净。 */
function resetDatabase(): void {
  execFileSync('pm2', ['stop', 'webapp'], { stdio: 'ignore' })
  rmSync(D1_DIRECTORY, { recursive: true, force: true })
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', DATABASE_NAME, '--local'], {
    env: { ...process.env, CI: '1' },
    stdio: ['ignore', 'ignore', 'inherit']
  })
}

/** 灌完之后数一遍：数目和上面写的内容对不上，说明有哪一步悄悄没办成。 */
function verify(): void {
  const expected: [string, number, number][] = [
    [
      '演示身份（个人）',
      count(`SELECT COUNT(*) FROM subjects WHERE is_demo = 1 AND kind = 'person'`),
      PEOPLE.length + 1
    ],
    [
      '演示身份（企业）',
      count(`SELECT COUNT(*) FROM subjects WHERE is_demo = 1 AND kind = 'company'`),
      PEOPLE.reduce((sum, person) => sum + (person.companies?.length ?? 0), 0)
    ],
    [
      '已开户的身份',
      count(`SELECT COUNT(*) FROM subjects WHERE level = 'onboarded'`),
      PEOPLE.filter((person) => person.level === 'onboarded').length +
        PEOPLE.flatMap((person) => person.companies ?? []).filter((company) => company.level === 'onboarded')
          .length
    ],
    ['店型', count('SELECT COUNT(*) FROM sbus'), UNITS.reduce((sum, unit) => sum + unit.sbus.length, 0)],
    [
      '已发布的模板版本',
      count(`SELECT COUNT(*) FROM template_versions WHERE status = 'published'`),
      UNITS.flatMap((unit) => unit.sbus).reduce((sum, sbu) => sum + sbu.versions.length, 0)
    ],
    ['项目', count('SELECT COUNT(*) FROM projects'), PROJECTS.length],
    ['不是演示的项目', count('SELECT COUNT(*) FROM projects WHERE is_demo = 0'), 0],
    ...MAIN_LINE.map((stage): [string, number, number] => [
      `停在「${stage}」的项目`,
      count('SELECT COUNT(*) FROM projects WHERE stage = ?', stage),
      PROJECTS.filter((project) => project.target === stage).length
    ]),
    [
      '已分完的结算期',
      count(`SELECT COUNT(*) FROM settlement_periods WHERE status = 'settled'`),
      PROJECTS.flatMap((project) => project.periods ?? []).filter((period) => period.end === 'settled').length
    ],
    [
      '执行完的清算（应等于结束的项目数）',
      count(`SELECT COUNT(*) FROM equity_resolutions WHERE kind = 'liquidation' AND status = 'done'`),
      PROJECTS.filter((project) => project.target === 'closed').length
    ],
    [
      '结束的项目里账上还有钱的',
      count(
        `SELECT COUNT(*) FROM projects AS p WHERE p.stage = 'closed'
            AND (SELECT COALESCE(SUM(CASE e.direction WHEN 'in' THEN e.amount_cents ELSE -e.amount_cents END), 0)
                   FROM ledger_entries AS e WHERE e.project_id = p.id) <> 0`
      ),
      0
    ],
    [
      '结算期',
      count('SELECT COUNT(*) FROM settlement_periods'),
      PROJECTS.flatMap((project) => project.periods ?? []).length
    ],
    [
      '出资到位的流水（应等于已核验的现金出资笔数）',
      count(`SELECT COUNT(*) FROM ledger_entries WHERE kind = 'contribution'`),
      count(
        `SELECT COUNT(*) FROM contributions WHERE kind = 'cash' AND status = 'verified' AND amount_cents > 0`
      )
    ],
    [
      '出资到位的流水合计（元，应等于已核验的现金出资合计）',
      count(`SELECT COALESCE(SUM(amount_cents), 0) / 100 FROM ledger_entries WHERE kind = 'contribution'`),
      count(
        `SELECT COALESCE(SUM(amount_cents), 0) / 100 FROM contributions WHERE kind = 'cash' AND status = 'verified'`
      )
    ],
    [
      // 清算会把投入款也分还给各方，所以结束的项目不算在内。
      '经营收款结余为负的项目（不算已经清算结束的）',
      count(
        `SELECT COUNT(*) FROM (
           SELECT project_id FROM ledger_entries WHERE kind <> 'contribution'
              AND project_id NOT IN (SELECT id FROM projects WHERE stage = 'closed')
            GROUP BY project_id
           HAVING SUM(CASE direction WHEN 'in' THEN amount_cents ELSE -amount_cents END) < 0)`
      ),
      0
    ],
    [
      '照各方谈定的方案付的结算期',
      count('SELECT COUNT(*) FROM settlement_periods WHERE plan_at IS NOT NULL'),
      PROJECTS.flatMap((project) => project.periods ?? []).filter((period) => period.plan !== undefined)
        .length
    ],
    ['记过的欠款', count('SELECT COUNT(*) FROM payout_debts'), 1],
    [
      '没有任何角色持股的项目',
      count(
        `SELECT COUNT(*) FROM projects AS p
          WHERE NOT EXISTS (SELECT 1 FROM project_roles WHERE project_id = p.id AND equity_units > 0)`
      ),
      0
    ],
    [
      '核算过、却没有照三类权益算的结算期',
      count(
        `SELECT COUNT(*) FROM settlement_periods
          WHERE status <> 'collecting' AND (distributable_cents IS NULL OR to_equity_cents IS NULL)`
      ),
      0
    ],
    [
      '各股东的数加起来和「本期归股东」对不上的结算期',
      count(
        `SELECT COUNT(*) FROM settlement_periods AS d
          WHERE d.status <> 'collecting'
            AND d.to_equity_cents <>
                (SELECT COALESCE(SUM(equity_cents), 0) FROM payout_lines WHERE period_id = d.id)`
      ),
      0
    ],
    [
      '台账上还有按旧办法记成「分配」的付款',
      count(`SELECT COUNT(*) FROM ledger_entries WHERE nature = 'distribution'`),
      0
    ],
    [
      '还没补完的欠款（下一期有利润，应当已经补上）',
      count(`SELECT COUNT(*) FROM payout_debts WHERE status = 'open'`),
      0
    ],
    [
      '照旧方案签下的合约',
      count(
        `SELECT COUNT(*) FROM contract_signatures AS g
           JOIN contracts AS c ON c.id = g.contract_id
           JOIN proposal_versions AS v ON v.id = c.version_id
          WHERE v.status <> 'published'`
      ),
      0
    ],
    ['广场帖子', count('SELECT COUNT(*) FROM plaza_posts'), POSTS.length],
    ['互评', count('SELECT COUNT(*) FROM peer_ratings'), RATINGS.length]
  ]
  let wrong = 0
  for (const [label, actual, wanted] of expected) {
    const ok = actual === wanted
    wrong += ok ? 0 : 1
    console.log(`  ${ok ? '对' : '错'}  ${label}：${actual}${ok ? '' : `（应为 ${wanted}）`}`)
  }
  if (wrong > 0) {
    fail(`有 ${wrong} 项数目对不上。`)
  }
}

async function main(): Promise<void> {
  const reset = process.argv.includes('--reset')
  if (reset) {
    console.log('清空本地库并重建……')
    resetDatabase()
  } else {
    openDatabase()
    if (count('SELECT COUNT(*) FROM demo_phones') > 0) {
      fail('库里已经有演示数据了。要重灌请用 npm run seed:reset（会清空本地库）。')
    }
  }
  writeLists()
  if (reset) {
    execFileSync('pm2', ['start', 'webapp'], { stdio: 'ignore' })
  }
  await waitForSite()
  openDatabase()

  staffCookie = await signIn(STAFF_PHONE)
  console.log('一、人和企业')
  await seedPeople()
  console.log('二、生意库')
  await seedLibrary()
  console.log('三、项目')
  for (const spec of PROJECTS) {
    await runProject(spec)
    console.log(`  ${spec.name} → ${spec.target}`)
  }
  console.log('四、广场')
  await seedPosts()
  console.log(`  ${POSTS.length} 条帖子`)
  console.log('五、核对')
  verify()

  console.log('\n灌好了。可以用下面的手机号登录（验证码就显示在登录页上）：')
  for (const [index, person] of PEOPLE.entries()) {
    const companies = (person.companies ?? []).map((company) => company.name).join('、')
    console.log(
      `  ${phoneOf(index)}  ${person.name}  ${person.note}${companies === '' ? '' : `  可切换到：${companies}`}`
    )
  }
  console.log(`  ${OWNER_STAFF_PHONE}  运营后台（Sam）`)
}

await main()
