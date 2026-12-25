/**
 * 项目功能的对外出口。其他功能只能从这里引用本功能。
 *
 * projectRoutes    项目页、发起项目、邀请入口的网址
 * PROJECT_PATHS    本功能的网址
 * ProjectCardGrid  项目卡片，首页、生意库、个人看板共用
 * ProjectTabs      项目页签，项目的八个页面共用
 *
 * 下面几样供首页和个人主页使用：
 * getFeed            首页项目流
 * getBoard           个人看板：按参与方式分组
 * getProjectsOfSbu   一个店型下已经公开的项目
 * createProject      建一个项目。供「apply 一个模板」这条路使用
 * projectEventStatement  往项目动态里记一条的语句。供别的功能把自己的写入和这一条放进同一批
 */
export { ProjectCard, ProjectCardGrid } from './components/ProjectCard'
export { ProjectTabs } from './components/ProjectTabs'
export { PROJECT_PATHS } from './paths'
export {
  advanceStatement as projectAdvanceStatement,
  insertEventStatement as projectEventStatement,
  setTemplateStatement as projectTemplateStatement
} from './repo'
export { projectRoutes } from './routes'
export {
  BOARD_LIMIT,
  createProject,
  FEED_LIMIT,
  getBoard,
  getFeed,
  getProject,
  getProjectsOfSbu,
  roleOf
} from './service'
export type { BoardGroup, ProjectCard as ProjectCardData, ProjectView } from './service'
