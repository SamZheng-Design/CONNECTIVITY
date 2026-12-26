/**
 * 工程图登记表：系统。
 *
 * 照平台的五个模块来分（docs/WORKFLOW.md DR-067）：身份、商业、利益、合约、清结算，
 * 加上五个模块共用的 Connectivity 底座。规则引擎和工程支撑是代码的层，单独列在后面。
 * 顺序即工程图上从上到下的顺序，也是一个项目从头走到尾的顺序。
 */
import type { SystemDefinition } from './types'

export const SYSTEMS: SystemDefinition[] = [
  {
    id: 'identity',
    name: '身份',
    summary: '一个人怎样进入平台、证明自己是谁、能代表谁，以及在平台上积累下来的履约记录和评价。'
  },
  {
    id: 'business',
    name: '商业',
    summary: '这门生意本身成不成立：生意库里的模板，和项目自己的经营账。先不管谁参与、怎么分。'
  },
  {
    id: 'interest',
    name: '利益',
    summary: '几方参与、各出什么、各得什么：角色与参与、方案与确认、募资与认购。'
  },
  {
    id: 'contract',
    name: '合约',
    summary: '把谈定的条件落成合约并签署，然后兑现投入：出资、交付、核验。'
  },
  {
    id: 'clearing',
    name: '清结算',
    summary: '实际发生了什么、该分多少、付没付到：按期结算、各方确认、执行分配，以及分红和清算。'
  },
  {
    id: 'foundation',
    name: 'Connectivity 底座',
    summary:
      '五个模块共用的部分：项目和个人的工作台、通知、首页、广场和关于页、运营后台，以及请求处理、外部服务接口、通用组件和页面外壳。'
  },
  {
    id: 'engines',
    name: '规则引擎',
    summary:
      '纯计算与规则。不碰数据库、网络和页面，服务端与浏览器共用同一份代码。各模块的算法都在这里：经营账、条款与分账、阶段流转、权限、积分。'
  },
  {
    id: 'engineering',
    name: '工程支撑',
    summary:
      '保证工程质量和可定位性的部分：应用入口、健康检查、工程图、组件陈列、质量闸门、运行与同步、构建与配置、演示数据。'
  }
]
