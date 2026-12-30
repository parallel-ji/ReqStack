import type {
  AiProgress,
  Page,
  Requirement,
  CreateRequirement,
  Row,
  ProgressInput,
  ReportRange,
  ScheduleInput,
  Workflow,
} from '../shared'
export class ReqClient {
  constructor(
    private token: () => string,
    private fail: (reason: string, code: number) => void = () => {},
    private root = '/api/v1/',
  ) {}
  async request<T = any>(
    path: string,
    body?: unknown,
    method = body ? 'POST' : 'GET',
    binary = false,
    key?: string,
    silent = false,
  ): Promise<T> {
    const form = body instanceof FormData
    const response = await fetch(this.root + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + this.token(),
        ...(form ? {} : { 'Content-Type': 'application/json' }),
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: form ? body : JSON.stringify(body),
    }).catch(() => null)
    if (response?.ok && binary) return (await response.blob()) as T
    const envelope = await response?.json().catch(() => null)
    if (!response?.ok || !envelope) {
      const msg = envelope?.message || '连接失败，请检查服务状态'
      const status = response?.status || 0
      const error = Object.assign(new Error(msg), { status })
      if (!silent || status === 401) this.fail(msg, status)
      throw error
    }
    return envelope.data
  }
  list = (params: Record<string, string>) =>
    this.request<Page<Requirement>>('requirements?' + new URLSearchParams(params))
  create = (data: CreateRequirement, key?: string) =>
    this.request<Requirement>('requirements', data, 'POST', false, key)
  detail = (id: string) => this.request<Requirement & Row>('requirements/' + id)
  analyze = (id: string, version: number) =>
    this.request<{ id: string; state: string }>('requirements/' + id + '/analyze', { version })
  aiProgress = (id: string) =>
    this.request<AiProgress>('requirements/' + id + '/ai-progress', undefined, 'GET', false, undefined, true)
  publishFeedback = (id: string, version: number, content: string) =>
    this.request<Requirement>('requirements/' + id + '/feedback', { version, content })
  update = (id: string, version: number, patch: Partial<CreateRequirement>) =>
    this.request<Requirement>('requirements/' + id, { ...patch, version }, 'PATCH')
  upload = (id: string, version: number, file: File, followUpId?: string) => {
    const body = new FormData()
    body.append('file', file)
    body.append('version', String(version))
    if (followUpId) body.append('followUpId', followUpId)
    return this.request('requirements/' + id + '/attachments', body)
  }
  timeline = (id: string, cursor = '') =>
    this.request<{ items: Row[]; total: number; nextCursor: string | null }>(
      'requirements/' + id + '/timeline?cursor=' + encodeURIComponent(cursor),
    )
  addProgress = (id: string, b: ProgressInput, key?: string) =>
    this.request<Requirement & { entryId: string }>(
      'requirements/' + id + '/follow-ups',
      b,
      'POST',
      false,
      key,
    )
  plan = (
    id: string,
    b: Pick<ProgressInput, 'version' | 'nextStep' | 'nextFollowUpAt'> & { plannedOnlineDate?: string | null },
  ) => this.request<Requirement>('requirements/' + id + '/follow-up-plan', b, 'PATCH')
  share = (id: string, entryId: string, version: number) =>
    this.request<Requirement>('requirements/' + id + '/follow-ups/' + entryId + '/share', { version })
  recap = (q: ReportRange) =>
    this.request<{ items: Row[]; counts: Record<string, number> }>('recaps?' + new URLSearchParams({ ...q }))
  createReport = (b: ReportRange) => this.request<{ id: string; state: string }>('reports', b)
  report = (id: string) => this.request<Row>('reports/' + id)
  updateReport = (id: string, version: number, body: string) =>
    this.request<Row>('reports/' + id, { version, body }, 'PATCH')
  saveSchedule = (s: ScheduleInput) => this.request<{ id: string }>('report-schedules', s)
  hold = (
    id: string,
    b: { version: number; isHeld: boolean; holdReason?: string; nextFollowUpAt?: string | null },
  ) => this.request<Requirement>('requirements/' + id + '/hold', b, 'PATCH')
  saveWorkflow = (settings: Workflow) => this.request<Workflow>('admin/workflow', settings)
  link = (id: string, b: { version?: number; ticket: string; url: string }, key?: string) =>
    this.request<{ id: string; ticket: string; url: string }>(
      'requirements/' + id + '/external-links',
      b,
      'POST',
      false,
      key,
    )
  transition = (
    id: string,
    version: number,
    status: 'IN_PROGRESS' | 'DONE',
    options: { completionType?: string; reason?: string } = {},
  ) => this.request<Requirement>('requirements/' + id + '/transitions', { ...options, status, version })
}
