(() => {
  const STORAGE_KEYS = {
    session: 'meddoc_session',
    cases: 'meddoc_cases',
    currentCase: 'meddoc_current_case'
  };

  const DEMO_PASSWORD = 'demo1234';

  const playbooks = {
    noncovered: [
      '단위(won/thousand_won) 혼재 탐지',
      '가격 음수/0 탐지',
      '코드/명 누락 탐지',
      '기간 누락 탐지',
      '항목 중복 탐지'
    ],
    consent: [
      '위험/대안/사후관리 섹션 누락 탐지',
      '전문용어 과다 시 쉬운 말 재작성',
      '설명기록 문장 구조화'
    ],
    contract: [
      '자동갱신/위약금/관할/손해배상/책임제한 신호 탐지',
      '데이터소유권/재위탁/사고통지 기한 신호 탐지',
      '협상 질문/대체 문구 생성'
    ]
  };

  const els = {
    loginView: document.getElementById('login-view'),
    appView: document.getElementById('app-view'),
    demoPassword: document.getElementById('demo-password'),
    loginBtn: document.getElementById('login-btn'),
    loginMsg: document.getElementById('login-msg'),

    moduleType: document.getElementById('module-type'),
    facilityType: document.getElementById('facility-type'),
    caseTitle: document.getElementById('case-title'),
    ncYear: document.getElementById('nc-year'),
    ncMonth: document.getElementById('nc-month'),
    ncItems: document.getElementById('nc-items'),
    consentProcedure: document.getElementById('consent-procedure'),
    consentNote: document.getElementById('consent-note'),
    consentCost: document.getElementById('consent-cost'),
    contractText: document.getElementById('contract-text'),
    uploadFile: document.getElementById('upload-file'),

    moduleNoncovered: document.getElementById('module-noncovered'),
    moduleConsent: document.getElementById('module-consent'),
    moduleContract: document.getElementById('module-contract'),

    createCaseBtn: document.getElementById('create-case-btn'),
    logoutBtn: document.getElementById('logout-btn'),
    sampleBtn: document.getElementById('sample-btn'),
    formMsg: document.getElementById('form-msg'),

    pipelineView: document.getElementById('pipeline-view'),
    redactionView: document.getElementById('redaction-view'),
    reportView: document.getElementById('report-view'),
    redactionTbody: document.getElementById('redaction-tbody'),
    proceedBtn: document.getElementById('proceed-btn'),

    stepIngest: document.getElementById('step-ingest'),
    stepRedact: document.getElementById('step-redact'),
    stepAnalyze: document.getElementById('step-analyze'),
    stepReport: document.getElementById('step-report'),

    riskScore: document.getElementById('risk-score'),
    issueCount: document.getElementById('issue-count'),
    severityStat: document.getElementById('severity-stat'),
    tabIssues: document.getElementById('tab-issues'),
    tabChecklist: document.getElementById('tab-checklist'),
    tabOutputs: document.getElementById('tab-outputs'),
    tabAudit: document.getElementById('tab-audit'),
    evidencePreview: document.getElementById('evidence-preview'),
    exportBtn: document.getElementById('export-btn'),
    copyChartBtn: document.getElementById('copy-chart-btn'),

    casesTbody: document.getElementById('cases-tbody'),
    refreshBtn: document.getElementById('refresh-btn')
  };

  const state = {
    selectedSnippet: '',
    uploadedFileText: '',
    uploadedFileName: '',
    redactionApprovedCaseId: ''
  };

  function nowIso() {
    return new Date().toISOString();
  }

  function uid() {
    return `c_${Math.random().toString(36).slice(2, 11)}`;
  }

  function getCases() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.cases) || '[]');
    } catch {
      return [];
    }
  }

  function saveCases(cases) {
    localStorage.setItem(STORAGE_KEYS.cases, JSON.stringify(cases));
  }

  function getCurrentCaseId() {
    return localStorage.getItem(STORAGE_KEYS.currentCase) || '';
  }

  function setCurrentCaseId(caseId) {
    localStorage.setItem(STORAGE_KEYS.currentCase, caseId);
  }

  function getCaseById(caseId) {
    return getCases().find((item) => item.id === caseId);
  }

  function updateCase(caseId, updater) {
    const cases = getCases();
    const next = cases.map((item) => (item.id === caseId ? updater(item) : item));
    saveCases(next);
    return next.find((item) => item.id === caseId);
  }

  function addAuditLog(targetCase, action, meta = {}) {
    targetCase.auditLogs.push({
      id: uid(),
      userId: 'demo-user',
      caseId: targetCase.id,
      action,
      meta,
      ip: 'local-demo',
      userAgent: navigator.userAgent,
      createdAt: nowIso()
    });
  }

  function escapeHtml(text) {
    return String(text)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function setViewBySession() {
    const loggedIn = localStorage.getItem(STORAGE_KEYS.session) === 'ok';
    els.loginView.classList.toggle('hidden', loggedIn);
    els.appView.classList.toggle('hidden', !loggedIn);
    if (loggedIn) {
      renderCasesTable();
      const current = getCurrentCaseId();
      if (current) {
        const c = getCaseById(current);
        if (c?.report) {
          renderReport(c);
        } else if (c?.redactions?.length >= 0) {
          renderRedaction(c);
        }
      }
    }
  }

  function setModuleVisibility(moduleType) {
    els.moduleNoncovered.classList.toggle('hidden', moduleType !== 'noncovered');
    els.moduleConsent.classList.toggle('hidden', moduleType !== 'consent');
    els.moduleContract.classList.toggle('hidden', moduleType !== 'contract');
  }

  async function extractPdfText(file) {
    if (!window.pdfjsLib) return '';
    const buffer = await file.arrayBuffer();
    const loadingTask = window.pdfjsLib.getDocument({ data: buffer });
    const pdf = await loadingTask.promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map((x) => x.str).join(' '));
    }
    return pages.join('\n');
  }

  async function readOptionalFile(file) {
    if (!file) return { text: '', fileName: '' };
    const name = file.name.toLowerCase();

    if (name.endsWith('.txt') || name.endsWith('.csv')) {
      return { text: await file.text(), fileName: file.name };
    }

    if (name.endsWith('.pdf')) {
      try {
        return { text: await extractPdfText(file), fileName: file.name };
      } catch {
        return { text: '', fileName: file.name };
      }
    }

    return { text: '', fileName: file.name };
  }

  function parseNoncoveredItems(raw) {
    return raw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [code = '', name = '', price = '', unit = '', count = ''] = line.split(',').map((x) => x.trim());
        return { code, name, price: Number(price), unit, count: Number(count || 0) };
      });
  }

  function buildCasePayload(moduleType) {
    if (moduleType === 'noncovered') {
      return {
        year: Number(els.ncYear.value),
        month: Number(els.ncMonth.value),
        items: parseNoncoveredItems(els.ncItems.value)
      };
    }
    if (moduleType === 'consent') {
      return {
        procedureName: els.consentProcedure.value.trim(),
        specialNote: els.consentNote.value.trim(),
        costRange: els.consentCost.value.trim()
      };
    }
    return {
      contractText: els.contractText.value.trim()
    };
  }

  function buildRawText(moduleType, payload, fileText) {
    const lines = [];
    if (moduleType === 'noncovered') {
      lines.push(`기간: ${payload.year}-${payload.month}`);
      payload.items.forEach((item, idx) => {
        lines.push(`${idx + 1}. ${item.code} ${item.name} ${item.price} ${item.unit} count:${item.count || '-'}`);
      });
    }
    if (moduleType === 'consent') {
      lines.push(`시술명: ${payload.procedureName}`);
      lines.push(`특이사항: ${payload.specialNote || '(none)'}`);
      lines.push(`비용범위: ${payload.costRange || '(none)'}`);
    }
    if (moduleType === 'contract') {
      lines.push(payload.contractText || '');
    }
    if (fileText) lines.push(fileText);
    return lines.join('\n').trim();
  }

  function redactText(text) {
    const rules = [
      { kind: 'resident_id_like', regex: /\b\d{6}-?\d{7}\b/g, mask: () => '******-*******' },
      { kind: 'phone', regex: /\b01[016789]-?\d{3,4}-?\d{4}\b/g, mask: () => '010-****-****' },
      { kind: 'email', regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, mask: () => '***@***.***' },
      { kind: 'address_like', regex: /\b(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[^\n]{6,40}/g, mask: () => '[주소 마스킹]' }
    ];

    const matches = [];
    let sanitized = text;

    rules.forEach((rule) => {
      sanitized = sanitized.replace(rule.regex, (raw, offset) => {
        const context = text.slice(Math.max(0, offset - 10), Math.min(text.length, offset + String(raw).length + 10));
        const after = rule.mask(raw);
        matches.push({ id: uid(), kind: rule.kind, before: raw, after, context });
        return after;
      });
    });

    return { sanitized, matches };
  }

  function severityToPoints(severity) {
    if (severity === 'high') return 26;
    if (severity === 'med') return 14;
    return 7;
  }

  function analyzeNoncovered(targetCase) {
    const issues = [];
    const payload = targetCase.input.payload;
    const items = payload.items || [];

    const units = [...new Set(items.map((i) => i.unit).filter(Boolean))];
    if (units.length > 1) {
      issues.push({
        severity: 'med',
        title: '단위 혼재',
        rationale: 'won / thousand_won이 혼재되어 제출 오류 위험이 있습니다.',
        recommendedActions: ['단위를 한 가지로 통일하세요.'],
        evidenceSnippets: [
          { source: 'input', snippet: `사용 단위: ${units.join(', ')}` },
          { source: 'playbook', snippet: playbooks.noncovered[0] }
        ]
      });
    }

    const badPrice = items.filter((i) => Number(i.price) <= 0);
    if (badPrice.length > 0) {
      issues.push({
        severity: 'high',
        title: '가격 이상치(0 이하)',
        rationale: '가격이 0 이하인 항목은 보고 전 정정이 필요합니다.',
        recommendedActions: ['가격 0 이하 항목을 확인하고 수정하세요.'],
        evidenceSnippets: [
          { source: 'input', snippet: `${badPrice[0].code || '(code 없음)'} 가격=${badPrice[0].price}` },
          { source: 'playbook', snippet: playbooks.noncovered[1] }
        ]
      });
    }

    const missing = items.filter((i) => !i.code || !i.name);
    if (missing.length > 0) {
      issues.push({
        severity: 'med',
        title: '코드/명 누락 항목',
        rationale: '필수 필드 누락 시 제출 반려 가능성이 있습니다.',
        recommendedActions: ['누락된 code 또는 name을 채우세요.'],
        evidenceSnippets: [
          { source: 'input', snippet: JSON.stringify(missing[0]) },
          { source: 'playbook', snippet: playbooks.noncovered[2] }
        ]
      });
    }

    if (!payload.year || !payload.month) {
      issues.push({
        severity: 'high',
        title: '기간 누락',
        rationale: '보고 기간 정보가 없으면 제출 문서 유효성이 떨어집니다.',
        recommendedActions: ['year와 month를 필수로 입력하세요.'],
        evidenceSnippets: [
          { source: 'input', snippet: `year=${payload.year || 'null'}, month=${payload.month || 'null'}` },
          { source: 'playbook', snippet: playbooks.noncovered[3] }
        ]
      });
    }

    const dup = new Set();
    let duplicateKey = '';
    items.forEach((i) => {
      const key = `${i.code}-${i.name}`;
      if (dup.has(key) && !duplicateKey) duplicateKey = key;
      dup.add(key);
    });
    if (duplicateKey) {
      issues.push({
        severity: 'low',
        title: '중복 항목 가능성',
        rationale: '동일 코드/명칭 항목이 중복되면 집계 오류가 발생할 수 있습니다.',
        recommendedActions: ['중복 항목을 병합하거나 count 기준을 명확히 하세요.'],
        evidenceSnippets: [
          { source: 'input', snippet: duplicateKey },
          { source: 'playbook', snippet: playbooks.noncovered[4] }
        ]
      });
    }

    const outputs = {
      submissionNotes: `제출 전 점검: ${targetCase.title} / 파일명 제안 ${targetCase.facilityType}_${payload.year}${String(payload.month).padStart(2, '0')}_noncovered_v1.csv`
    };

    return { issues, outputs };
  }

  function analyzeConsent(targetCase) {
    const issues = [];
    const payload = targetCase.input.payload;
    const text = targetCase.input.sanitizedText;

    const hasRisk = /위험|부작용|통증/.test(text);
    const hasAlternative = /대안|다른 치료|대체/.test(text);
    const hasAftercare = /사후|주의사항|관리/.test(text);

    if (!(hasRisk && hasAlternative && hasAftercare)) {
      issues.push({
        severity: 'high',
        title: '설명 섹션 누락 가능성',
        rationale: '위험/대안/사후관리 중 누락 항목이 보입니다.',
        recommendedActions: ['위험, 대안, 사후관리 항목을 각각 1문장 이상 추가하세요.'],
        evidenceSnippets: [
          { source: 'input', snippet: `risk:${hasRisk}, alternative:${hasAlternative}, aftercare:${hasAftercare}` },
          { source: 'playbook', snippet: playbooks.consent[0] }
        ]
      });
    }

    if (/치조골|치근단|협측|설측|치주낭/.test(text)) {
      issues.push({
        severity: 'med',
        title: '전문용어 과다 가능성',
        rationale: '환자 안내에 난해한 전문어가 포함될 수 있습니다.',
        recommendedActions: ['환자용 쉬운 말 설명을 별도 문단으로 추가하세요.'],
        evidenceSnippets: [
          { source: 'input', snippet: '치조골/치근단/치주낭 등 전문용어 감지' },
          { source: 'playbook', snippet: playbooks.consent[1] }
        ]
      });
    }

    const outputs = {
      patientExplanation: `${payload.procedureName || '시술'}은(는) 문제 부위를 치료하기 위한 절차이며, 예상 위험과 다른 치료 선택지, 시술 후 관리 방법을 설명받았습니다.`,
      chartNarrative: `${payload.procedureName || '시술'} 관련 목적/주요 위험/대안/사후관리 설명 후 질의응답 진행, 환자 동의 확인함.`
    };

    return { issues, outputs };
  }

  function analyzeContract(targetCase) {
    const issues = [];
    const text = targetCase.input.sanitizedText;

    const signals = [
      { severity: 'med', title: '자동갱신 조항', pattern: /자동\s*갱신|통지\s*없으면\s*연장/, advice: '갱신 거절 통지기한을 명시하세요.' },
      { severity: 'high', title: '과도한 위약금/손해배상', pattern: /위약금|위약벌|모든\s*손해|무제한\s*배상/, advice: '손해배상 상한과 예외를 분리하세요.' },
      { severity: 'med', title: '불리한 관할 조항', pattern: /전속\s*관할|관할\s*법원/, advice: '중립적 관할 또는 상호 합의 관할을 제안하세요.' },
      { severity: 'med', title: '데이터 소유권/재위탁', pattern: /데이터\s*소유|재위탁|사고\s*통지/, advice: '소유권, 재위탁 조건, 사고 통지 기한을 명확히 하세요.' }
    ];

    signals.forEach((signal, idx) => {
      if (signal.pattern.test(text)) {
        issues.push({
          severity: signal.severity,
          title: signal.title,
          rationale: '계약 운영상 분쟁 리스크 신호가 감지되었습니다.',
          recommendedActions: [signal.advice],
          evidenceSnippets: [
            { source: 'input', snippet: text.match(signal.pattern)?.[0] || signal.title },
            { source: 'playbook', snippet: playbooks.contract[Math.min(idx, playbooks.contract.length - 1)] }
          ]
        });
      }
    });

    const outputs = {
      negotiationQuestions: [
        '자동갱신 거절 통지기한을 30일 전으로 명시할 수 있나요?',
        '위약금 상한을 최근 12개월 지급액으로 제한할 수 있나요?',
        '사고 통지 기한을 24~72시간으로 구체화할 수 있나요?'
      ],
      alternativeClauses: [
        '본 계약의 자동연장은 당사자 서면합의가 있는 경우에만 유효하다.',
        '손해배상 총액은 최근 12개월간 실제 지급대금 총액을 초과하지 않는다.'
      ]
    };

    return { issues, outputs };
  }

  function enforceReportSchema(report) {
    if (!report || typeof report !== 'object') return false;
    if (!report.summary || typeof report.summary.riskScore !== 'number' || typeof report.summary.issueCount !== 'number') return false;
    if (!Array.isArray(report.issues) || !Array.isArray(report.checklist) || !report.outputs) return false;
    return report.issues.every((issue) => ['high', 'med', 'low'].includes(issue.severity)
      && typeof issue.title === 'string'
      && typeof issue.rationale === 'string'
      && Array.isArray(issue.recommendedActions)
      && Array.isArray(issue.evidenceSnippets));
  }

  function createReport(targetCase) {
    let analyzed;
    if (targetCase.moduleType === 'noncovered') analyzed = analyzeNoncovered(targetCase);
    if (targetCase.moduleType === 'consent') analyzed = analyzeConsent(targetCase);
    if (targetCase.moduleType === 'contract') analyzed = analyzeContract(targetCase);

    const issues = analyzed.issues;
    const baseScore = issues.reduce((acc, issue) => acc + severityToPoints(issue.severity), 0);
    const riskScore = Math.max(0, Math.min(100, baseScore));

    const checklist = [
      { title: '근거 스니펫 검토', done: false },
      { title: '권장 조치 항목 담당자 지정', done: false },
      { title: '내부 승인/수정 반영', done: false }
    ];

    const report = {
      summary: {
        riskScore,
        issueCount: issues.length
      },
      issues,
      checklist,
      outputs: analyzed.outputs
    };

    if (!issues.some((issue) => issue.evidenceSnippets.some((ev) => ev.source === 'playbook'))) {
      if (issues[0]) {
        issues[0].evidenceSnippets.push({ source: 'playbook', snippet: '기본 playbook 규칙 기반 점검' });
      }
    }

    if (!enforceReportSchema(report)) {
      throw new Error('REPORT_SCHEMA_FAILED');
    }

    return report;
  }

  function renderPipeline(active) {
    const map = { ingest: els.stepIngest, redact: els.stepRedact, analyze: els.stepAnalyze, report: els.stepReport };
    Object.entries(map).forEach(([key, node]) => {
      node.classList.toggle('active', key === active);
      node.classList.toggle('done', ['ingest', 'redact', 'analyze', 'report'].indexOf(key) < ['ingest', 'redact', 'analyze', 'report'].indexOf(active));
    });
  }

  function openPipeline() {
    els.pipelineView.classList.remove('hidden');
    renderPipeline('ingest');
  }

  function renderRedaction(targetCase) {
    els.redactionView.classList.remove('hidden');
    els.reportView.classList.add('hidden');
    renderPipeline('redact');

    if (!targetCase.redactions.length) {
      els.redactionTbody.innerHTML = '<tr><td colspan="3">탐지된 마스킹 항목이 없습니다.</td></tr>';
      return;
    }

    els.redactionTbody.innerHTML = targetCase.redactions.map((item) => `
      <tr>
        <td>${escapeHtml(item.kind)}</td>
        <td>${escapeHtml(item.context)}</td>
        <td>${escapeHtml(item.after)}</td>
      </tr>
    `).join('');
  }

  function severityStats(issues) {
    const stats = { high: 0, med: 0, low: 0 };
    issues.forEach((issue) => { stats[issue.severity] += 1; });
    return stats;
  }

  function renderIssues(targetCase) {
    els.tabIssues.innerHTML = targetCase.report.issues.map((issue) => `
      <article class="issue-card ${issue.severity}">
        <div class="issue-head">
          <span class="badge ${issue.severity}">${issue.severity}</span>
          <h4>${escapeHtml(issue.title)}</h4>
        </div>
        <p>${escapeHtml(issue.rationale)}</p>
        <ul>${issue.recommendedActions.map((act) => `<li>${escapeHtml(act)}</li>`).join('')}</ul>
        <div class="snippets">
          ${issue.evidenceSnippets.map((ev) => `<button class="snippet-btn" data-snippet="${escapeHtml(ev.snippet)}">${ev.source}: ${escapeHtml(ev.snippet.slice(0, 28))}</button>`).join('')}
        </div>
      </article>
    `).join('');

    els.tabIssues.querySelectorAll('.snippet-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedSnippet = btn.dataset.snippet || '';
        renderEvidencePreview(targetCase);
      });
    });
  }

  function renderChecklist(targetCase) {
    els.tabChecklist.innerHTML = targetCase.report.checklist.map((item, idx) => `
      <label class="check-row">
        <input type="checkbox" data-idx="${idx}" ${item.done ? 'checked' : ''}>
        <span>${escapeHtml(item.title)}</span>
      </label>
    `).join('');

    els.tabChecklist.querySelectorAll('input[type="checkbox"]').forEach((input) => {
      input.addEventListener('change', () => {
        const index = Number(input.dataset.idx);
        const nextDone = input.checked;
        updateCase(targetCase.id, (current) => {
          current.report.checklist[index].done = nextDone;
          addAuditLog(current, 'report.checklist.update', { index, done: nextDone });
          return current;
        });
        renderReport(getCaseById(targetCase.id));
      });
    });
  }

  function renderOutputs(targetCase) {
    const o = targetCase.report.outputs;
    const lines = [];
    if (o.submissionNotes) lines.push(`<p><strong>submissionNotes</strong>: ${escapeHtml(o.submissionNotes)}</p>`);
    if (o.patientExplanation) lines.push(`<p><strong>patientExplanation</strong>: ${escapeHtml(o.patientExplanation)}</p>`);
    if (o.chartNarrative) lines.push(`<p><strong>chartNarrative</strong>: ${escapeHtml(o.chartNarrative)}</p>`);
    if (o.negotiationQuestions) lines.push(`<p><strong>negotiationQuestions</strong></p><ul>${o.negotiationQuestions.map((q) => `<li>${escapeHtml(q)}</li>`).join('')}</ul>`);
    if (o.alternativeClauses) lines.push(`<p><strong>alternativeClauses</strong></p><ul>${o.alternativeClauses.map((q) => `<li>${escapeHtml(q)}</li>`).join('')}</ul>`);
    els.tabOutputs.innerHTML = lines.join('') || '<p>산출물이 없습니다.</p>';
  }

  function renderAudit(targetCase) {
    els.tabAudit.innerHTML = targetCase.auditLogs.map((log) => `
      <article class="audit-row">
        <strong>${escapeHtml(log.action)}</strong>
        <p>${new Date(log.createdAt).toLocaleString('ko-KR')}</p>
      </article>
    `).join('');
  }

  function renderEvidencePreview(targetCase) {
    const text = targetCase.input.sanitizedText || '(empty)';
    if (!state.selectedSnippet) {
      els.evidencePreview.textContent = text;
      return;
    }
    els.evidencePreview.textContent = text.replaceAll(state.selectedSnippet, `[[${state.selectedSnippet}]]`);
  }

  function renderReport(targetCase) {
    els.reportView.classList.remove('hidden');
    els.redactionView.classList.add('hidden');
    renderPipeline('report');

    const stats = severityStats(targetCase.report.issues);

    els.riskScore.textContent = String(targetCase.report.summary.riskScore);
    els.issueCount.textContent = String(targetCase.report.summary.issueCount);
    els.severityStat.textContent = `high ${stats.high} / med ${stats.med} / low ${stats.low}`;

    renderIssues(targetCase);
    renderChecklist(targetCase);
    renderOutputs(targetCase);
    renderAudit(targetCase);
    renderEvidencePreview(targetCase);

    const hasChart = Boolean(targetCase.report.outputs.chartNarrative);
    els.copyChartBtn.classList.toggle('hidden', !hasChart);

    renderCasesTable();
  }

  function tabSwitch(tabName) {
    document.querySelectorAll('.tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-pane').forEach((pane) => {
      pane.classList.toggle('hidden', pane.id !== `tab-${tabName}`);
    });
  }

  function renderCasesTable() {
    const cases = getCases().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    if (!cases.length) {
      els.casesTbody.innerHTML = '<tr><td colspan="5">아직 케이스가 없습니다.</td></tr>';
      return;
    }

    els.casesTbody.innerHTML = cases.map((item) => `
      <tr>
        <td>${new Date(item.createdAt).toLocaleString('ko-KR')}</td>
        <td>${escapeHtml(item.moduleType)}</td>
        <td>${item.report?.summary?.riskScore ?? '-'}</td>
        <td>${escapeHtml(item.status)}</td>
        <td><button class="open-btn ghost" data-id="${item.id}">열기</button></td>
      </tr>
    `).join('');

    els.casesTbody.querySelectorAll('.open-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = getCaseById(btn.dataset.id);
        if (!c) return;
        setCurrentCaseId(c.id);
        if (c.report) renderReport(c);
        else renderRedaction(c);
      });
    });
  }

  async function createCase() {
    const moduleType = els.moduleType.value;
    const title = els.caseTitle.value.trim();
    if (!title) {
      els.formMsg.textContent = '케이스 제목은 필수입니다.';
      return;
    }

    els.formMsg.textContent = '케이스 생성 중...';
    const fileData = await readOptionalFile(els.uploadFile.files?.[0]);
    state.uploadedFileText = fileData.text;
    state.uploadedFileName = fileData.fileName;

    const payload = buildCasePayload(moduleType);
    const rawText = buildRawText(moduleType, payload, fileData.text);
    const { sanitized, matches } = redactText(rawText);

    const targetCase = {
      id: uid(),
      facilityType: els.facilityType.value,
      moduleType,
      title,
      status: 'queued',
      createdBy: 'demo-user',
      createdAt: nowIso(),
      input: {
        rawText,
        sanitizedText: sanitized,
        payload,
        uploadedFileName: fileData.fileName || null
      },
      redactions: matches,
      report: null,
      auditLogs: []
    };

    addAuditLog(targetCase, 'cases.create', { moduleType, uploadedFileName: fileData.fileName || null });

    const cases = getCases();
    cases.push(targetCase);
    saveCases(cases);
    setCurrentCaseId(targetCase.id);

    openPipeline();
    renderRedaction(targetCase);
    state.redactionApprovedCaseId = '';

    els.formMsg.textContent = `케이스 생성 완료: ${title}`;
    renderCasesTable();
  }

  async function proceedAnalyze() {
    const caseId = getCurrentCaseId();
    const targetCase = getCaseById(caseId);
    if (!targetCase) return;

    state.redactionApprovedCaseId = caseId;
    renderPipeline('analyze');
    targetCase.status = 'processing';
    addAuditLog(targetCase, 'cases.analyze.start');
    saveCases(getCases().map((item) => (item.id === targetCase.id ? targetCase : item)));

    try {
      await new Promise((resolve) => setTimeout(resolve, 400));
      const report = createReport(targetCase);
      targetCase.report = report;
      targetCase.status = 'done';
      addAuditLog(targetCase, 'cases.analyze.done', { issueCount: report.summary.issueCount, riskScore: report.summary.riskScore });
    } catch (error) {
      targetCase.status = 'failed';
      addAuditLog(targetCase, 'cases.analyze.failed', { reason: String(error) });
      els.formMsg.textContent = '분석 실패: 스키마 오류';
    }

    saveCases(getCases().map((item) => (item.id === targetCase.id ? targetCase : item)));
    renderReport(targetCase);
  }

  function exportPrintableReport() {
    const caseId = getCurrentCaseId();
    const targetCase = getCaseById(caseId);
    if (!targetCase?.report) return;

    addAuditLog(targetCase, 'report.export.pdf');
    saveCases(getCases().map((item) => (item.id === targetCase.id ? targetCase : item)));

    const html = `
      <html><head><title>MedDoc QA Report</title></head>
      <body style="font-family:Arial,sans-serif;padding:20px;line-height:1.45;">
        <h1>MedDoc QA Report</h1>
        <p>Case: ${escapeHtml(targetCase.title)}</p>
        <p>RiskScore: ${targetCase.report.summary.riskScore} / IssueCount: ${targetCase.report.summary.issueCount}</p>
        ${targetCase.report.issues.map((issue) => `<h3>[${issue.severity}] ${escapeHtml(issue.title)}</h3><p>${escapeHtml(issue.rationale)}</p>`).join('')}
        <hr><p>이 페이지에서 브라우저 Print를 사용해 PDF로 저장하세요.</p>
      </body></html>
    `;

    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  }

  function copyChartNarrative() {
    const caseId = getCurrentCaseId();
    const targetCase = getCaseById(caseId);
    const text = targetCase?.report?.outputs?.chartNarrative;
    if (!text) return;
    navigator.clipboard.writeText(text);
    addAuditLog(targetCase, 'report.copy.chartNarrative');
    saveCases(getCases().map((item) => (item.id === targetCase.id ? targetCase : item)));
    alert('차트용 기록을 복사했습니다.');
  }

  function setSampleByModule() {
    const moduleType = els.moduleType.value;

    if (moduleType === 'noncovered') {
      els.caseTitle.value = '2026-02 비급여 보고 사전점검';
      els.ncYear.value = '2026';
      els.ncMonth.value = '2';
      els.ncItems.value = [
        'NC001,스케일링,80000,won,12',
        'NC001,스케일링,0,won,3',
        'NC210,투명교정,350,thousand_won,1',
        ',파노라마,20000,won,2'
      ].join('\n');
      return;
    }

    if (moduleType === 'consent') {
      els.caseTitle.value = '임플란트 설명기록 QA';
      els.consentProcedure.value = '임플란트 식립';
      els.consentNote.value = '치조골 상태 관련 설명 필요';
      els.consentCost.value = '250만원~320만원';
      return;
    }

    els.caseTitle.value = '장비 유지보수 계약 체크';
    els.contractText.value = [
      '본 계약은 자동 갱신되며 해지 통보가 없으면 1년 연장된다.',
      '을은 본 계약과 관련한 모든 손해를 배상한다.',
      '관할 법원은 갑의 본점 소재지 법원으로 한다.',
      '데이터 처리 사고 통지는 가능한 한 신속히 한다.'
    ].join('\n');
  }

  function initEvents() {
    els.loginBtn.addEventListener('click', () => {
      if (els.demoPassword.value.trim() !== DEMO_PASSWORD) {
        els.loginMsg.textContent = '비밀번호가 올바르지 않습니다.';
        return;
      }
      localStorage.setItem(STORAGE_KEYS.session, 'ok');
      els.loginMsg.textContent = '로그인 성공';
      setViewBySession();
    });

    els.logoutBtn.addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEYS.session);
      localStorage.removeItem(STORAGE_KEYS.currentCase);
      location.reload();
    });

    els.moduleType.addEventListener('change', () => {
      setModuleVisibility(els.moduleType.value);
    });

    els.createCaseBtn.addEventListener('click', createCase);
    els.proceedBtn.addEventListener('click', proceedAnalyze);
    els.exportBtn.addEventListener('click', exportPrintableReport);
    els.copyChartBtn.addEventListener('click', copyChartNarrative);
    els.sampleBtn.addEventListener('click', setSampleByModule);
    els.refreshBtn.addEventListener('click', renderCasesTable);

    document.querySelectorAll('.tab').forEach((tab) => {
      tab.addEventListener('click', () => tabSwitch(tab.dataset.tab));
    });
  }

  initEvents();
  setModuleVisibility(els.moduleType.value);
  setViewBySession();
})();
