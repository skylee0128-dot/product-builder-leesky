(() => {
  const STORAGE_KEYS = {
    cases: 'meddoc_static_cases_v4',
    currentCase: 'meddoc_static_current_case_v4'
  };

  const ROUTES = {
    '/': renderHome,
    '/noncovered': renderNoncovered,
    '/consent': renderConsent,
    '/contract': renderContract
  };

  const app = document.getElementById('app');

  const state = {
    currentCaseId: getCurrentCaseId(),
    selectedSnippet: '',
    running: false
  };

  /**
   * Router
   */
  function router() {
    const raw = window.location.hash.replace(/^#/, '').trim();
    const route = raw ? `/${raw.replace(/^\//, '')}` : '/';
    const renderer = ROUTES[route] || ROUTES['/'];
    renderer();
  }

  window.addEventListener('hashchange', router);
  window.addEventListener('load', () => {
    if (!window.location.hash) {
      window.location.hash = '#/';
      return;
    }
    router();
  });

  /**
   * Storage helpers
   */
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

  function setCurrentCaseId(id) {
    state.currentCaseId = id;
    if (id) {
      localStorage.setItem(STORAGE_KEYS.currentCase, id);
      return;
    }
    localStorage.removeItem(STORAGE_KEYS.currentCase);
  }

  function getCaseById(id) {
    return getCases().find((item) => item.id === id);
  }

  function updateCase(caseId, updateFn) {
    const cases = getCases();
    const next = cases.map((item) => (item.id === caseId ? updateFn(item) : item));
    saveCases(next);
    return next.find((item) => item.id === caseId);
  }

  function uid() {
    return `c_${Math.random().toString(36).slice(2, 11)}_${Date.now().toString(36)}`;
  }

  function now() {
    return new Date().toISOString();
  }

  function formatTime(iso) {
    const d = new Date(iso);
    return d.toLocaleString('ko-KR', { hour12: false });
  }

  function addAudit(caseItem, action, meta = {}) {
    const audit = {
      id: uid(),
      userId: 'demo-user',
      caseId: caseItem.id,
      action,
      meta,
      ip: 'local-demo',
      userAgent: navigator.userAgent,
      createdAt: now()
    };
    caseItem.auditLogs = caseItem.auditLogs || [];
    caseItem.auditLogs.unshift(audit);
    return caseItem;
  }

  function createCase({ moduleType, facilityType, title, payload, rawText, redactions }) {
    return {
      id: uid(),
      facilityType,
      moduleType,
      title,
      status: 'queued',
      createdBy: 'demo-user',
      createdAt: now(),
      input: {
        rawText,
        sanitizedText: rawText,
        payload
      },
      redactions,
      report: null,
      auditLogs: []
    };
  }

  function saveNewCase(caseItem) {
    const cases = getCases();
    cases.unshift(caseItem);
    saveCases(cases);
    setCurrentCaseId(caseItem.id);
    return caseItem;
  }

  function qs(selector, root = document) {
    return root.querySelector(selector);
  }

  function qsa(selector, root = document) {
    return Array.from(root.querySelectorAll(selector));
  }

  function escapeHtml(text) {
    return String(text)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function setMsg(el, message, isError = false) {
    if (!el) return;
    el.textContent = message;
    el.style.color = isError ? 'var(--high)' : 'var(--ink)';
  }

  function setPipelineState(prefix, activeStep) {
    const steps = ['ingest', 'redact', 'analyze', 'report'];
    const root = document.querySelector(`#${prefix}-pipeline`);
    if (!root) return;
    qsa('.step', root).forEach((node) => {
      const step = node.dataset.step;
      const idx = steps.indexOf(step);
      const activeIdx = steps.indexOf(activeStep);
      node.classList.toggle('active', idx === activeIdx);
      node.classList.toggle('done', idx < activeIdx);
    });
  }

  function setStatus(prefix, message, loading = false) {
    const status = qs(`#${prefix}-status`);
    if (!status) return;
    if (!message) {
      status.textContent = '';
      return;
    }
    status.innerHTML = loading ? `<span class="spinner" aria-hidden="true"></span>${message}` : message;
  }

  function toInt(value, fallback = 0) {
    const parsed = Number.parseInt(value, 10);
    return Number.isNaN(parsed) ? fallback : parsed;
  }

  function clampScore(value) {
    return Math.max(0, Math.min(100, Number.isFinite(value) ? Math.round(value) : 0));
  }

  function severityWeight(severity) {
    if (severity === 'high') return 28;
    if (severity === 'med') return 14;
    return 7;
  }

  function severityStats(issues) {
    const stats = { high: 0, med: 0, low: 0 };
    issues.forEach((issue) => {
      if (stats[issue.severity] !== undefined) {
        stats[issue.severity] += 1;
      }
    });
    return stats;
  }

  function createIssue(severity, title, rationale, recommendedActions, evidenceSnippets, source = 'playbook') {
    return {
      severity,
      title,
      rationale,
      recommendedActions,
      evidenceSnippets: evidenceSnippets.map((snippet) => ({
        source,
        snippet
      }))
    };
  }

  function buildEvidenceSnippet(text, fallback = '') {
    const normalized = String(text || '').trim().replaceAll('\n', ' ');
    return normalized ? normalized.slice(0, 120) : fallback;
  }

  /**
   * Redaction
   */
  function redactText(text) {
    const rules = [
      {
        kind: 'resident_id_like',
        regex: /\b\d{6}-?\d{7}\b/g,
        mask: () => '******-*******'
      },
      {
        kind: 'phone',
        regex: /\b01[016789]-?\d{3,4}-?\d{4}\b/g,
        mask: () => '010-****-****'
      },
      {
        kind: 'email',
        regex: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
        mask: () => '***@***.***'
      },
      {
        kind: 'address_like',
        regex: /(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[^\n]{6,50}/g,
        mask: () => '[주소 마스킹]'
      }
    ];

    let sanitized = text;
    const redactions = [];

    rules.forEach((rule) => {
      sanitized = sanitized.replace(rule.regex, (match, offset) => {
        const contextStart = Math.max(0, Number(offset) - 10);
        const contextEnd = Math.min(text.length, Number(offset) + String(match).length + 10);
        redactions.push({
          kind: rule.kind,
          before: match,
          after: rule.mask(match),
          context: text.slice(contextStart, contextEnd)
        });
        return rule.mask(match);
      });
    });

    return { sanitized, redactions };
  }

  /**
   * Home
   */
  function renderHome() {
    const cases = getCases()
      .filter((item) => item.report)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 5);

    const historyRows = cases.length
      ? cases.map((item) => `
        <tr>
          <td>${item.moduleType}</td>
          <td>${item.title}</td>
          <td>${item.report?.summary?.riskScore ?? '-'}</td>
          <td>${formatTime(item.createdAt)}</td>
        </tr>
      `).join('')
      : '<tr><td colspan="4">최근 실행 결과가 없습니다.</td></tr>';

    app.innerHTML = `
      <section class="card">
        <h2>Home</h2>
        <div class="module-grid">
          <article class="card module-card">
            <h3>비급여보고 QA 패키지</h3>
            <p>청구 항목 테이블 기반으로 단위, 가격, 누락/중복 이슈를 점검하고 제출 전 체크리스트를 만듭니다.</p>
            <a class="module-link" href="#/noncovered">입장하기</a>
          </article>
          <article class="card module-card">
            <h3>동의서·설명기록 패키지</h3>
            <p>진단/시술 설명의 핵심 누락, 전문용어, 사후관리 안내를 점검하고 환자용 문장을 생성합니다.</p>
            <a class="module-link" href="#/consent">입장하기</a>
          </article>
          <article class="card module-card">
            <h3>계약서 체크 패키지</h3>
            <p>계약서 핵심 조항 위험 신호를 감지하고 협상 질문/대체 문구 초안을 제공합니다.</p>
            <a class="module-link" href="#/contract">입장하기</a>
          </article>
        </div>
      </section>

      <section class="card">
        <div class="home-header">
          <h2>최근 실행 히스토리 (최대 5건)</h2>
          <button id="clear-history-btn" class="ghost">히스토리 초기화</button>
        </div>
        <table>
          <thead>
            <tr>
              <th>모듈</th>
              <th>제목</th>
              <th>리스크점수</th>
              <th>시간</th>
            </tr>
          </thead>
          <tbody>
            ${historyRows}
          </tbody>
        </table>
      </section>
    `;

    const clearBtn = qs('#clear-history-btn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        saveCases([]);
        setCurrentCaseId('');
        renderHome();
        window.location.reload();
      });
    }
  }

  /**
   * Module: Noncovered (standalone form + standalone result)
   */
  function renderNoncovered() {
    app.innerHTML = `
      <section class="card">
        <button class="ghost home-link-btn" onclick="location.hash='#/'">← 홈으로</button>
        <h2>비급여보고 QA 패키지</h2>
        <p class="privacy-note">개인정보 입력 금지: 환자명·주민번호·연락처·주소를 입력하지 마세요.</p>

        <div class="module-shell">
          <section class="card" aria-label="비급여 보고 입력 폼">
            <div class="row">
              <label for="nc-facility">기관 유형</label>
              <select id="nc-facility">
                <option value="dental_clinic">dental_clinic</option>
                <option value="clinic">clinic</option>
                <option value="hospital">hospital</option>
              </select>
            </div>
            <div class="row">
              <label for="nc-title">케이스 제목</label>
              <input id="nc-title" type="text" placeholder="예: 2026-02 치과 비급여 보고 QA">
            </div>

            <div class="grid-2">
              <div class="row">
                <label for="nc-year">대상 기간(연도)</label>
                <input id="nc-year" type="number" min="2000" max="2200" value="${new Date().getFullYear()}">
              </div>
              <div class="row">
                <label for="nc-month">대상 기간(월)</label>
                <input id="nc-month" type="number" min="1" max="12" value="${new Date().getMonth() + 1}">
              </div>
            </div>

            <div class="row">
              <label>항목</label>
              <div>
                <table id="nc-item-table" class="module-table">
                  <thead>
                    <tr>
                      <th>code</th>
                      <th>name</th>
                      <th>price</th>
                      <th>unit</th>
                      <th>count (optional)</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody id="nc-item-body"></tbody>
                </table>
                <div class="toolbar" style="margin-top:8px;">
                  <button id="nc-add-row-btn" type="button" class="ghost">+ 항목 추가</button>
                  <button id="nc-sample-btn" type="button" class="ghost">예시 채우기</button>
                </div>
              </div>
            </div>

            <div class="toolbar">
              <button id="nc-run-btn" type="button">QA 실행</button>
              <button id="nc-reset-btn" type="button" class="ghost">폼 초기화</button>
            </div>
            <p id="nc-msg" class="muted" role="status"></p>
          </section>

          <section class="card result-col">
            <div class="pipeline" id="nc-pipeline">
              <div class="step" data-step="ingest">ingest</div>
              <div class="step" data-step="redact">redact</div>
              <div class="step" data-step="analyze">analyze</div>
              <div class="step" data-step="report">report</div>
            </div>
            <p id="nc-status" class="status-line"></p>

            <section id="nc-redaction" class="result-view hidden"></section>
            <section id="nc-report" class="result-view hidden"></section>
            <section id="nc-empty" class="result-view">
              <p class="muted">먼저 입력 후 QA 실행을 눌러 파이프라인을 시작하세요.</p>
            </section>
          </section>
        </div>
      </section>
    `;

    initNoncovered();
  }

  function initNoncovered() {
    const body = qs('#nc-item-body');
    const msg = qs('#nc-msg');
    const addRowBtn = qs('#nc-add-row-btn');
    const sampleBtn = qs('#nc-sample-btn');
    const runBtn = qs('#nc-run-btn');
    const resetBtn = qs('#nc-reset-btn');
    const proceedBtn = () => qs('#nc-proceed-btn');

    body.innerHTML = '';
    addItemRowNoncovered(body, { code: 'NC001', name: '스케일링', price: '80000', unit: 'won', count: '1' });
    addItemRowNoncovered(body);

    addRowBtn.addEventListener('click', () => addItemRowNoncovered(body));

    qsa('.nc-remove-item', body).forEach((btn) => {
      btn.addEventListener('click', (event) => {
        const row = event.target.closest('tr');
        if (row) {
          row.remove();
        }
      });
    });

    sampleBtn.addEventListener('click', () => {
      body.innerHTML = '';
      addItemRowNoncovered(body, { code: 'NC001', name: '스케일링', price: '80000', unit: 'won', count: '12' });
      addItemRowNoncovered(body, { code: 'NC210', name: '투명교정', price: '350', unit: 'thousand_won', count: '1' });
      addItemRowNoncovered(body, { code: 'NC015', name: '임플란트', price: '0', unit: 'won', count: '1' });
      setMsg(msg, '예시 데이터가 입력되었습니다.');
    });

    runBtn.addEventListener('click', async () => {
      setMsg(msg, '');
      const payload = collectNoncoveredPayload();
      if (!payload.ok) {
        setMsg(msg, payload.error, true);
        return;
      }

      setPipelineState('nc', 'ingest');
      setStatus('nc', '입력 수집 완료', false);

      const rawText = buildNoncoveredRawText(payload.data);
      const redacted = redactText(rawText);

      const caseItem = createCase({
        moduleType: 'noncovered',
        facilityType: payload.data.facilityType,
        title: payload.data.title,
        payload: payload.data,
        rawText: rawText,
        redactions: redacted.redactions
      });
      caseItem.input.sanitizedText = redacted.sanitized;
      addAudit(caseItem, 'cases.create', { facilityType: payload.data.facilityType });

      hideNoncoveredResultPanels();
      renderNoncoveredRedaction(caseItem);

      saveNewCase(caseItem);
      setStatus('nc', '마스킹 검토 단계로 이동', false);
      setPipelineState('nc', 'redact');
      saveCases(getCases().map((item) => (item.id === caseItem.id ? caseItem : item)));

      setMsg(msg, '마스킹 항목을 검토한 뒤 [이대로 진행] 버튼을 눌러 분석을 시작하세요.');
    });

    resetBtn.addEventListener('click', () => {
      body.innerHTML = '';
      addItemRowNoncovered(body, { code: 'NC001', name: '스케일링', price: '80000', unit: 'won', count: '1' });
      qs('#nc-title').value = '';
      qs('#nc-year').value = String(new Date().getFullYear());
      qs('#nc-month').value = String(new Date().getMonth() + 1);
      hideNoncoveredResultPanels();
      qs('#nc-empty').classList.remove('hidden');
      setMsg(msg, '폼이 초기화되었습니다.');
    });
  }

  function addItemRowNoncovered(tbody, item = {}) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" class="nc-code" value="${escapeHtml(item.code || '')}" placeholder="NC001"></td>
      <td><input type="text" class="nc-name" value="${escapeHtml(item.name || '')}" placeholder="항목명"></td>
      <td><input type="number" class="nc-price" value="${escapeHtml(item.price || '')}" placeholder="금액"></td>
      <td>
        <select class="nc-unit">
          <option value="won" ${item.unit === 'won' || !item.unit ? 'selected' : ''}>won</option>
          <option value="thousand_won" ${item.unit === 'thousand_won' ? 'selected' : ''}>thousand_won</option>
        </select>
      </td>
      <td><input type="number" class="nc-count" value="${escapeHtml(item.count || '')}" placeholder="선택"></td>
      <td><button type="button" class="ghost nc-remove-item" aria-label="행 삭제">삭제</button></td>
    `;
    tbody.appendChild(tr);

    tr.querySelector('.nc-remove-item').addEventListener('click', () => {
      if (!tbody.querySelectorAll('tr').length) return;
      tr.remove();
    });
  }

  function collectNoncoveredPayload() {
    const title = qs('#nc-title').value.trim();
    const facilityType = qs('#nc-facility').value;
    const year = toInt(qs('#nc-year').value, 0);
    const month = toInt(qs('#nc-month').value, 0);
    const rows = qsa('#nc-item-body tr');

    if (!title) {
      return { ok: false, error: '케이스 제목은 필수입니다.' };
    }

    if (!facilityType) {
      return { ok: false, error: '기관 유형은 필수입니다.' };
    }

    if (!year || month < 1 || month > 12) {
      return { ok: false, error: '대상 기간(year/month)은 1~12 범위를 맞춰 입력하세요.' };
    }

    const items = rows
      .map((row, index) => {
        const code = qs('.nc-code', row).value.trim();
        const name = qs('.nc-name', row).value.trim();
        const price = Number(qs('.nc-price', row).value || 0);
        const unit = qs('.nc-unit', row).value;
        const countRaw = qs('.nc-count', row).value;
        const count = countRaw === '' ? null : Number(countRaw);
        if (!code && !name && price === 0 && count === null) {
          return null;
        }

        return { code, name, price, unit, count, rowIndex: index + 1 };
      })
      .filter(Boolean);

    if (!items.length) {
      return { ok: false, error: '최소 1개 이상의 항목이 필요합니다.' };
    }

    return {
      ok: true,
      data: {
        title,
        facilityType,
        year,
        month,
        items
      }
    };
  }

  function buildNoncoveredRawText(payload) {
    const lines = [];
    lines.push(`모듈: noncovered`);
    lines.push(`기관유형: ${payload.facilityType}`);
    lines.push(`기간: ${payload.year}-${String(payload.month).padStart(2, '0')}`);
    lines.push('항목:');
    payload.items.forEach((item) => {
      lines.push(`${item.code || '-'} | ${item.name || '-'} | ${item.price} | ${item.unit} | ${item.count ?? '-'}`);
    });
    return lines.join('\n');
  }

  function hideNoncoveredResultPanels() {
    qs('#nc-empty')?.classList.add('hidden');
    qs('#nc-redaction')?.classList.add('hidden');
    qs('#nc-report')?.classList.add('hidden');
  }

  function renderNoncoveredRedaction(caseItem) {
    const redactionContainer = qs('#nc-redaction');
    const list = caseItem.redactions || [];
    const rows = list.length
      ? list.map((item) => `
        <tr>
          <td>${escapeHtml(item.kind)}</td>
          <td>${escapeHtml(item.context || item.before)}</td>
          <td>${escapeHtml(item.after)}</td>
        </tr>
      `).join('')
      : '<tr><td colspan="3">탐지된 민감정보가 없습니다.</td></tr>';

    redactionContainer.innerHTML = `
      <h3>Redaction Preview</h3>
      <p class="muted">마스킹 항목을 확인하고 '이대로 진행'을 눌러 분석으로 넘어가세요.</p>
      <table>
        <thead>
          <tr>
            <th>kind</th>
            <th>원문 일부(앞뒤 10자)</th>
            <th>마스킹 결과</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="toolbar" style="margin-top:10px;">
        <button id="nc-proceed-btn" type="button">이대로 진행</button>
      </div>
    `;

    redactionContainer.classList.remove('hidden');
    qs('#nc-redaction')?.classList.remove('hidden');

    const proceed = qs('#nc-proceed-btn');
    if (proceed) {
      proceed.addEventListener('click', () => {
        analyzeCase(caseItem.id, 'noncovered', 'nc');
      });
    }
  }

  function renderNoncoveredReport(caseItem) {
    if (!caseItem.report) return;
    const report = caseItem.report;
    const stat = severityStats(report.issues || []);

    const issueRows = report.issues.length
      ? report.issues
          .map((issue) => `
            <article class="issue-card ${issue.severity}">
              <div class="issue-head">
                <span class="badge ${issue.severity}">${issue.severity}</span>
                <strong>${escapeHtml(issue.title)}</strong>
              </div>
              <p>${escapeHtml(issue.rationale)}</p>
              <ul>${issue.recommendedActions.map((act) => `<li>${escapeHtml(act)}</li>`).join('')}</ul>
            </article>
          `).join('')
      : '<p>이슈가 없습니다.</p>';

    const checklistRows = report.checklist
      .map((item, index) => `
        <label class="check-row">
          <input type="checkbox" data-checklist-index="${index}" ${item.done ? 'checked' : ''}>
          ${escapeHtml(item.title)}
        </label>
      `).join('');

    const normalizedRows = (report.outputs.normalizedItemsPreview || []).map((row) => `
      <tr>
        <td>${escapeHtml(row.code || '')}</td>
        <td>${escapeHtml(row.name || '')}</td>
        <td>${row.price ?? '-'}</td>
        <td>${escapeHtml(row.unit || '')}</td>
        <td>${row.count ?? '-'}</td>
      </tr>
    `).join('');

    qs('#nc-report').innerHTML = `
      <div class="home-header">
        <h3>분석 결과</h3>
        <div class="toolbar">
          <button id="nc-export-btn" type="button" class="secondary">PDF로 내보내기</button>
        </div>
      </div>

      <div class="score-grid">
        <article>
          <p>riskScore</p>
          <strong>${report.summary.riskScore}</strong>
        </article>
        <article>
          <p>issueCount</p>
          <strong>${report.summary.issueCount}</strong>
        </article>
        <article>
          <p>severity</p>
          <strong>high ${stat.high} / med ${stat.med} / low ${stat.low}</strong>
        </article>
      </div>

      <section>
        <h4>Issues</h4>
        ${issueRows}
      </section>

      <section>
        <h4>Checklist</h4>
        <div>${checklistRows}</div>
      </section>

      <section>
        <h4>Outputs</h4>
        <p><strong>submissionNotes:</strong> ${escapeHtml(report.outputs.submissionNotes || '-')}</p>
        <p><strong>filenameConvention:</strong> ${escapeHtml(report.outputs.filenameConvention || '-')}</p>
        <p><strong>normalizedItemsPreview</strong></p>
        <table>
          <thead>
            <tr><th>code</th><th>name</th><th>price</th><th>unit</th><th>count</th></tr>
          </thead>
          <tbody>${normalizedRows || '<tr><td colspan="5">항목이 없습니다.</td></tr>'}</tbody>
        </table>
      </section>

      <section>
        <h4>Audit</h4>
        ${renderAudit(caseItem.auditLogs)}
      </section>

      <section>
        <h4>Evidence Highlighter</h4>
        <div id="nc-evidence-list" class="evidence-list"></div>
        <pre id="nc-evidence-preview" class="snippet-area">${escapeHtml(caseItem.input.sanitizedText)}</pre>
      </section>
    `;

    renderEvidenceList('nc', report.issues, caseItem);
    qs('#nc-report').classList.remove('hidden');
    qs('#nc-redaction').classList.add('hidden');
    qs('#nc-empty').classList.add('hidden');
    setPipelineState('nc', 'report');
    setStatus('nc', '분석 완료', false);

    const exportBtn = qs('#nc-export-btn');
    exportBtn?.addEventListener('click', () => {
      addAudit(caseItem, 'report.export', {});
      updateCurrentCase(caseItem.id);
      exportReport(caseItem);
    });

    qs('#nc-report')
      .querySelectorAll('.check-row input[type="checkbox"]')
      .forEach((checkbox) => {
        checkbox.addEventListener('change', (event) => {
          const rowIndex = Number(event.currentTarget.dataset.checklistIndex);
          const updated = updateCase(caseItem.id, (current) => {
            if (!current.report || !current.report.checklist[rowIndex]) return current;
            current.report.checklist[rowIndex].done = event.currentTarget.checked;
            addAudit(current, 'report.checklist.update', { index: rowIndex, done: event.currentTarget.checked });
            return current;
          });
          if (updated) {
            setStatus('nc', '체크리스트가 저장되었습니다.', false);
            setTimeout(() => setStatus('nc', '', false), 1200);
          }
        });
      });
  }

  /**
   * Module: Consent
   */
  function renderConsent() {
    app.innerHTML = `
      <section class="card">
        <button class="ghost home-link-btn" onclick="location.hash='#/'">← 홈으로</button>
        <h2>동의서·설명기록 패키지</h2>
        <p class="privacy-note">개인정보 입력 금지: 환자명, 주민번호, 연락처, 주소는 입력하지 마세요.</p>

        <div class="module-shell">
          <section class="card" aria-label="동의서 입력 폼">
            <div class="row">
              <label for="cs-facility">기관 유형</label>
              <select id="cs-facility">
                <option value="dental_clinic">dental_clinic</option>
                <option value="clinic">clinic</option>
                <option value="hospital">hospital</option>
              </select>
            </div>
            <div class="row">
              <label for="cs-title">케이스 제목</label>
              <input id="cs-title" type="text" placeholder="예: 임플란트 설명기록 QA">
            </div>
            <div class="row">
              <label for="cs-procedure">진단/시술명</label>
              <input id="cs-procedure" type="text" placeholder="임플란트 식립">
            </div>
            <div class="row">
              <label for="cs-diagnosis">진단/상태 요약</label>
              <textarea id="cs-diagnosis" rows="3" placeholder="진단 요약을 입력하세요"></textarea>
            </div>
            <div class="grid-2">
              <div class="row">
                <label for="cs-alternatives">대안</label>
                <textarea id="cs-alternatives" rows="3" placeholder="예: 크라운, 임플란트 재시술 대안 등"></textarea>
              </div>
              <div class="row">
                <label for="cs-risks">risk concerns</label>
                <textarea id="cs-risks" rows="3" placeholder="예: 신경 손상, 통증, 부작용"></textarea>
              </div>
            </div>
            <div class="row">
              <label for="cs-aftercare">사후관리</label>
              <textarea id="cs-aftercare" rows="3" placeholder="예: 통증, 냉온교차 자극 주의"></textarea>
            </div>
            <div class="grid-2">
              <div class="row">
                <label for="cs-cost-min">비용 범위 최소(원)</label>
                <input id="cs-cost-min" type="number" min="0" placeholder="예: 2000000">
              </div>
              <div class="row">
                <label for="cs-cost-max">비용 범위 최대(원)</label>
                <input id="cs-cost-max" type="number" min="0" placeholder="예: 4000000">
              </div>
            </div>
            <div class="row">
              <label for="cs-audience">audienceLevel</label>
              <select id="cs-audience">
                <option value="easy">easy</option>
                <option value="standard">standard</option>
              </select>
            </div>

            <div class="toolbar">
              <button id="cs-run-btn" type="button">설명/기록 생성</button>
              <button id="cs-sample-btn" type="button" class="ghost">예시 채우기</button>
              <button id="cs-reset-btn" type="button" class="ghost">폼 초기화</button>
            </div>
            <p id="cs-msg" class="muted" role="status"></p>
          </section>

          <section class="card result-col">
            <div class="pipeline" id="cs-pipeline">
              <div class="step" data-step="ingest">ingest</div>
              <div class="step" data-step="redact">redact</div>
              <div class="step" data-step="analyze">analyze</div>
              <div class="step" data-step="report">report</div>
            </div>
            <p id="cs-status" class="status-line"></p>
            <section id="cs-redaction" class="result-view hidden"></section>
            <section id="cs-report" class="result-view hidden"></section>
            <section id="cs-empty" class="result-view">
              <p class="muted">설명 필드를 입력하고 생성 버튼을 눌러 분석을 시작하세요.</p>
            </section>
          </section>
        </div>
      </section>
    `;

    initConsent();
  }

  function initConsent() {
    const msg = qs('#cs-msg');
    const runBtn = qs('#cs-run-btn');
    const sampleBtn = qs('#cs-sample-btn');
    const resetBtn = qs('#cs-reset-btn');

    sampleBtn.addEventListener('click', () => {
      qs('#cs-title').value = '임플란트 설명기록 QA';
      qs('#cs-procedure').value = '임플란트 식립';
      qs('#cs-diagnosis').value = '치아 보철물 미흡, 잇몸 상태 평가 필요';
      qs('#cs-alternatives').value = '레진 충전, 브릿지 시술';
      qs('#cs-risks').value = '감염, 출혈, 신경 손상, 통증';
      qs('#cs-aftercare').value = '통증·붓기 체크, 상·온 교차 회피, 24시간 내 응급 연락';
      setMsg(msg, '예시가 채워졌습니다.');
    });

    resetBtn.addEventListener('click', () => {
      ['cs-title', 'cs-procedure', 'cs-diagnosis', 'cs-alternatives', 'cs-risks', 'cs-aftercare', 'cs-cost-min', 'cs-cost-max'].forEach((id) => {
        const el = qs(`#${id}`);
        if (el) el.value = '';
      });
      setMsg(msg, '폼을 초기화했습니다.');
      hideConsentResultPanels();
    });

    runBtn.addEventListener('click', async () => {
      setMsg(msg, '');
      const payload = collectConsentPayload();
      if (!payload.ok) {
        setMsg(msg, payload.error, true);
        return;
      }

      setPipelineState('cs', 'ingest');
      setStatus('cs', '입력 수집 완료', false);

      const rawText = buildConsentRawText(payload.data);
      const redacted = redactText(rawText);

      const caseItem = createCase({
        moduleType: 'consent',
        facilityType: payload.data.facilityType,
        title: payload.data.title,
        payload: payload.data,
        rawText,
        redactions: redacted.redactions
      });
      caseItem.input.sanitizedText = redacted.sanitized;
      addAudit(caseItem, 'cases.create', { facilityType: payload.data.facilityType });

      hideConsentResultPanels();
      renderConsentRedaction(caseItem);
      saveNewCase(caseItem);
      setPipelineState('cs', 'redact');
      setStatus('cs', '마스킹 검토 단계로 이동', false);
      saveCases(getCases().map((item) => (item.id === caseItem.id ? caseItem : item)));
      setMsg(msg, '마스킹 항목을 검토한 뒤 [이대로 진행] 버튼을 눌러 분석을 시작하세요.');
    });
  }

  function collectConsentPayload() {
    const facilityType = qs('#cs-facility').value;
    const title = qs('#cs-title').value.trim();
    const procedureName = qs('#cs-procedure').value.trim();
    const diagnosisSummary = qs('#cs-diagnosis').value.trim();
    const alternatives = qs('#cs-alternatives').value.trim();
    const risksConcerns = qs('#cs-risks').value.trim();
    const aftercare = qs('#cs-aftercare').value.trim();
    const costRangeMin = qs('#cs-cost-min').value === '' ? null : Number(qs('#cs-cost-min').value);
    const costRangeMax = qs('#cs-cost-max').value === '' ? null : Number(qs('#cs-cost-max').value);
    const audienceLevel = qs('#cs-audience').value;

    if (!title) {
      return { ok: false, error: '케이스 제목은 필수입니다.' };
    }
    if (!procedureName) {
      return { ok: false, error: '진단/시술명은 필수입니다.' };
    }

    if (costRangeMin !== null && Number.isNaN(costRangeMin)) {
      return { ok: false, error: '비용 범위 최소값이 유효하지 않습니다.' };
    }
    if (costRangeMax !== null && Number.isNaN(costRangeMax)) {
      return { ok: false, error: '비용 범위 최대값이 유효하지 않습니다.' };
    }
    if (costRangeMin !== null && costRangeMax !== null && costRangeMin > costRangeMax) {
      return { ok: false, error: '비용 최소값이 최대값보다 클 수 없습니다.' };
    }

    return {
      ok: true,
      data: {
        facilityType,
        title,
        procedureName,
        diagnosisSummary,
        alternatives,
        risksConcerns,
        aftercare,
        costRange: {
          min: costRangeMin,
          max: costRangeMax
        },
        audienceLevel
      }
    };
  }

  function buildConsentRawText(payload) {
    const range = [];
    if (payload.costRange.min !== null) range.push(`min:${payload.costRange.min}`);
    if (payload.costRange.max !== null) range.push(`max:${payload.costRange.max}`);

    return [
      `모듈: consent`,
      `기관유형: ${payload.facilityType}`,
      `진단/시술: ${payload.procedureName}`,
      `진단요약: ${payload.diagnosisSummary || '(none)'}`,
      `대안: ${payload.alternatives || '(none)'}`,
      `위험: ${payload.risksConcerns || '(none)'}`,
      `사후관리: ${payload.aftercare || '(none)'}`,
      `비용범위: ${range.length ? range.join(', ') : '(none)'}`,
      `audience: ${payload.audienceLevel}`
    ].join('\n');
  }

  function hideConsentResultPanels() {
    qs('#cs-empty')?.classList.add('hidden');
    qs('#cs-redaction')?.classList.add('hidden');
    qs('#cs-report')?.classList.add('hidden');
  }

  function renderConsentRedaction(caseItem) {
    const redactionContainer = qs('#cs-redaction');
    const list = caseItem.redactions || [];
    const rows = list.length
      ? list.map((item) => `
        <tr>
          <td>${escapeHtml(item.kind)}</td>
          <td>${escapeHtml(item.context || item.before)}</td>
          <td>${escapeHtml(item.after)}</td>
        </tr>
      `).join('')
      : '<tr><td colspan="3">탐지된 민감정보가 없습니다.</td></tr>';

    redactionContainer.innerHTML = `
      <h3>Redaction Preview</h3>
      <p class="muted">마스킹 항목을 확인하고 '이대로 진행'을 눌러 분석으로 넘어가세요.</p>
      <table>
        <thead>
          <tr>
            <th>kind</th>
            <th>원문 일부(앞뒤 10자)</th>
            <th>마스킹 결과</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="toolbar" style="margin-top:10px;">
        <button id="cs-proceed-btn" type="button">이대로 진행</button>
      </div>
    `;

    redactionContainer.classList.remove('hidden');

    const proceed = qs('#cs-proceed-btn');
    if (proceed) {
      proceed.addEventListener('click', () => {
        analyzeCase(caseItem.id, 'consent', 'cs');
      });
    }
  }

  function renderConsentReport(caseItem) {
    if (!caseItem.report) return;
    const report = caseItem.report;
    const stat = severityStats(report.issues || []);

    const issueRows = report.issues.length
      ? report.issues
          .map((issue) => `
            <article class="issue-card ${issue.severity}">
              <div class="issue-head">
                <span class="badge ${issue.severity}">${issue.severity}</span>
                <strong>${escapeHtml(issue.title)}</strong>
              </div>
              <p>${escapeHtml(issue.rationale)}</p>
              <ul>${issue.recommendedActions.map((act) => `<li>${escapeHtml(act)}</li>`).join('')}</ul>
            </article>
          `).join('')
      : '<p>이슈가 없습니다.</p>';

    const checklistRows = report.checklist
      .map((item, index) => `
        <label class="check-row">
          <input type="checkbox" data-checklist-index="${index}" ${item.done ? 'checked' : ''}>
          ${escapeHtml(item.title)}
        </label>
      `).join('');

    const risks = report.outputs.keyRisksBullets || [];
    const risksList = risks.length ? `<ul>${risks.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : '<p>-</p>';

    qs('#cs-report').innerHTML = `
      <div class="home-header">
        <h3>분석 결과</h3>
        <div class="toolbar">
          <button id="cs-export-btn" type="button" class="secondary">PDF로 내보내기</button>
          <button id="cs-copy-btn" type="button" class="ghost">차트용 기록 복사</button>
        </div>
      </div>

      <div class="score-grid">
        <article>
          <p>riskScore</p>
          <strong>${report.summary.riskScore}</strong>
        </article>
        <article>
          <p>issueCount</p>
          <strong>${report.summary.issueCount}</strong>
        </article>
        <article>
          <p>severity</p>
          <strong>high ${stat.high} / med ${stat.med} / low ${stat.low}</strong>
        </article>
      </div>

      <section>
        <h4>Issues</h4>
        ${issueRows}
      </section>

      <section>
        <h4>Checklist</h4>
        <div>${checklistRows}</div>
      </section>

      <section>
        <h4>Outputs</h4>
        <p><strong>patientExplanation:</strong> ${escapeHtml(report.outputs.patientExplanation || '-')}</p>
        <p><strong>chartNarrative:</strong> ${escapeHtml(report.outputs.chartNarrative || '-')}</p>
        <p><strong>keyRisksBullets</strong></p>
        ${risksList}
      </section>

      <section>
        <h4>Audit</h4>
        ${renderAudit(caseItem.auditLogs)}
      </section>

      <section>
        <h4>Evidence Highlighter</h4>
        <div id="cs-evidence-list" class="evidence-list"></div>
        <pre id="cs-evidence-preview" class="snippet-area">${escapeHtml(caseItem.input.sanitizedText)}</pre>
      </section>
    `;

    renderEvidenceList('cs', report.issues, caseItem);
    qs('#cs-report').classList.remove('hidden');
    qs('#cs-redaction').classList.add('hidden');
    qs('#cs-empty').classList.add('hidden');
    setPipelineState('cs', 'report');
    setStatus('cs', '분석 완료', false);

    const exportBtn = qs('#cs-export-btn');
    const copyBtn = qs('#cs-copy-btn');

    exportBtn?.addEventListener('click', () => {
      addAudit(caseItem, 'report.export', {});
      updateCurrentCase(caseItem.id);
      exportReport(caseItem);
    });

    copyBtn?.addEventListener('click', async () => {
      const text = caseItem.report.outputs.chartNarrative;
      if (!text) return;
      await navigator.clipboard.writeText(text);
      addAudit(caseItem, 'report.copy.chartNarrative', {});
      updateCurrentCase(caseItem.id);
      setStatus('cs', '차트용 기록이 클립보드에 복사되었습니다.', false);
      setTimeout(() => setStatus('cs', '', false), 1200);
    });

    qs('#cs-report')
      .querySelectorAll('.check-row input[type="checkbox"]')
      .forEach((checkbox) => {
        checkbox.addEventListener('change', (event) => {
          const rowIndex = Number(event.currentTarget.dataset.checklistIndex);
          const updated = updateCase(caseItem.id, (current) => {
            if (!current.report || !current.report.checklist[rowIndex]) return current;
            current.report.checklist[rowIndex].done = event.currentTarget.checked;
            addAudit(current, 'report.checklist.update', { index: rowIndex, done: event.currentTarget.checked });
            return current;
          });
          if (updated) {
            setStatus('cs', '체크리스트가 저장되었습니다.', false);
            setTimeout(() => setStatus('cs', '', false), 1200);
          }
        });
      });
  }

  /**
   * Module: Contract
   */
  function renderContract() {
    app.innerHTML = `
      <section class="card">
        <button class="ghost home-link-btn" onclick="location.hash='#/'">← 홈으로</button>
        <h2>계약서 체크 패키지</h2>
        <p class="privacy-note">개인정보 입력 금지: 환자명/연락처/생년월일/주민번호는 입력하지 마세요.</p>

        <div class="module-shell">
          <section class="card" aria-label="계약서 체크 입력 폼">
            <div class="row">
              <label for="ct-facility">기관 유형</label>
              <select id="ct-facility">
                <option value="dental_clinic">dental_clinic</option>
                <option value="clinic">clinic</option>
                <option value="hospital">hospital</option>
              </select>
            </div>
            <div class="row">
              <label for="ct-title">케이스 제목</label>
              <input id="ct-title" type="text" placeholder="예: 장비 임대 계약 리스크 점검">
            </div>
            <div class="row">
              <label for="ct-contract-type">contractType</label>
              <select id="ct-contract-type">
                <option value="lease">lease</option>
                <option value="labor">labor</option>
                <option value="equipment">equipment</option>
                <option value="dpa">dpa</option>
                <option value="general">general</option>
              </select>
            </div>
            <div class="row">
              <label for="ct-contract-text">계약서 본문</label>
              <textarea id="ct-contract-text" rows="9" placeholder="계약서 본문 텍스트를 붙여넣으세요"></textarea>
            </div>
            <div class="row">
              <label for="ct-counterparty">contractType 상대방</label>
              <input id="ct-counterparty" type="text" placeholder="필요시 입력">
            </div>
            <div class="grid-2">
              <div class="row">
                <label for="ct-key-price">keyTerms.price</label>
                <input id="ct-key-price" type="number" min="0" placeholder="예: 5000000">
              </div>
              <div class="row">
                <label for="ct-key-term">keyTerms.termMonths</label>
                <input id="ct-key-term" type="number" min="1" placeholder="예: 12">
              </div>
            </div>

            <div class="toolbar">
              <button id="ct-run-btn" type="button">리스크 체크</button>
              <button id="ct-sample-btn" type="button" class="ghost">예시 채우기</button>
              <button id="ct-reset-btn" type="button" class="ghost">폼 초기화</button>
            </div>
            <p id="ct-msg" class="muted" role="status"></p>
          </section>

          <section class="card result-col">
            <div class="pipeline" id="ct-pipeline">
              <div class="step" data-step="ingest">ingest</div>
              <div class="step" data-step="redact">redact</div>
              <div class="step" data-step="analyze">analyze</div>
              <div class="step" data-step="report">report</div>
            </div>
            <p id="ct-status" class="status-line"></p>

            <section id="ct-redaction" class="result-view hidden"></section>
            <section id="ct-report" class="result-view hidden"></section>
            <section id="ct-empty" class="result-view">
              <p class="muted">최소 200자 이상의 계약서를 붙여넣고 체크 버튼을 누르세요.</p>
            </section>
          </section>
        </div>
      </section>
    `;

    initContract();
  }

  function initContract() {
    const msg = qs('#ct-msg');
    const runBtn = qs('#ct-run-btn');
    const sampleBtn = qs('#ct-sample-btn');
    const resetBtn = qs('#ct-reset-btn');

    sampleBtn.addEventListener('click', () => {
      qs('#ct-title').value = '서비스 위탁 및 장비 임대 계약 점검';
      qs('#ct-contract-type').value = 'lease';
      qs('#ct-contract-text').value =
        '본 계약은 자동갱신으로 1년씩 연장됩니다.\n\n' +
        '갑은 관할 법원은 을의 본점 소재지의 법원으로 한다고 한다.\n\n' +
        '위약금 및 손해배상은 본 계약 해지 시 상대방에게 발생한 모든 손해를 무제한 배상한다.\n\n' +
        '갑은 본 계약상 데이터 처리 책임과 사고 통지를 7일 이내로 통보해야 한다.\n\n' +
        '재위탁 시 사전 동의를 받지 않으면 안 되며, 자료 반환 및 데이터 소유권은 갑에게만 귀속된다.';
      qs('#ct-key-price').value = '12000000';
      qs('#ct-key-term').value = '24';
      setMsg(msg, '예시 데이터가 채워졌습니다.');
    });

    resetBtn.addEventListener('click', () => {
      ['ct-title', 'ct-contract-text', 'ct-counterparty', 'ct-key-price', 'ct-key-term'].forEach((id) => {
        const el = qs(`#${id}`);
        if (el) el.value = '';
      });
      setMsg(msg, '폼을 초기화했습니다.');
      hideContractResultPanels();
    });

    runBtn.addEventListener('click', async () => {
      setMsg(msg, '');
      const payload = collectContractPayload();
      if (!payload.ok) {
        setMsg(msg, payload.error, true);
        return;
      }

      setPipelineState('ct', 'ingest');
      setStatus('ct', '입력 수집 완료', false);

      const rawText = buildContractRawText(payload.data);
      const redacted = redactText(rawText);
      const caseItem = createCase({
        moduleType: 'contract',
        facilityType: payload.data.facilityType,
        title: payload.data.title,
        payload: payload.data,
        rawText,
        redactions: redacted.redactions
      });
      caseItem.input.sanitizedText = redacted.sanitized;
      addAudit(caseItem, 'cases.create', { facilityType: payload.data.facilityType });

      hideContractResultPanels();
      renderContractRedaction(caseItem);
      saveNewCase(caseItem);
      setPipelineState('ct', 'redact');
      setStatus('ct', '마스킹 검토 단계로 이동', false);
      saveCases(getCases().map((item) => (item.id === caseItem.id ? caseItem : item)));
      setMsg(msg, '마스킹 항목을 검토한 뒤 [이대로 진행] 버튼을 눌러 분석을 시작하세요.');
    });
  }

  function collectContractPayload() {
    const facilityType = qs('#ct-facility').value;
    const title = qs('#ct-title').value.trim();
    const contractType = qs('#ct-contract-type').value;
    const contractText = qs('#ct-contract-text').value.trim();
    const counterparty = qs('#ct-counterparty').value.trim();
    const keyPrice = qs('#ct-key-price').value === '' ? null : Number(qs('#ct-key-price').value);
    const keyTermMonths = qs('#ct-key-term').value === '' ? null : Number(qs('#ct-key-term').value);

    if (!title) {
      return { ok: false, error: '케이스 제목은 필수입니다.' };
    }
    if (!contractText) {
      return { ok: false, error: '계약서 본문은 필수입니다.' };
    }
    if (contractText.length < 200) {
      return { ok: false, error: '계약서 본문은 최소 200자 이상이어야 합니다.' };
    }
    if (keyPrice !== null && Number.isNaN(keyPrice)) {
      return { ok: false, error: 'keyTerms.price 값이 올바르지 않습니다.' };
    }
    if (keyTermMonths !== null && Number.isNaN(keyTermMonths)) {
      return { ok: false, error: 'keyTerms.termMonths 값이 올바르지 않습니다.' };
    }

    return {
      ok: true,
      data: {
        facilityType,
        title,
        contractType,
        contractText,
        counterparty,
        keyTerms: {
          price: keyPrice,
          termMonths: keyTermMonths
        }
      }
    };
  }

  function buildContractRawText(payload) {
    return [
      `모듈: contract`,
      `기관유형: ${payload.facilityType}`,
      `contractType: ${payload.contractType}`,
      `counterparty: ${payload.counterparty || '(none)'}`,
      `keyTerms: price=${payload.keyTerms.price ?? '-'}, termMonths=${payload.keyTerms.termMonths ?? '-'}`,
      '---본문---',
      payload.contractText
    ].join('\n');
  }

  function hideContractResultPanels() {
    qs('#ct-empty')?.classList.add('hidden');
    qs('#ct-redaction')?.classList.add('hidden');
    qs('#ct-report')?.classList.add('hidden');
  }

  function renderContractRedaction(caseItem) {
    const redactionContainer = qs('#ct-redaction');
    const list = caseItem.redactions || [];
    const rows = list.length
      ? list.map((item) => `
        <tr>
          <td>${escapeHtml(item.kind)}</td>
          <td>${escapeHtml(item.context || item.before)}</td>
          <td>${escapeHtml(item.after)}</td>
        </tr>
      `).join('')
      : '<tr><td colspan="3">탐지된 민감정보가 없습니다.</td></tr>';

    redactionContainer.innerHTML = `
      <h3>Redaction Preview</h3>
      <p class="muted">마스킹 항목을 확인하고 '이대로 진행'을 눌러 분석으로 넘어가세요.</p>
      <table>
        <thead>
          <tr>
            <th>kind</th>
            <th>원문 일부(앞뒤 10자)</th>
            <th>마스킹 결과</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="toolbar" style="margin-top:10px;">
        <button id="ct-proceed-btn" type="button">이대로 진행</button>
      </div>
    `;

    redactionContainer.classList.remove('hidden');

    const proceed = qs('#ct-proceed-btn');
    if (proceed) {
      proceed.addEventListener('click', () => {
        analyzeCase(caseItem.id, 'contract', 'ct');
      });
    }
  }

  function renderContractReport(caseItem) {
    if (!caseItem.report) return;
    const report = caseItem.report;
    const stat = severityStats(report.issues || []);

    const issueRows = report.issues.length
      ? report.issues
          .map((issue) => `
            <article class="issue-card ${issue.severity}">
              <div class="issue-head">
                <span class="badge ${issue.severity}">${issue.severity}</span>
                <strong>${escapeHtml(issue.title)}</strong>
              </div>
              <p>${escapeHtml(issue.rationale)}</p>
              <ul>${issue.recommendedActions.map((act) => `<li>${escapeHtml(act)}</li>`).join('')}</ul>
            </article>
          `).join('')
      : '<p>이슈가 없습니다.</p>';

    const checklistRows = report.checklist
      .map((item, index) => `
        <label class="check-row">
          <input type="checkbox" data-checklist-index="${index}" ${item.done ? 'checked' : ''}>
          ${escapeHtml(item.title)}
        </label>
      `).join('');

    const redFlags = report.outputs.redFlags || [];
    const negotiationQuestions = report.outputs.negotiationQuestions || [];
    const alternativeClauses = report.outputs.alternativeClauses || [];

    qs('#ct-report').innerHTML = `
      <div class="home-header">
        <h3>분석 결과</h3>
        <div class="toolbar">
          <button id="ct-export-btn" type="button" class="secondary">PDF로 내보내기</button>
        </div>
      </div>

      <div class="score-grid">
        <article>
          <p>riskScore</p>
          <strong>${report.summary.riskScore}</strong>
        </article>
        <article>
          <p>issueCount</p>
          <strong>${report.summary.issueCount}</strong>
        </article>
        <article>
          <p>severity</p>
          <strong>high ${stat.high} / med ${stat.med} / low ${stat.low}</strong>
        </article>
      </div>

      <section>
        <h4>redFlags</h4>
        <ul>${redFlags.length ? redFlags.map((item) => `<li>${escapeHtml(item)}</li>`).join('') : '<li>감지된 red flag가 없습니다.</li>'}</ul>
      </section>

      <section>
        <h4>Issues</h4>
        ${issueRows}
      </section>

      <section>
        <h4>Checklist</h4>
        <div>${checklistRows}</div>
      </section>

      <section>
        <h4>Outputs</h4>
        <p><strong>negotiationQuestions</strong></p>
        <ul>${negotiationQuestions.length ? negotiationQuestions.map((item) => `<li>${escapeHtml(item)}</li>`).join('') : '<li>-</li>'}</ul>
        <p><strong>alternativeClauses</strong></p>
        <ul>${alternativeClauses.length ? alternativeClauses.map((item) => `<li>${escapeHtml(item)}</li>`).join('') : '<li>-</li>'}</ul>
      </section>

      <section>
        <h4>Audit</h4>
        ${renderAudit(caseItem.auditLogs)}
      </section>

      <section>
        <h4>Evidence Highlighter</h4>
        <div id="ct-evidence-list" class="evidence-list"></div>
        <pre id="ct-evidence-preview" class="snippet-area">${escapeHtml(caseItem.input.sanitizedText)}</pre>
      </section>
    `;

    renderEvidenceList('ct', report.issues, caseItem);
    qs('#ct-report').classList.remove('hidden');
    qs('#ct-redaction').classList.add('hidden');
    qs('#ct-empty').classList.add('hidden');
    setPipelineState('ct', 'report');
    setStatus('ct', '분석 완료', false);

    const exportBtn = qs('#ct-export-btn');
    exportBtn?.addEventListener('click', () => {
      addAudit(caseItem, 'report.export', {});
      updateCurrentCase(caseItem.id);
      exportReport(caseItem);
    });

    qs('#ct-report')
      .querySelectorAll('.check-row input[type="checkbox"]')
      .forEach((checkbox) => {
        checkbox.addEventListener('change', (event) => {
          const rowIndex = Number(event.currentTarget.dataset.checklistIndex);
          const updated = updateCase(caseItem.id, (current) => {
            if (!current.report || !current.report.checklist[rowIndex]) return current;
            current.report.checklist[rowIndex].done = event.currentTarget.checked;
            addAudit(current, 'report.checklist.update', { index: rowIndex, done: event.currentTarget.checked });
            return current;
          });
          if (updated) {
            setStatus('ct', '체크리스트가 저장되었습니다.', false);
            setTimeout(() => setStatus('ct', '', false), 1200);
          }
        });
      });
  }

  /**
   * Shared analysis pipeline
   */
  function analyzeCase(caseId, moduleType, prefix) {
    const caseItem = getCaseById(caseId);
    if (!caseItem) {
      return;
    }

    if (state.running) {
      return;
    }

    state.running = true;
    setPipelineState(prefix, 'analyze');
    setStatus(prefix, '분석 중...', true);

    caseItem.status = 'processing';
    addAudit(caseItem, 'cases.analyze.start', { moduleType });
    updateCurrentCase(caseId);
    saveCases(getCases().map((item) => (item.id === caseId ? caseItem : item)));

    window.setTimeout(async () => {
      try {
        const baseIssues = generateRuleIssues(moduleType, caseItem.input.payload);
        let llmReport = null;

        try {
          llmReport = await analyzeWithEngine(moduleType, caseItem.input.payload, caseItem.input.sanitizedText);
        } catch {
          llmReport = null;
        }

        const finalReport = buildFinalReport(moduleType, baseIssues, llmReport, caseItem);
        caseItem.report = finalReport;
        caseItem.status = 'done';
        addAudit(caseItem, 'cases.analyze.success', {
          issueCount: finalReport.summary.issueCount,
          riskScore: finalReport.summary.riskScore
        });

        updateCurrentCase(caseId);
        saveCases(getCases().map((item) => (item.id === caseId ? caseItem : item)));

        renderReportByModule(caseItem);
        setStatus(prefix, '완료되었습니다.', false);
      } catch (err) {
        console.error(err);
        caseItem.status = 'failed';
        addAudit(caseItem, 'cases.analyze.failed', { message: String(err) });
        caseItem.report = buildMinimalFailureReport(moduleType, caseItem);
        updateCurrentCase(caseId);
        saveCases(getCases().map((item) => (item.id === caseId ? caseItem : item)));
        renderReportByModule(caseItem);
        setStatus(prefix, '분석 실패: 결과 스키마 처리 중 오류가 발생했습니다. 모의 결과로 표시합니다.', true);
      } finally {
        state.running = false;
      }
    }, 300);
  }

  async function analyzeWithEngine(moduleType, payload, redactedText) {
    const request = {
      moduleType,
      payload,
      redactedText
    };

    if (typeof window.callOpenAI === 'function') {
      const result = await window.callOpenAI(request);
      return normalizeLLMReport(result);
    }

    if (typeof window.fetchOpenAI === 'function') {
      const result = await window.fetchOpenAI(request);
      return normalizeLLMReport(result);
    }

    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request)
    });

    if (!response.ok) {
      throw new Error(`HTTP_${response.status}`);
    }

    const text = await response.text();
    return normalizeLLMReport(text);
  }

  function normalizeLLMReport(result) {
    if (!result) return null;

    let parsed = result;
    if (typeof result === 'string') {
      try {
        parsed = JSON.parse(result);
      } catch {
        throw new Error('LLM_JSON_PARSE_FAILED');
      }
    }

    const reportCandidate = parsed.report || parsed;
    if (!isReportSchema(reportCandidate)) {
      throw new Error('LLM_SCHEMA_INVALID');
    }
    return reportCandidate;
  }

  function isReportSchema(report) {
    if (!report || typeof report !== 'object') return false;
    if (!report.summary || typeof report.summary.riskScore !== 'number' || typeof report.summary.issueCount !== 'number') return false;
    if (!Array.isArray(report.issues)) return false;
    if (!Array.isArray(report.checklist)) return false;
    if (!report.outputs || typeof report.outputs !== 'object') return false;

    return report.issues.every((issue) =>
      issue &&
      ['high', 'med', 'low'].includes(issue.severity) &&
      typeof issue.title === 'string' &&
      typeof issue.rationale === 'string' &&
      Array.isArray(issue.recommendedActions) &&
      issue.recommendedActions.every((action) => typeof action === 'string') &&
      Array.isArray(issue.evidenceSnippets) &&
      issue.evidenceSnippets.every((snippet) => typeof snippet?.snippet === 'string')
    );
  }

  function buildFinalReport(moduleType, baseResult, llmReport, caseItem) {
    const baseIssues = baseResult.issues || [];
    const baseMeta = baseResult.meta || {};
    const fallback = buildFallbackModuleData(moduleType, caseItem.input.payload);

    const mergedIssues = [...baseIssues];
    if (llmReport?.issues?.length) {
      llmReport.issues.forEach((issue) => {
        if (isIssueValid(issue)) {
          mergedIssues.push(issue);
        }
      });
    }

    const mergedChecklist = dedupeList([...fallback.checklist, ...(llmReport?.checklist || [])], 'title');

    let outputs = fallback.outputs;
    if (baseMeta.redFlags?.length) {
      outputs = {
        ...outputs,
        redFlags: [...new Set([...(outputs.redFlags || []), ...baseMeta.redFlags])]
      };
    }

    if (llmReport?.outputs && typeof llmReport.outputs === 'object') {
      outputs = {
        ...outputs,
        ...llmReport.outputs
      };
    }

    const llmSummary = llmReport?.summary || {};
    const summaryRisk = Number.isFinite(llmSummary.riskScore)
      ? clampScore(llmSummary.riskScore)
      : clampScore(mergedIssues.reduce((acc, issue) => acc + severityWeight(issue.severity), 0));

    const report = {
      summary: {
        riskScore: summaryRisk,
        issueCount: mergedIssues.length
      },
      issues: dedupeByTitle(mergedIssues),
      checklist: mergedChecklist,
      outputs
    };

    if (!isReportSchema(report)) {
      throw new Error('FINAL_REPORT_INVALID');
    }

    return report;
  }

  function isIssueValid(issue) {
    return (
      issue &&
      ['high', 'med', 'low'].includes(issue.severity) &&
      typeof issue.title === 'string' &&
      typeof issue.rationale === 'string' &&
      Array.isArray(issue.recommendedActions) &&
      issue.recommendedActions.every((action) => typeof action === 'string') &&
      Array.isArray(issue.evidenceSnippets) &&
      issue.evidenceSnippets.every((snippet) => typeof snippet?.snippet === 'string')
    );
  }

  function dedupeByTitle(list) {
    const seen = new Set();
    const next = [];
    list.forEach((item) => {
      const key = `${item.severity || 'low'}::${String(item.title || '').trim()}`;
      if (!item.title || seen.has(key)) return;
      seen.add(key);
      next.push(item);
    });
    return next;
  }

  function dedupeList(list, keyName) {
    const seen = new Set();
    return list.filter((item) => {
      if (!item?.[keyName]) return false;
      const key = String(item[keyName]).trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function buildFallbackModuleData(moduleType, payload) {
    const checks = {
      noncovered: [
        { title: '항목 코드/명칭 누락 여부를 최종 검토', done: false },
        { title: '가격 단위와 소수점/수량 정합성 확인', done: false },
        { title: '기관별 제출 규칙 적용 후 재검토', done: false }
      ],
      consent: [
        { title: '위험/대안/사후관리 항목 입력 완료 확인', done: false },
        { title: '환자 설명 문장 난이도 적정성 확인', done: false },
        { title: '동의 과정 차트기록 입력 확인', done: false }
      ],
      contract: [
        { title: '자동갱신/해지/관할 조항 재검토', done: false },
        { title: '위약금/손해배상 한도 조항 점검', done: false },
        { title: '데이터/재위탁/사고 통지 범위 정합성 점검', done: false }
      ]
    };

    if (moduleType === 'noncovered') {
      const filenameConvention = `${payload.facilityType || 'facility'}_${payload.year || ''}${String(payload.month || '').padStart(2, '0')}_noncovered_v1.csv`;
      return {
        checklist: checks.noncovered,
        outputs: {
          submissionNotes: `제출 전 점검 요약: 기간 ${payload.year}-${String(payload.month).padStart(2, '0')}, 항목 수 ${payload.items.length}`,
          filenameConvention,
          normalizedItemsPreview: payload.items.map((item) => ({
            code: item.code,
            name: item.name,
            price: item.price,
            unit: item.unit,
            count: item.count
          }))
        }
      };
    }

    if (moduleType === 'consent') {
      const rangeText = payload.costRange.min !== null || payload.costRange.max !== null
        ? `비용 범위 ${payload.costRange.min ?? '-'} ~ ${payload.costRange.max ?? '-'}원`
        : '비용 범위 미입력';
      return {
        checklist: checks.consent,
        outputs: {
          patientExplanation: `${payload.procedureName}의 주요 위험과 대안, 사후 관리 항목을 쉽게 설명하는 내용이 필요합니다. ${rangeText}`,
          chartNarrative: `${payload.procedureName}에 대한 설명을 완료하였고, 환자에게 위험·대안·사후관리 안내를 제공했음을 기록함.`,
          keyRisksBullets: ['전신질환·약물복용 내역 재확인 필요', '출혈/통증 등 치료 후 이상징후 안내 필요', '사후관리 체계 미흡 시 추후 분쟁 가능성']
        }
      };
    }

    return {
      checklist: checks.contract,
      outputs: {
        redFlags: [],
        negotiationQuestions: [
          '자동갱신 거절 통지 기한을 구체화할 수 있습니까?',
          '위약금 및 손해배상 상한 조건을 계약 전 계약금액 기준으로 제한할 수 있습니까?',
          '사고 통지 기한을 영업일 기준으로 명시할 수 있습니까?'
        ],
        alternativeClauses: [
          '자동갱신은 서면 합의 없는 경우 자동 연장되지 않습니다.',
          '손해배상은 과실 유무 및 실제 손해액에 한해 제한됩니다.'
        ]
      }
    };
  }

  function buildMinimalFailureReport(moduleType, caseItem) {
    const fallback = buildFallbackModuleData(moduleType, caseItem.input.payload);
    return {
      summary: {
        riskScore: 0,
        issueCount: 0
      },
      issues: [
        {
          severity: 'med',
          title: 'LLM 분석 실패로 규칙 기반 요약만 사용',
          rationale: '자동분석 연동 실패로 룰 기반 결과 기반으로만 리포트를 생성했습니다.',
          recommendedActions: ['입력값/네트워크를 다시 확인해 재실행하세요'],
          evidenceSnippets: [{ source: 'playbook', snippet: '분석 폴백 처리' }]
        }
      ],
      checklist: fallback.checklist,
      outputs: fallback.outputs
    };
  }

  function generateRuleIssues(moduleType, payload) {
    if (moduleType === 'noncovered') return { issues: generateNoncoveredRuleIssues(payload) };
    if (moduleType === 'consent') return { issues: generateConsentRuleIssues(payload) };
    return generateContractRuleIssues(payload);
  }

  function generateNoncoveredRuleIssues(payload) {
    const issues = [];

    const unitSet = new Set(payload.items.map((item) => item.unit).filter(Boolean));
    if (unitSet.size > 1) {
      issues.push(createIssue(
        'med',
        '단위 혼재',
        'won와 thousand_won가 혼재되어 있어 제출 규격 불일치 위험이 있습니다.',
        ['단위 체계를 won 또는 thousand_won 중 하나로 통일하세요.'],
        ['단위 목록: ' + [...unitSet].join(', ')],
        'playbook'
      ));
    }

    payload.items.forEach((item) => {
      if (item.price <= 0) {
        issues.push(createIssue(
          'high',
          `항목 가격 이상치 (${item.code || `row${payload.items.indexOf(item) + 1}`})`,
          '가격이 0 이하이거나 음수면 청구 처리 실패 가능성이 큽니다.',
          ['가격을 1 이상으로 수정하세요.'],
          [`항목가격=${item.price}`],
          'input'
        ));
      }
    });

    const missing = payload.items.filter((item) => !item.code || !item.name);
    if (missing.length) {
      issues.push(createIssue(
        'med',
        'code/name 누락',
        '코드 또는 항목명이 누락된 행이 있어 제출 후 정산 반려 가능성이 있습니다.',
        ['누락된 필드를 모두 보완하세요.'],
        [`누락 항목 수=${missing.length}`],
        'playbook'
      ));
    }

    const duplicateMap = new Set();
    payload.items.forEach((item) => {
      const key = `${item.code}::${item.name}`;
      if (duplicateMap.has(key)) {
        issues.push(createIssue(
          'low',
          `중복 항목 탐지 (${key})`,
          '동일한 code+name이 반복 등록되면 집계 중복 가능성이 큽니다.',
          ['중복 항목을 병합하거나 수량/단가 분기 사유를 남기세요.'],
          [`중복 키=${key}`],
          'playbook'
        ));
      }
      duplicateMap.add(key);
    });

    return issues;
  }

  function generateConsentRuleIssues(payload) {
    const issues = [];
    if (!payload.alternatives) {
      issues.push(createIssue(
        'med',
        '대안 누락 가능성',
        '대안 항목이 비어 있어 설명이 완결되지 않을 수 있습니다.',
        ['대체 치료/선택지 안내 문구를 추가하세요.'],
        ['alternatives: empty'],
        'playbook'
      ));
    }

    if (!payload.risksConcerns) {
      issues.push(createIssue(
        'high',
        '위험 안내 누락 가능성',
        '위험 안내 항목이 누락되어 환자 동의 증빙이 약해질 수 있습니다.',
        ['위험성/부작용 안내 항목을 항목별로 추가하세요.'],
        ['risksConcerns: empty'],
        'playbook'
      ));
    }

    if (!payload.aftercare) {
      issues.push(createIssue(
        'med',
        '사후관리 누락 가능성',
        '사후관리 항목이 없으면 추적 관리가 어려워집니다.',
        ['사후관리 체크리스트를 추가하세요.'],
        ['aftercare: empty'],
        'playbook'
      ));
    }

    if (payload.audienceLevel === 'easy') {
      issues.push(createIssue(
        'low',
        '쉬운 설명 요청',
        '환자 안내문을 쉽게 쓰는 방향으로 출력해야 합니다.',
        ['전문 용어를 줄이고 쉬운 표현으로 재작성하세요.'],
        ['audienceLevel=easy'],
        'playbook'
      ));
    }

    return issues;
  }

  function generateContractRuleIssues(payload) {
    const issues = [];
    const text = payload.contractText || '';
    const keywordSignals = [
      { pattern: /자동\s*갱신|자동연장/, title: '자동갱신 조항', severity: 'med', advice: '통지 기간 및 거절 절차를 명시적으로 재작성하세요.' },
      { pattern: /위약금|손해배상|배상한|무제한/, title: '손해배상/위약금 조항', severity: 'high', advice: '배상 범위, 한도, 면책 조건을 명확히 하세요.' },
      { pattern: /관할|전속\s*관할|관할\s*법원/, title: '관할 조항', severity: 'med', advice: '분쟁 관할은 중립적인 기준으로 조정 여부를 검토하세요.' },
      { pattern: /해지|계약\s*해지/, title: '해지 조항', severity: 'low', advice: '해지 사유·사전 통보 기한을 명확히 하세요.' },
      { pattern: /책임\s*제한|면책/, title: '책임제한', severity: 'med', advice: '면책 범위를 과도하게 확대하지 않도록 수정하세요.' },
      { pattern: /비밀\s*유지|비밀유지/, title: '비밀유지', severity: 'med', advice: '비밀 유지 책임 기간과 범위를 보강하세요.' },
      { pattern: /재\s*위탁/, title: '재위탁 조항', severity: 'med', advice: '재위탁 조건, 승인 의무, 재위탁 제한을 명확히 설정하세요.' },
      { pattern: /데이터\s*소유|반환/, title: '데이터 소유/반환', severity: 'high', advice: '데이터 소유권과 계약 종료 시 반환 조건을 분리하세요.' },
      { pattern: /사고\s*통지|사고\s*통보|통지\s*기한/, title: '사고 통지 기한', severity: 'high', advice: '사고 통지 기한과 대상 채널을 구체화하세요.' }
    ];

    const detected = [];
    keywordSignals.forEach((rule) => {
      if (rule.pattern.test(text)) {
        const m = text.match(rule.pattern);
        issues.push(createIssue(
          rule.severity,
          rule.title,
          `${rule.title} 키워드가 감지되어 위험 신호가 있습니다.`,
          [rule.advice],
          [`발견 구문: ${m ? m[0] : rule.title}`],
          'playbook'
        ));
        detected.push(rule.title);
      }
    });

    return {
      issues,
      meta: {
        redFlags: detected
      }
    };
  }

  function updateCurrentCase(caseId) {
    const all = getCases();
    const found = all.find((item) => item.id === caseId);
    if (!found) return;

    const idx = all.findIndex((item) => item.id === caseId);
    if (idx > -1) {
      all.splice(idx, 1);
      all.unshift(found);
    }

    setCurrentCaseId(caseId);
    saveCases(all);
    return found;
  }

  function renderReportByModule(caseItem) {
    if (!caseItem || !caseItem.report) return;

    const map = {
      noncovered: renderNoncoveredReport,
      consent: renderConsentReport,
      contract: renderContractReport
    };

    const renderer = map[caseItem.moduleType];
    if (!renderer) return;
    renderer(caseItem);

    const reportNode = qs(`#${casePrefix(caseItem.moduleType)}-report`);
    if (!reportNode) return;
    reportNode.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function casePrefix(moduleType) {
    if (moduleType === 'noncovered') return 'nc';
    if (moduleType === 'consent') return 'cs';
    return 'ct';
  }

  function renderAudit(logs = []) {
    if (!logs.length) return '<p>감사로그 없음</p>';
    return logs
      .map((log) => `
        <article class="audit-row">
          <strong>${escapeHtml(log.action)}</strong>
          <p>${formatTime(log.createdAt)} | ${escapeHtml(log.metaJson ? JSON.stringify(log.metaJson) : log.meta ? JSON.stringify(log.meta) : '')}</p>
        </article>
      `)
      .join('');
  }

  function renderEvidenceList(prefix, issues, caseItem) {
    const container = qs(`#${prefix}-evidence-list`);
    const target = qs(`#${prefix}-evidence-preview`);
    if (!container || !target) return;

    const snippets = (issues || [])
      .flatMap((issue) => issue.evidenceSnippets || [])
      .filter((snippet) => snippet && snippet.snippet)
      .map((snippet) => snippet.snippet)
      .slice(0, 12);

    if (!snippets.length) {
      target.textContent = caseItem.input.sanitizedText;
      return;
    }

    container.innerHTML = snippets
      .map(
        (snippet, index) => `<button type="button" data-snippet="${escapeHtml(snippet)}">${escapeHtml(snippet.slice(0, 40))} (${index + 1})</button>`
      )
      .join('');

    qsa('button[data-snippet]', container).forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedSnippet = btn.dataset.snippet;
        const value = caseItem.input.sanitizedText;
        if (!state.selectedSnippet) {
          target.textContent = value;
          return;
        }

        const escaped = escapeHtml(value);
        const safePattern = escapeRegex(state.selectedSnippet);
        const highlighted = escaped.replace(
          new RegExp(safePattern, 'g'),
          `<span class="snippet-highlight">${escapeHtml(state.selectedSnippet)}</span>`
        );
        target.innerHTML = highlighted;
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  /**
   * Export (printable HTML)
   */
  function exportReport(caseItem) {
    const report = caseItem.report;
    const html = `
      <html>
        <head>
          <meta charset="UTF-8">
          <title>${escapeHtml(caseItem.title)} - MedDoc QA Report</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; line-height: 1.45; }
            h1,h2,h3,h4 { margin-bottom: 8px; }
            .score { font-size: 18px; font-weight: 700; margin: 4px 0; }
            section { margin-bottom: 12px; }
          </style>
        </head>
        <body>
          <h1>MedDoc QA Report</h1>
          <p>${escapeHtml(caseItem.title)} | ${escapeHtml(caseItem.moduleType)} | ${formatTime(caseItem.createdAt)}</p>
          <p class="score">riskScore: ${report.summary.riskScore} / issueCount: ${report.summary.issueCount}</p>
          <section>
            <h2>Issues</h2>
            <ul>
              ${report.issues
                .map((issue) => `<li><strong>[${issue.severity}] ${escapeHtml(issue.title)}</strong><br>${escapeHtml(issue.rationale)}</li>`) 
                .join('')}
            </ul>
          </section>
          <section>
            <h2>Checklist</h2>
            <ul>${report.checklist.map((item) => `<li>${item.done ? '[x]' : '[ ]'} ${escapeHtml(item.title)}</li>`).join('')}</ul>
          </section>
          <section>
            <h2>Outputs</h2>
            <pre>${escapeHtml(JSON.stringify(report.outputs, null, 2))}</pre>
          </section>
          <p>브라우저 인쇄(PDF 저장)로 저장하세요.</p>
        </body>
      </html>
    `;

    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  }

  /**
   * Utilities and entry
   */
  function renderHistory() {
    // Home history uses current storage list. No-op placeholder kept for compatibility.
  }

  function isValidMetaJson(value) {
    return value && typeof value === 'object';
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      const currentCase = getCaseById(getCurrentCaseId());
      if (currentCase?.report) {
        renderReportByModule(currentCase);
      }
    }
  });

  // bootstrap
  router();
})();
