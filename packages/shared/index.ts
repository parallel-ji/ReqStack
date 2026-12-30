export type ModelOption = { modelKey: string; name: string }
export const states: Record<string, string> = { PENDING: '待跟进', IN_PROGRESS: '跟进中', DONE: '已完成' }
export const moves: Record<string, string[]> = {
  PENDING: ['IN_PROGRESS', 'DONE'],
  IN_PROGRESS: ['DONE'],
  DONE: ['IN_PROGRESS'],
}
export const workflowDefaults = {
  autoStart: true,
  directDone: true,
  reopen: true,
  requireNote: false,
  requireHoldReason: true,
  requireReviewDate: true,
  allowLinks: true,
}
export type Workflow = Record<keyof typeof workflowDefaults, boolean> & { requiredFields: string[] }
export const completionFields: Record<string, string> = {
  title: '标题',
  domainId: '业务板块',
  type: '需求类型',
  submitterName: '需求提出人',
  ownerId: '负责人',
  priority: '优先级',
}
export function workflow(c: Record<string, number>): Workflow {
  const flags = { ...workflowDefaults }
  for (const k of Object.keys(flags) as (keyof typeof flags)[])
    flags[k] = c['workflow.' + k] === undefined ? flags[k] : !!c['workflow.' + k]
  return {
    ...flags,
    requiredFields: Object.keys(completionFields).filter((k) => c['workflow.field.' + k] !== 0),
  }
}
export const priorities: Record<string, string> = { P0: '紧急', P1: '高', P2: '中', P3: '低' }
export const risks: Record<string, string> = { HIGH: '高风险', MEDIUM: '一般风险', NONE: '无风险' }
export const permissionLabels: Record<string, string> = {
  admin: '系统管理',
  manage: '需求管理',
  submit: '提报需求',
  view_all: '查看全需求池',
  handle_own: '处理本人负责需求',
}
export const tasks: Record<string, string> = {
  overdue: '已逾期',
  today: '今日跟进',
  soon: '即将到期',
  claim: '待认领',
  missing: '待补齐',
  stale: '长期未跟进',
  hold: '已挂起',
}
export const scopes = ['read', 'create', 'analyze', 'link', 'attach', 'export']
export const day = (date: Date | string = new Date()) =>
  new Date(+new Date(date) + 28800000).toISOString().slice(0, 10)
export const shift = (days: number) => day(new Date(Date.now() + days * 86400000))
export type Row = Record<string, any>
export function missing(r: Row, keys = Object.keys(completionFields)) {
  return keys.filter((k) => !r[k]).map((k) => completionFields[k])
}
export function reminders(r: Row, config: Record<string, number>, today = day()) {
  const gaps = missing(r, workflow(config).requiredFields),
    todos: string[] = []
  const due = r.plannedOnlineDate || r.expectedOnlineDate
  const delta = (s: string) => (Date.parse(s) - Date.parse(today)) / 86400000
  let overdueDays = 0
  if (!r.deletedAt && r.status !== 'DONE') {
    if (!r.ownerId) todos.push('claim')
    if (gaps.length) todos.push('missing')
    if (due && delta(due) >= 0 && delta(due) <= (config.soon ?? 3)) todos.push('soon')
    if (due) overdueDays = Math.max(0, -delta(due))
    if (r.nextFollowUpAt === today) todos.push('today')
    if (r.nextFollowUpAt) overdueDays = Math.max(overdueDays, -delta(r.nextFollowUpAt))
    if (overdueDays > 0) todos.push('overdue')
    if (r.lastFollowUpAt && -delta(day(r.lastFollowUpAt)) >= (config.stale ?? 7)) todos.push('stale')
    if (r.isHeld) todos.push('hold')
  }
  return { gaps, todos, overdueDays, due }
}
export function suggestions(p: Row, domains: Row[], dict: Row[]) {
  const entries: Row = {
    title: p.suggestedTitle,
    description: p.summary,
    goal: p.goals?.join('\n'),
    domainId: domains.find((d) => d.name === p.businessDomain)?.id,
    type: dict.find((d) => d.kind === 'type' && d.name === p.requirementType)?.code,
    priority: p.suggestedPriority,
    risk: p.risk?.level,
    riskDesc: p.risk?.description,
    workload: p.estimatedWorkload,
    evaluationSummary: p.evaluation,
  }
  return Object.fromEntries(Object.entries(entries).filter(([, value]) => value != null && value !== ''))
}
export interface ProgressInput {
  version: number
  content: string
  occurredOn?: string
  conclusion?: string
  nextStep?: string | null
  nextFollowUpAt?: string | null
}
export interface RecapScope {
  period: 'week' | 'month'
  scope?: 'mine' | 'team'
  domainId?: string
  ownerId?: string
}
export interface ReportRange extends RecapScope {
  from: string
  to: string
}
export interface ScheduleInput extends RecapScope {
  weekday: number
  clock: string
  enabled: boolean
  id?: string
  version?: number
}
export interface InitialProgress {
  content: string
  occurredOn?: string
}
export interface CreateRequirement {
  collaboratorIds?: string[]
  title: string
  originalContent?: string
  description?: string | null
  goal?: string | null
  remark?: string | null
  expectedOnlineDate?: string | null
  priority?: string
  tagIds?: string[]
  nextStep?: string | null
  nextFollowUpAt?: string | null
  risk?: string | null
  riskDesc?: string | null
  workload?: number | null
  evaluationSummary?: string | null
  initialProgress?: InitialProgress
  domainId?: string
  type?: string
  ownerId?: string
  submitterId?: string
  submitterName?: string
  externalId?: string
  autoAnalyze?: boolean
}
export interface Requirement extends CreateRequirement {
  analysisSkipped?: string
  aiState?: string
  businessFeedback?: string
  id: string
  reqNo: string
  title: string
  originalContent: string
  status: 'PENDING' | 'IN_PROGRESS' | 'DONE'
  moves: ('IN_PROGRESS' | 'DONE')[]
  isHeld: boolean
  holdReason?: string | null
  plannedOnlineDate: string | null
  completionType: string | null
  completionName: string | null
  countsAsDelivery: boolean
  closedAt: string | null
  deliveredAt: string | null
  reason?: string | null
  canPlan: boolean
  canLink: boolean
  version: number
  updatedAt: string
  gaps: string[]
  todos: string[]
}
export interface AiProgressCall {
  id: string
  name: string
  effect: string
  state: string
  startedAt: string
  elapsedMs: number | null
  durationMs: number | null
}
export interface AiProgressRun {
  scene: string
  state: string
  agentName?: string
  modelName?: string
  startedAt: string
  elapsedMs: number | null
  durationMs: number | null
  error: string | null
  calls: AiProgressCall[]
}
export interface AiProgressTask {
  id: string
  state: string
  sourceVersion: number
  current: boolean
  createdAt: string
  elapsedMs: number | null
  durationMs: number | null
  error: string | null
  runs: AiProgressRun[]
}
export interface AiProgress {
  aiState: string
  task: AiProgressTask | null
}
export interface Page<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
  nextCursor?: string
}
