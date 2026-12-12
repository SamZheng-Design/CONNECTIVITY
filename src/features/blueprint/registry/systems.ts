/**
 * 工程图登记表：系统。
 * 顺序即工程图上从上到下的顺序：上面是用户看得见的，下面是支撑它们的。
 */
import type { SystemDefinition } from './types'

export const SYSTEMS: SystemDefinition[] = [
  {
    id: 'public',
    name: '公共层',
    summary: '不登录就能看到的部分：项目流、生意库、广场、关于。'
  },
  {
    id: 'account',
    name: '账户层',
    summary: '一个人怎样进入平台、证明自己是谁、看到自己的事。'
  },
  {
    id: 'project',
    name: '项目层',
    summary: '围绕一个项目的全过程：发起、组局、确认、募资、签约、到位、结算。'
  },
  {
    id: 'trust',
    name: '声誉',
    summary: '把履约记录变成可以查看的积分、名片和平台业绩。'
  },
  {
    id: 'operations',
    name: '运营后台',
    summary: 'DeepConnect 运营人员维护模板、审核认证和上架、管理内容。'
  },
  {
    id: 'engines',
    name: '规则引擎',
    summary: '纯计算与规则。不碰数据库、网络和页面，服务端与浏览器共用同一份代码。'
  },
  {
    id: 'foundation',
    name: '通用底座',
    summary: '所有功能共用的基础件：请求处理、外部服务接口、设计变量与通用组件、页面外壳。'
  },
  {
    id: 'engineering',
    name: '工程支撑',
    summary:
      '保证工程质量和可定位性的部分：应用入口、健康检查、工程图、组件陈列、质量闸门、运行与同步、构建与配置。'
  }
]
