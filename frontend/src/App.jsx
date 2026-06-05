import { useState, useRef, useEffect } from 'react'
import './App.css'

const API = ''

const EXAMPLES = [
  'Build a CRM with login, contacts, dashboard, role-based access, and premium plan with payments.',
  'Create an e-commerce store with product listings, cart, Stripe checkout, and admin inventory panel.',
  'Build a project management tool like Trello with boards, lists, cards, and team members.',
  'SaaS invoicing app for freelancers — create invoices, track payments, manage clients.',
]

const STAGES = [
  { key: 'stage1', label: 'Intent Extraction' },
  { key: 'stage2', label: 'System Design' },
  { key: 'stage3', label: 'Schema Generation' },
  { key: 'stage4', label: 'Validation + Repair' },
  { key: 'stage5', label: 'Refinement' },
  { key: 'runtime', label: 'Runtime Simulation' },
]

export default function App() {
  const [prompt, setPrompt] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [jobId, setJobId] = useState(null)
  const [activeTab, setActiveTab] = useState('overview')
  const [stageStatus, setStageStatus] = useState({})
  const [codeTab, setCodeTab] = useState('sql')
  const pollRef = useRef(null)

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current) }, [])

  async function generate() {
    if (!prompt.trim() || loading) return
    setLoading(true)
    setResult(null)
    setSelectedFile(null)
    setStageStatus({})
    setActiveTab('overview')

    const init = {}
    STAGES.forEach(s => { init[s.key] = 'waiting' })
    setStageStatus(init)

    try {
      const res = await fetch(`${API}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      })
      const { job_id } = await res.json()
      setJobId(job_id)

      let stageIdx = 0
      const stageTimer = setInterval(() => {
        if (stageIdx < STAGES.length) {
          const key = STAGES[stageIdx].key
          setStageStatus(prev => ({ ...prev, [key]: 'running' }))
          if (stageIdx > 0) {
            const prevKey = STAGES[stageIdx - 1].key
            setStageStatus(prev => ({ ...prev, [prevKey]: 'done' }))
          }
          stageIdx++
        }
      }, 3500)

      pollRef.current = setInterval(async () => {
        const poll = await fetch(`${API}/jobs/${job_id}`)
        const data = await poll.json()
        if (data.status !== 'running') {
          clearInterval(pollRef.current)
          clearInterval(stageTimer)
          const done = {}
          STAGES.forEach(s => { done[s.key] = data.status === 'error' ? 'error' : 'done' })
          setStageStatus(done)
          setResult(data)
          setLoading(false)
          if (data.code) {
            const files = Object.keys(data.code)
            setSelectedFile(files[0] || null)
          }
        }
      }, 2000)
    } catch (err) {
      setResult({ status: 'error', error: err.message })
      setLoading(false)
    }
  }

  async function handleModify() {
    if (!modifyInput.trim() || !jobId) return
    setModifying(true)
    try {
      const res = await fetch(`${API}/modify/${jobId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction: modifyInput }),
      })
      const data = await res.json()
      if (data.status === 'success') {
        setResult(data.job)
        setModifyInput('')
      }
    } catch (err) {
      alert('Modify failed: ' + err.message)
    }
    setModifying(false)
  }

  const tabs = result ? [
    { id: 'overview', label: 'Overview' },
    { id: 'intent', label: 'Intent', count: result.intent?.core_features?.length },
    { id: 'design', label: 'Design', count: result.design?.entities?.length },
    { id: 'api', label: 'API', count: result.apiSchema?.endpoints?.length },
    { id: 'ui', label: 'UI', count: result.uiSchema?.pages?.length },
    { id: 'db', label: 'Database', count: result.dbSchema?.tables?.length },
    { id: 'auth', label: 'Auth' },
    { id: 'validate', label: 'Validation', count: result.validation?.issues?.length },
    { id: 'runtime', label: 'Runtime' },
    { id: 'raw', label: 'Raw JSON' },
  ] : []

  return (
    <div className="app">
      <header className="header">
        <span className="header-logo">⚡ AppCompiler</span>
        <span className="header-sub">NL → Validated App Schema → Runnable Code</span>
        <span className="header-badge">Multi-Stage Pipeline · OpenRouter Free</span>
      </header>

      <div className="main">
        {/* Left Panel */}
        <div className="left-panel">
          <div className="prompt-section">
            <div className="prompt-label">App Description</div>
            <textarea
              className="prompt-textarea"
              placeholder={"Describe the app you want to build…\n\ne.g. Build a CRM with login, contacts, and role-based access."}
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && e.ctrlKey) generate() }}
            />
            <div className="prompt-actions">
              <button className="btn-generate" onClick={generate} disabled={loading || !prompt.trim()}>
                {loading ? <><div className="spinner" /> Generating…</> : '⚡ Generate App'}
              </button>
              <button className="btn-clear" onClick={() => { setPrompt(''); setResult(null); setStageStatus({}); setJobId(null) }}>
                Clear
              </button>
            </div>
          </div>

          <div className="pipeline-log">
            <div className="log-title">Pipeline Stages</div>
            {STAGES.map(s => {
              const st = stageStatus[s.key] || 'waiting'
              const icons = { done: '✓', running: '◎', error: '✗', waiting: '○' }
              return (
                <div key={s.key} className={`stage-item ${st}`}>
                  <span className="stage-icon">{icons[st]}</span>
                  <span className="stage-name">{s.label}</span>
                  {st === 'running' && <div className="spinner" style={{ width: 12, height: 12 }} />}
                </div>
              )
            })}

            {!loading && !result && (
              <div style={{ marginTop: 20 }}>
                <div className="log-title">Try an example</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {EXAMPLES.map((ex, i) => (
                    <div key={i} className="example-chip" style={{ borderRadius: 8, padding: '8px 12px', fontSize: 12 }}
                      onClick={() => setPrompt(ex)}>
                      {ex.slice(0, 65)}…
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {result?.meta && (
            <div className="meta-bar">
              <span className="meta-item"><strong>{result.meta.latency_ms}ms</strong></span>
              <span className="meta-item"><strong>${result.meta.total_cost_usd}</strong></span>
              <span className="meta-item"><strong>{result.meta.llm_calls}</strong> LLM</span>
              <span className="meta-item"><strong>{result.meta.files_generated || 0}</strong> files</span>
            </div>
          )}

          {/* ZIP Download */}
          {result?.status === 'success' && result?.code && jobId && (
            <div style={{ padding: '14px 24px', borderTop: '1px solid #1e2235' }}>
              <a href={`/download/${jobId}/zip`}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, background: 'linear-gradient(135deg, #059669, #047857)', color: 'white', textDecoration: 'none', borderRadius: 10, padding: '12px 20px', fontWeight: 700, fontSize: 14 }}>
                ⬇ Download App as ZIP
              </a>
              <div style={{ fontSize: 11, color: '#64748b', textAlign: 'center', marginTop: 6 }}>
                {Object.keys(result.code).length} files · ready to run
              </div>
            </div>
          )}

          {/* Chat-to-Modify */}
          {result?.status === 'success' && jobId && (
            <div style={{ padding: '14px 24px', borderTop: '1px solid #1e2235' }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 8 }}>Modify App</div>
              <textarea
                style={{ width: '100%', background: '#0f1117', border: '1px solid #2d3354', borderRadius: 8, color: '#e2e8f0', fontSize: 13, padding: 10, resize: 'vertical', minHeight: 60, fontFamily: 'inherit' }}
                placeholder="Add a search bar to the contacts page..."
                value={modifyInput}
                onChange={e => setModifyInput(e.target.value)}
              />
              <button onClick={handleModify} disabled={modifying || !modifyInput.trim()}
                style={{ marginTop: 8, width: '100%', background: '#1e2235', border: '1px solid #2d3354', borderRadius: 8, color: '#94a3b8', padding: '10px', fontSize: 13, cursor: 'pointer' }}>
                {modifying ? '⟳ Modifying...' : '✏ Apply Change'}
              </button>
            </div>
          )}
        </div>

        {/* Right Panel */}
        <div className="right-panel">
          {!result && !loading ? (
            <div className="output-area">
              <div className="empty-state">
                <div className="empty-icon">⚡</div>
                <div className="empty-title">Ready to compile</div>
                <div className="empty-sub">Describe your app on the left. The compiler generates a validated schema + real runnable code — Express, React, Prisma, Docker.</div>
                <div className="examples">
                  {EXAMPLES.map((ex, i) => (
                    <div key={i} className="example-chip" onClick={() => setPrompt(ex)}>
                      {ex.split(' ').slice(0, 5).join(' ')}…
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : result ? (
            <>
              <div className="tabs">
                {tabs.map(t => (
                  <button key={t.id} className={`tab ${activeTab === t.id ? 'active' : ''}`} onClick={() => setActiveTab(t.id)}>
                    {t.label}
                    {t.count != null && <span className="tab-badge">{t.count}</span>}
                  </button>
                ))}
              </div>
              <div className="output-area">
                {activeTab === 'overview' && <OverviewTab result={result} />}
                {activeTab === 'intent' && <JSONTab data={result.intent} />}
                {activeTab === 'design' && <DesignTab design={result.design} />}
                {activeTab === 'api' && <APITab api={result.apiSchema} />}
                {activeTab === 'ui' && <UITab ui={result.uiSchema} />}
                {activeTab === 'db' && <JSONTab data={result.dbSchema} />}
                {activeTab === 'auth' && <JSONTab data={result.authSchema} />}
                {activeTab === 'validate' && <ValidationTab validation={result.validation} />}
                {activeTab === 'runtime' && <RuntimeTab runtime={result.runtime} codeTab={codeTab} setCodeTab={setCodeTab} />}
                {activeTab === 'code' && <CodeFilesTab code={result.code} selectedFile={selectedFile} setSelectedFile={setSelectedFile} jobId={jobId} />}
                {activeTab === 'raw' && <JSONTab data={result} />}
              </div>
            </>
          ) : (
            <div className="output-area">
              <div className="empty-state">
                <div className="spinner" style={{ width: 40, height: 40, borderWidth: 3 }} />
                <div className="empty-title">Compiling your app…</div>
                <div className="empty-sub">Running 6-stage pipeline · ~2-3 minutes on free model</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Overview Tab ──────────────────────────────────────────────────────────────
function OverviewTab({ result }) {
  const { intent, design, apiSchema, uiSchema, dbSchema, validation, runtime, meta } = result
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
        <span className={`status-badge ${result.status}`}>
          {result.status === 'success' ? '✓ Success' : '✗ ' + result.status}
        </span>
        {intent?.app_name && <span style={{ fontSize: 20, fontWeight: 700, color: '#e2e8f0' }}>{intent.app_name}</span>}
        {intent?.app_type && <span style={{ fontSize: 13, color: '#64748b', background: '#1e2235', padding: '3px 10px', borderRadius: 20 }}>{intent.app_type}</span>}
        {result.error && <span style={{ color: '#f87171', fontSize: 13 }}>{result.error}</span>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
        {[
          { label: 'Entities', val: design?.entities?.length ?? '–' },
          { label: 'Endpoints', val: (apiSchema?.endpoints?.length ?? 0) + (apiSchema?.auth_endpoints?.length ?? 0) },
          { label: 'Pages', val: uiSchema?.pages?.length ?? '–' },
          { label: 'DB Tables', val: dbSchema?.tables?.length ?? '–' },
        ].map(c => (
          <div key={c.label} className="v-card blue">
            <div className="v-card-num">{c.val}</div>
            <div className="v-card-label">{c.label}</div>
          </div>
        ))}
      </div>

      {intent?.core_features?.length > 0 && (
        <>
          <div className="section-title">Core Features</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 24 }}>
            {intent.core_features.map((f, i) => (
              <span key={i} style={{ background: '#1e2235', border: '1px solid #2d3354', borderRadius: 6, padding: '4px 12px', fontSize: 13, color: '#c4b5fd' }}>{f}</span>
            ))}
          </div>
        </>
      )}

      {intent?.roles?.length > 0 && (
        <>
          <div className="section-title">Roles</div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
            {intent.roles.map((r, i) => (
              <span key={i} style={{ background: '#1a1530', border: '1px solid #4c1d95', borderRadius: 6, padding: '4px 12px', fontSize: 13, color: '#a78bfa' }}>{r}</span>
            ))}
          </div>
        </>
      )}

      {intent?.assumptions?.length > 0 && (
        <>
          <div className="section-title">Assumptions Made</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 24 }}>
            {intent.assumptions.map((a, i) => (
              <div key={i} style={{ fontSize: 13, color: '#94a3b8', padding: '8px 14px', background: '#1a1d27', borderRadius: 8, borderLeft: '3px solid #3d4266' }}>{a}</div>
            ))}
          </div>
        </>
      )}

      {meta && (
        <>
          <div className="section-title">Pipeline Metrics</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
            {[
              { label: 'Latency', val: meta.latency_ms + 'ms' },
              { label: 'Cost', val: '$' + meta.total_cost_usd },
              { label: 'LLM Calls', val: meta.llm_calls },
              { label: 'Files Gen.', val: meta.files_generated || 0 },
            ].map(m => (
              <div key={m.label} style={{ background: '#1a1d27', border: '1px solid #2d3354', borderRadius: 10, padding: 14, textAlign: 'center' }}>
                <div style={{ fontSize: 22, fontWeight: 700, color: '#a78bfa' }}>{m.val}</div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{m.label}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ── Design Tab ────────────────────────────────────────────────────────────────
function DesignTab({ design }) {
  if (!design) return <div style={{ color: '#64748b' }}>No design data</div>
  return (
    <div>
      <div className="section-title">Entities ({design.entities?.length})</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 24 }}>
        {(design.entities || []).map((e, i) => (
          <div key={i} style={{ background: '#1a1d27', border: '1px solid #2d3354', borderRadius: 10, padding: 16 }}>
            <div style={{ fontWeight: 700, color: '#c4b5fd', marginBottom: 10, fontSize: 15 }}>{e.name}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(e.fields || []).map((f, j) => (
                <span key={j} style={{ background: '#0f1117', border: '1px solid #2d3354', borderRadius: 5, padding: '3px 10px', fontSize: 12, color: '#94a3b8' }}>
                  <span style={{ color: '#7dd3fc' }}>{f.name}</span>
                  <span style={{ color: '#475569' }}>: {f.type}</span>
                  {f.required && <span style={{ color: '#f87171', marginLeft: 4 }}>*</span>}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="section-title">Pages ({design.pages?.length})</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {(design.pages || []).map((p, i) => (
          <div key={i} style={{ background: '#1a1d27', border: '1px solid #2d3354', borderRadius: 8, padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center' }}>
            <span style={{ color: '#7dd3fc', fontFamily: 'monospace', fontSize: 13, minWidth: 150 }}>{p.route}</span>
            <span style={{ color: '#e2e8f0', fontSize: 14, flex: 1 }}>{p.name}</span>
            <div style={{ display: 'flex', gap: 4 }}>
              {(p.access || []).map((r, j) => (
                <span key={j} style={{ background: '#1a1530', color: '#a78bfa', fontSize: 11, padding: '2px 8px', borderRadius: 4 }}>{r}</span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── API Tab ───────────────────────────────────────────────────────────────────
function APITab({ api }) {
  if (!api) return <div style={{ color: '#64748b' }}>No API data</div>
  const methodColor = { GET: '#4ade80', POST: '#fbbf24', PUT: '#60a5fa', PATCH: '#a78bfa', DELETE: '#f87171' }
  const allEndpoints = [
    ...(api.auth_endpoints || []).map(e => ({ ...e, _auth: true })),
    ...(api.endpoints || []),
  ]
  return (
    <div>
      <div className="section-title">Endpoints ({allEndpoints.length})</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {allEndpoints.map((ep, i) => (
          <div key={i} style={{ background: '#1a1d27', border: '1px solid #2d3354', borderRadius: 8, padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center' }}>
            <span style={{ color: methodColor[ep.method] || '#94a3b8', fontWeight: 700, fontSize: 12, width: 54, textAlign: 'center', background: '#0f1117', padding: '3px 6px', borderRadius: 4, fontFamily: 'monospace' }}>{ep.method}</span>
            <span style={{ color: '#7dd3fc', fontFamily: 'monospace', fontSize: 13, flex: 1 }}>{(api.base_path || '') + ep.path}</span>
            {ep.auth_required && <span style={{ fontSize: 11, background: '#1a1530', color: '#a78bfa', padding: '2px 8px', borderRadius: 4 }}>auth</span>}
            {ep.premium_required && <span style={{ fontSize: 11, background: '#1f1a10', color: '#fbbf24', padding: '2px 8px', borderRadius: 4 }}>premium</span>}
            {ep._auth && <span style={{ fontSize: 11, background: '#0d2818', color: '#4ade80', padding: '2px 8px', borderRadius: 4 }}>auth route</span>}
          </div>
        ))}
      </div>
    </div>
  )
}

// ── UI Tab ────────────────────────────────────────────────────────────────────
function UITab({ ui }) {
  if (!ui) return <div style={{ color: '#64748b' }}>No UI data</div>
  return (
    <div>
      <div className="section-title">Pages ({ui.pages?.length})</div>
      {(ui.pages || []).map((page, i) => (
        <div key={i} style={{ background: '#1a1d27', border: '1px solid #2d3354', borderRadius: 10, padding: 16, marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <span style={{ color: '#7dd3fc', fontFamily: 'monospace', fontSize: 13 }}>{page.route}</span>
            <span style={{ color: '#e2e8f0', fontWeight: 600 }}>{page.title || page.name}</span>
            {(page.access || []).map((r, j) => (
              <span key={j} style={{ fontSize: 11, background: '#1a1530', color: '#a78bfa', padding: '2px 8px', borderRadius: 4 }}>{r}</span>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(page.components || []).map((c, j) => (
              <div key={j} style={{ background: '#0f1117', border: '1px solid #2d3354', borderRadius: 6, padding: '6px 12px', fontSize: 12 }}>
                <span style={{ color: '#fbbf24' }}>{c.type}</span>
                {c.binds_to_api && <span style={{ color: '#475569', marginLeft: 6 }}>→ {c.binds_to_api}</span>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Validation Tab ────────────────────────────────────────────────────────────
function ValidationTab({ validation }) {
  if (!validation) return <div style={{ color: '#64748b' }}>No validation data</div>
  const errors = (validation.issues || []).filter(i => i.severity === 'error')
  const warnings = (validation.issues || []).filter(i => i.severity === 'warning')
  return (
    <div>
      <div className="validation-summary">
        <div className={`v-card ${validation.valid ? 'green' : 'red'}`}>
          <div className="v-card-num">{validation.valid ? '✓' : '✗'}</div>
          <div className="v-card-label">Status</div>
        </div>
        <div className="v-card red"><div className="v-card-num">{errors.length}</div><div className="v-card-label">Errors</div></div>
        <div className="v-card yellow"><div className="v-card-num">{warnings.length}</div><div className="v-card-label">Warnings</div></div>
        <div className="v-card green"><div className="v-card-num">{(validation.repairs || []).length}</div><div className="v-card-label">Repairs</div></div>
      </div>
      {errors.length > 0 && (
        <><div className="section-title">Errors</div>
          <div className="issue-list">{errors.map((issue, i) => (
            <div key={i} className="issue-item error">
              <span className="issue-layer">{issue.layer}</span>
              <span style={{ fontSize: 13 }}>{issue.msg}</span>
            </div>
          ))}</div></>
      )}
      {warnings.length > 0 && (
        <><div className="section-title">Warnings</div>
          <div className="issue-list">{warnings.map((issue, i) => (
            <div key={i} className="issue-item warning">
              <span className="issue-layer">{issue.layer}</span>
              <span style={{ fontSize: 13 }}>{issue.msg}</span>
            </div>
          ))}</div></>
      )}
      {(validation.repairs || []).length > 0 && (
        <><div className="section-title">Auto-Repairs Applied</div>
          <div className="issue-list">{validation.repairs.map((r, i) => (
            <div key={i} className="issue-item repair"><span style={{ fontSize: 13 }}>✓ {r}</span></div>
          ))}</div></>
      )}
    </div>
  )
}

// ── Runtime Tab ───────────────────────────────────────────────────────────────
function RuntimeTab({ runtime, codeTab, setCodeTab }) {
  if (!runtime) return <div style={{ color: '#64748b' }}>No runtime data</div>
  const report = runtime.execution_report || {}
  const codeTabs = [
    { id: 'sql', label: 'SQL DDL', content: runtime.sql_ddl },
    { id: 'prisma', label: 'Prisma', content: runtime.prisma_schema },
    { id: 'routes', label: 'Express Routes', content: runtime.express_routes },
  ]
  return (
    <div>
      <div className={`executable-badge ${report.executable ? 'yes' : 'no'}`}>
        {report.executable ? '✓ Executable' : '✗ Not executable'}
      </div>
      <div className="runtime-grid">
        <div className="runtime-stat"><div className="runtime-stat-num">{report.tables_generated}</div><div className="runtime-stat-label">DB Tables</div></div>
        <div className="runtime-stat"><div className="runtime-stat-num">{report.endpoints_generated}</div><div className="runtime-stat-label">Endpoints</div></div>
        <div className="runtime-stat"><div className="runtime-stat-num">{report.pages_generated}</div><div className="runtime-stat-label">UI Pages</div></div>
        <div className="runtime-stat"><div className="runtime-stat-num">{Object.keys(runtime.react_pages || {}).length}</div><div className="runtime-stat-label">React Components</div></div>
      </div>
      <div className="section-title">Generated Code Stubs</div>
      <div className="code-tabs">
        {codeTabs.map(t => (
          <button key={t.id} className={`code-tab ${codeTab === t.id ? 'active' : ''}`} onClick={() => setCodeTab(t.id)}>{t.label}</button>
        ))}
      </div>
      <pre className="json-block" style={{ fontSize: 12 }}>{codeTabs.find(t => t.id === codeTab)?.content || ''}</pre>
    </div>
  )
}

// ── Code Files Tab ────────────────────────────────────────────────────────────
function CodeFilesTab({ code, selectedFile, setSelectedFile, jobId }) {
  const [copied, setCopied] = useState(false)

  if (!code || Object.keys(code).length === 0) {
    return <div style={{ color: '#64748b', padding: 20 }}>No generated code yet. Run a generation first.</div>
  }

  const files = Object.keys(code).sort()
  const backendFiles = files.filter(f => f.startsWith('backend/'))
  const frontendFiles = files.filter(f => f.startsWith('frontend/'))
  const configFiles = files.filter(f => !f.startsWith('backend/') && !f.startsWith('frontend/'))

  const fileIcon = (path) => {
    if (path.endsWith('.jsx') || path.endsWith('.tsx')) return '⚛'
    if (path.endsWith('.js') || path.endsWith('.ts')) return '📄'
    if (path.endsWith('.json')) return '📋'
    if (path.endsWith('.prisma')) return '🗄'
    if (path.endsWith('.sql')) return '💾'
    if (path.endsWith('.yml') || path.endsWith('.yaml')) return '🐳'
    if (path.endsWith('.md')) return '📝'
    return '📄'
  }

  const copyFile = () => {
    if (selectedFile && code[selectedFile]) {
      navigator.clipboard.writeText(code[selectedFile])
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const downloadFile = () => {
    if (!selectedFile || !code[selectedFile]) return
    const blob = new Blob([code[selectedFile]], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = selectedFile.split('/').pop()
    a.click()
    URL.revokeObjectURL(url)
  }

  const FileGroup = ({ label, groupFiles }) => (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>{label}</div>
      {groupFiles.map(f => (
        <div key={f} onClick={() => setSelectedFile(f)}
          style={{ padding: '6px 10px', borderRadius: 6, cursor: 'pointer', fontSize: 12, color: selectedFile === f ? '#c4b5fd' : '#94a3b8', background: selectedFile === f ? '#1a1530' : 'transparent', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span>{fileIcon(f)}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.split('/').pop()}</span>
        </div>
      ))}
    </div>
  )

  return (
    <div style={{ display: 'flex', height: '100%', gap: 0, overflow: 'hidden' }}>
      <div style={{ width: 220, minWidth: 220, borderRight: '1px solid #1e2235', padding: '16px 12px', overflowY: 'auto' }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#e2e8f0', marginBottom: 14 }}>{files.length} Files</div>
        {backendFiles.length > 0 && <FileGroup label="Backend" groupFiles={backendFiles} />}
        {frontendFiles.length > 0 && <FileGroup label="Frontend" groupFiles={frontendFiles} />}
        {configFiles.length > 0 && <FileGroup label="Config" groupFiles={configFiles} />}
      </div>
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {selectedFile ? (
          <>
            <div style={{ padding: '12px 20px', borderBottom: '1px solid #1e2235', display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: 13, color: '#7dd3fc', fontFamily: 'monospace', flex: 1 }}>{selectedFile}</span>
              <button onClick={copyFile} style={{ background: '#1e2235', border: 'none', color: '#94a3b8', padding: '5px 12px', borderRadius: 6, cursor: 'pointer', fontSize: 12 }}>
                {copied ? '✓ Copied' : '📋 Copy'}
              </button>
              <button onClick={downloadFile} style={{ background: '#1e2235', border: 'none', color: '#94a3b8', padding: '5px 12px', borderRadius: 6, cursor: 'pointer', fontSize: 12 }}>
                ⬇ File
              </button>
              {jobId && (
                <a href={`/download/${jobId}/zip`} style={{ background: '#059669', color: 'white', padding: '5px 12px', borderRadius: 6, fontSize: 12, textDecoration: 'none', fontWeight: 600 }}>
                  ⬇ ZIP All
                </a>
              )}
            </div>
            <pre className="json-block" style={{ flex: 1, margin: 16, borderRadius: 10, overflow: 'auto', fontSize: 12 }}>
              {code[selectedFile]}
            </pre>
          </>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#3d4266' }}>
            Select a file to view its contents
          </div>
        )}
      </div>
    </div>
  )
}

// ── JSON Tab ──────────────────────────────────────────────────────────────────
function JSONTab({ data }) {
  return <pre className="json-block">{JSON.stringify(data, null, 2)}</pre>
}
