const pdfjsLib = globalThis.pdfjsLib;
if (pdfjsLib && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.8.69/pdf.worker.min.mjs';
}

document.addEventListener('DOMContentLoaded', () => {
  const input = document.getElementById('contract-input');
  const fileInput = document.getElementById('file-input');
  const fileStatus = document.getElementById('file-status');

  const analyzeBtn = document.getElementById('analyze-btn');
  const aiAnalyzeBtn = document.getElementById('ai-analyze-btn');
  const downloadReportBtn = document.getElementById('download-report-btn');
  const sampleBtn = document.getElementById('sample-btn');
  const clearBtn = document.getElementById('clear-btn');

  const riskList = document.getElementById('risk-list');
  const checklist = document.getElementById('checklist');

  const scoreValue = document.getElementById('score-value');
  const scoreLabel = document.getElementById('score-label');
  const scoreMeter = document.getElementById('score-meter');
  const scoreSummary = document.getElementById('score-summary');

  const openaiKey = document.getElementById('openai-key');
  const openaiModel = document.getElementById('openai-model');
  const aiResult = document.getElementById('ai-result');
  const reportPrint = document.getElementById('report-print');

  let latestAnalysis = null;
  let uploadedImage = null;

  const riskRules = [
    {
      id: 'unilateral_termination',
      title: '일방 해지권',
      severity: 'high',
      points: 26,
      patterns: [/갑\s*은\s*언제든지\s*해지/gi, /일방적으로\s*해지/gi, /상대방\s*동의\s*없이\s*해지/gi],
      description: '한쪽만 해지 권한을 갖는 구조는 계약 안정성을 크게 낮출 수 있습니다.',
      suggestion: '해지 사유를 상호 대칭적으로 정의하고 사전 통지 기간을 명시하세요.'
    },
    {
      id: 'broad_indemnity',
      title: '광범위한 손해배상 책임',
      severity: 'high',
      points: 24,
      patterns: [/모든\s*손해를\s*배상/gi, /간접손해\s*포함\s*배상/gi, /무제한\s*손해배상/gi],
      description: '손해배상 범위가 무제한이면 예측하기 어려운 재무 리스크가 발생합니다.',
      suggestion: '배상 범위와 상한(예: 최근 12개월 지급액)을 설정하세요.'
    },
    {
      id: 'liability_exclusion',
      title: '상대방 면책 조항',
      severity: 'high',
      points: 22,
      patterns: [/어떠한\s*책임도\s*지지\s*않/gi, /면책/gi, /일체\s*책임을\s*면함/gi],
      description: '상대방 책임의 과도한 배제는 분쟁 시 실질적 구제를 어렵게 만듭니다.',
      suggestion: '고의·중과실, 비밀유출, IP 침해 등은 면책 예외로 두세요.'
    },
    {
      id: 'auto_renewal',
      title: '자동 갱신',
      severity: 'medium',
      points: 14,
      patterns: [/자동\s*갱신/gi, /별도\s*통지\s*없으면\s*연장/gi, /해지\s*통보\s*없을\s*경우\s*연장/gi],
      description: '자동 갱신은 종료 타이밍을 놓치면 원치 않는 연장이 발생할 수 있습니다.',
      suggestion: '갱신 거절 통지 기한(예: 만료 30일 전)을 명시하세요.'
    },
    {
      id: 'ip_transfer',
      title: '포괄적 지식재산권 이전',
      severity: 'high',
      points: 20,
      patterns: [/지식재산권\s*일체를\s*이전/gi, /저작권\s*양도/gi, /영구적\s*사용권/gi],
      description: '기존 자산까지 포함해 권리를 넘기는 문구일 수 있어 주의가 필요합니다.',
      suggestion: '기존 IP와 산출물 IP를 분리하고 사용범위를 제한하세요.'
    },
    {
      id: 'unfair_jurisdiction',
      title: '불리한 관할 법원',
      severity: 'medium',
      points: 10,
      patterns: [/전속\s*관할/gi, /관할\s*법원\s*은\s*.+지방법원/gi],
      description: '원거리 전속 관할은 소송 비용과 시간 부담을 키울 수 있습니다.',
      suggestion: '중립 관할 또는 상대적으로 접근 가능한 법원을 제안하세요.'
    },
    {
      id: 'penalty',
      title: '과도한 위약벌/지연배상',
      severity: 'medium',
      points: 13,
      patterns: [/위약벌/gi, /지연손해금/gi, /계약금의\s*\d+%/gi],
      description: '위약금 산정 기준이 높거나 불명확하면 부담이 커질 수 있습니다.',
      suggestion: '위약금 상한, 산정 기준, 감액 가능성을 명시하세요.'
    },
    {
      id: 'unlimited_confidentiality',
      title: '과도한 비밀유지 의무',
      severity: 'low',
      points: 8,
      patterns: [/영구적으로\s*비밀유지/gi, /모든\s*정보를\s*비밀/gi, /예외\s*없이\s*비밀유지/gi],
      description: '예외 없는 비밀유지는 실무 이행이 어렵고 분쟁 포인트가 될 수 있습니다.',
      suggestion: '공개정보/독자개발/법원 명령 등 예외 사유를 기재하세요.'
    }
  ];

  const requiredClauses = [
    { key: 'party', label: '당사자 특정', patterns: [/갑\s*[,은는]/i, /을\s*[,은는]/i, /당사자/i] },
    { key: 'scope', label: '업무/서비스 범위', patterns: [/업무\s*범위/i, /서비스\s*내용/i, /납품\s*항목/i] },
    { key: 'payment', label: '대금 및 지급조건', patterns: [/대금/i, /지급\s*조건/i, /지급\s*기한/i] },
    { key: 'term', label: '계약기간', patterns: [/계약\s*기간/i, /유효기간/i, /시작일/i] },
    { key: 'termination', label: '해지 조항', patterns: [/해지/i, /해제/i, /종료/i] },
    { key: 'liability', label: '책임 및 손해배상', patterns: [/손해배상/i, /책임/i] },
    { key: 'confidentiality', label: '비밀유지', patterns: [/비밀유지/i, /기밀/i] },
    { key: 'force_majeure', label: '불가항력', patterns: [/불가항력/i, /천재지변/i] },
    { key: 'dispute', label: '준거법/분쟁해결', patterns: [/준거법/i, /분쟁/i, /관할\s*법원/i] }
  ];

  function escapeHtml(text) {
    return text
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function normalizeText(text) {
    return text.replace(/\r\n/g, '\n').trim();
  }

  function isImageFile(file) {
    const name = file.name.toLowerCase();
    return file.type.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp'].some((ext) => name.endsWith(ext));
  }

  async function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했습니다.'));
      reader.readAsDataURL(file);
    });
  }

  function findEvidence(text, patterns) {
    const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
    for (const line of lines) {
      for (const pattern of patterns) {
        const reset = new RegExp(pattern.source, pattern.flags);
        if (reset.test(line)) {
          return line.length > 180 ? `${line.slice(0, 180)}...` : line;
        }
      }
    }
    return '본문 내 키워드 패턴 탐지';
  }

  function countMatches(text, patterns) {
    let total = 0;
    for (const pattern of patterns) {
      const copy = new RegExp(pattern.source, pattern.flags);
      const matched = text.match(copy);
      total += matched ? matched.length : 0;
    }
    return total;
  }

  function detectRisks(text) {
    const found = [];
    for (const rule of riskRules) {
      const hits = countMatches(text, rule.patterns);
      if (hits > 0) {
        found.push({
          title: rule.title,
          severity: rule.severity,
          description: rule.description,
          suggestion: rule.suggestion,
          evidence: findEvidence(text, rule.patterns),
          hits,
          points: Math.min(30, rule.points + (hits - 1) * 3)
        });
      }
    }
    return found.sort((a, b) => b.points - a.points);
  }

  function runChecklist(text) {
    return requiredClauses.map((item) => ({
      label: item.label,
      present: item.patterns.some((pattern) => pattern.test(text))
    }));
  }

  function calculateScore(risks, checks) {
    const riskScore = risks.reduce((sum, item) => sum + item.points, 0);
    const missingCount = checks.filter((item) => !item.present).length;
    const missingPenalty = missingCount * 7;

    const total = Math.min(100, Math.max(0, riskScore + missingPenalty));

    let level = '낮음';
    if (total >= 70) level = '높음';
    else if (total >= 40) level = '중간';

    return {
      total,
      level,
      riskScore,
      missingCount
    };
  }

  function renderRiskItems(items) {
    riskList.innerHTML = '';
    if (items.length === 0) {
      riskList.innerHTML = '<li class="result-item">탐지된 독소조항 후보가 없습니다. 다만 수동 검토는 반드시 진행하세요.</li>';
      return;
    }

    items.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'result-item';
      li.innerHTML = `
        <div class="result-head">
          <span class="badge ${item.severity}">${item.severity === 'high' ? '높음' : item.severity === 'medium' ? '중간' : '낮음'}</span>
          <span class="item-title">${escapeHtml(item.title)}</span>
          <span class="item-desc">(+${item.points}점)</span>
        </div>
        <div class="item-desc">${escapeHtml(item.description)}</div>
        <div class="item-desc"><strong>근거:</strong> ${escapeHtml(item.evidence)}</div>
        <div class="item-desc"><strong>권장 수정:</strong> ${escapeHtml(item.suggestion)}</div>
      `;
      riskList.appendChild(li);
    });
  }

  function renderChecklist(items) {
    checklist.innerHTML = '';
    items.forEach((item) => {
      const li = document.createElement('li');
      li.className = `result-item ${item.present ? 'present' : 'missing'}`;
      li.innerHTML = `
        <div class="item-title">${escapeHtml(item.label)}</div>
        <div class="item-desc">${item.present ? '확인됨' : '누락 가능성 있음. 조항 추가/명확화를 권장합니다.'}</div>
      `;
      checklist.appendChild(li);
    });
  }

  function renderScore(score) {
    scoreValue.textContent = String(score.total);
    scoreLabel.textContent = `${score.level} 리스크`;
    scoreMeter.style.width = `${score.total}%`;
    scoreSummary.textContent = `독소조항 점수 ${score.riskScore}점 + 필수조항 누락 ${score.missingCount}개`;
  }

  function runAnalysis(text) {
    const risks = detectRisks(text);
    const checks = runChecklist(text);
    const score = calculateScore(risks, checks);

    renderRiskItems(risks);
    renderChecklist(checks);
    renderScore(score);

    latestAnalysis = {
      analyzedAt: new Date().toLocaleString('ko-KR'),
      score,
      risks,
      checks,
      contractText: text,
      aiText: aiResult.textContent
    };

    return latestAnalysis;
  }

  async function extractTextFromPdf(arrayBuffer) {
    if (!pdfjsLib) {
      throw new Error('PDF 파서를 불러오지 못했습니다.');
    }

    const doc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pages = [];

    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const lines = content.items.map((item) => item.str).join(' ');
      pages.push(lines);
    }

    return pages.join('\n');
  }

  async function extractTextFromDocx(arrayBuffer) {
    if (!window.mammoth) {
      throw new Error('DOCX 파서를 불러오지 못했습니다.');
    }
    const result = await window.mammoth.extractRawText({ arrayBuffer });
    return result.value;
  }

  async function extractTextFromFile(file) {
    const name = file.name.toLowerCase();

    if (name.endsWith('.txt')) {
      return file.text();
    }

    if (name.endsWith('.pdf')) {
      const buf = await file.arrayBuffer();
      return extractTextFromPdf(buf);
    }

    if (name.endsWith('.docx')) {
      const buf = await file.arrayBuffer();
      return extractTextFromDocx(buf);
    }

    throw new Error('지원하지 않는 파일 형식입니다. PDF, DOCX, TXT만 가능합니다.');
  }

  function buildReportHtml(data) {
    const riskRows = data.risks.length
      ? data.risks.map((risk, idx) => `<li><strong>${idx + 1}. ${escapeHtml(risk.title)}</strong> (${risk.severity}, +${risk.points})<br>${escapeHtml(risk.description)}<br>근거: ${escapeHtml(risk.evidence)}<br>권장 수정: ${escapeHtml(risk.suggestion)}</li>`).join('')
      : '<li>탐지된 독소조항 후보 없음</li>';

    const checklistRows = data.checks
      .map((item, idx) => `<li>${idx + 1}. ${escapeHtml(item.label)}: ${item.present ? '확인됨' : '누락 가능성 있음'}</li>`)
      .join('');

    return `
      <h1 style="margin:0 0 8px">Contract Sentinel 리포트</h1>
      <p style="margin:0 0 14px">생성시각: ${escapeHtml(data.analyzedAt)}</p>
      <h2 style="margin:12px 0 6px">1) 종합 점수</h2>
      <p>총점: <strong>${data.score.total}</strong> / 100 (${escapeHtml(data.score.level)} 리스크)</p>
      <p>세부: 독소조항 ${data.score.riskScore}점, 필수조항 누락 ${data.score.missingCount}개</p>
      <h2 style="margin:12px 0 6px">2) 독소조항 후보</h2>
      <ol style="padding-left:18px; line-height:1.5">${riskRows}</ol>
      <h2 style="margin:12px 0 6px">3) 필수 체크 조항</h2>
      <ol style="padding-left:18px; line-height:1.5">${checklistRows}</ol>
      <h2 style="margin:12px 0 6px">4) AI 문맥 분석</h2>
      <div style="white-space:pre-wrap; border:1px solid #ccc; padding:10px; border-radius:8px; line-height:1.5">${escapeHtml(data.aiText || 'AI 분석 미실행')}</div>
      <p style="margin-top:16px; color:#555; font-size:12px">주의: 본 리포트는 자동화 보조 분석이며 법률 자문이 아닙니다.</p>
    `;
  }

  async function callOpenAIContractReview(text) {
    const apiKey = openaiKey.value.trim();
    if (!apiKey) {
      throw new Error('OpenAI API 키를 입력하세요.');
    }

    const model = openaiModel.value;

    const systemPrompt = [
      '너는 기업 계약서 리스크 리뷰어다.',
      '출력 형식:',
      '1) 핵심 리스크 5개 이내',
      '2) 협상 포인트 5개 이내',
      '3) 문구 수정안(원문/수정문) 3개 이상',
      '4) 최종 코멘트',
      '한국어로 간결하고 실무적으로 작성'
    ].join('\n');

    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        input: [
          {
            role: 'system',
            content: [{ type: 'input_text', text: systemPrompt }]
          },
          {
            role: 'user',
            content: [{ type: 'input_text', text: `다음 계약서를 리뷰해줘:\n\n${text}` }]
          }
        ]
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI API 오류: ${response.status} ${errText}`);
    }

    const data = await response.json();
    return parseOpenAIText(data);
  }

  function parseOpenAIText(data) {
    if (typeof data.output_text === 'string' && data.output_text.trim()) {
      return data.output_text;
    }

    const parts = [];
    if (Array.isArray(data.output)) {
      data.output.forEach((item) => {
        if (Array.isArray(item.content)) {
          item.content.forEach((c) => {
            if (c.type === 'output_text' && c.text) parts.push(c.text);
          });
        }
      });
    }

    return parts.join('\n').trim() || 'AI 응답 텍스트를 찾지 못했습니다.';
  }

  async function callOpenAIContractReviewFromImage(imageDataUrl) {
    const apiKey = openaiKey.value.trim();
    if (!apiKey) {
      throw new Error('이미지 분석에는 OpenAI API 키가 필요합니다.');
    }

    const model = openaiModel.value;
    const systemPrompt = [
      '너는 기업 계약서 리스크 리뷰어다.',
      '이미지 내 계약서 텍스트를 읽어 문맥 기준으로 리스크를 분석하라.',
      '출력 형식:',
      '1) 핵심 리스크 5개 이내',
      '2) 협상 포인트 5개 이내',
      '3) 문구 수정안(원문/수정문) 3개 이상',
      '4) 최종 코멘트',
      '한국어로 간결하고 실무적으로 작성'
    ].join('\n');

    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        input: [
          {
            role: 'system',
            content: [{ type: 'input_text', text: systemPrompt }]
          },
          {
            role: 'user',
            content: [
              { type: 'input_text', text: '첨부된 계약서 이미지를 분석해줘.' },
              { type: 'input_image', image_url: imageDataUrl }
            ]
          }
        ]
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI API 오류: ${response.status} ${errText}`);
    }

    const data = await response.json();
    return parseOpenAIText(data);
  }

  analyzeBtn.addEventListener('click', () => {
    const text = normalizeText(input.value);
    if (!text) {
      fileStatus.textContent = uploadedImage
        ? '이미지 파일은 AI 문맥 분석에서만 처리됩니다. AI 문맥 분석 버튼을 사용하세요.'
        : '계약서 본문을 입력한 뒤 분석하세요.';
      return;
    }
    runAnalysis(text);
    fileStatus.textContent = '분석 완료';
  });

  aiAnalyzeBtn.addEventListener('click', async () => {
    const text = normalizeText(input.value);
    if (!text && !uploadedImage) {
      fileStatus.textContent = '계약서 본문 또는 이미지 파일을 준비한 뒤 AI 분석하세요.';
      return;
    }

    aiAnalyzeBtn.disabled = true;
    aiResult.textContent = 'AI가 문맥 리스크를 분석 중입니다...';

    try {
      const result = text
        ? await callOpenAIContractReview(text)
        : await callOpenAIContractReviewFromImage(uploadedImage.dataUrl);
      aiResult.textContent = result;
      fileStatus.textContent = 'AI 분석 완료';

      if (latestAnalysis) {
        latestAnalysis.aiText = result;
      }
    } catch (error) {
      aiResult.textContent = `AI 분석 실패: ${error.message}`;
      fileStatus.textContent = 'AI 분석 실패';
    } finally {
      aiAnalyzeBtn.disabled = false;
    }
  });

  fileInput.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    fileStatus.textContent = `${file.name} 읽는 중...`;

    try {
      if (isImageFile(file)) {
        uploadedImage = {
          name: file.name,
          dataUrl: await fileToDataUrl(file)
        };
        input.value = '';
        fileStatus.textContent = `${file.name} 업로드 완료 (이미지). AI 문맥 분석 버튼을 사용하세요.`;
        return;
      }

      const text = normalizeText(await extractTextFromFile(file));
      uploadedImage = null;
      input.value = text;
      fileStatus.textContent = `${file.name} 업로드 완료 (${text.length.toLocaleString('ko-KR')}자)`;
    } catch (error) {
      fileStatus.textContent = `파일 처리 실패: ${error.message}`;
    }
  });

  downloadReportBtn.addEventListener('click', async () => {
    if (!latestAnalysis) {
      const text = normalizeText(input.value);
      if (!text) {
        fileStatus.textContent = '먼저 계약서를 분석한 뒤 리포트를 내려받으세요.';
        return;
      }
      runAnalysis(text);
    }

    const reportData = {
      ...latestAnalysis,
      aiText: aiResult.textContent
    };

    reportPrint.innerHTML = buildReportHtml(reportData);

    try {
      await window.html2pdf()
        .set({
          margin: [10, 10, 10, 10],
          filename: `contract-report-${Date.now()}.pdf`,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        })
        .from(reportPrint)
        .save();

      fileStatus.textContent = 'PDF 리포트 다운로드 완료';
    } catch (error) {
      fileStatus.textContent = `PDF 생성 실패: ${error.message}`;
    }
  });

  sampleBtn.addEventListener('click', () => {
    input.value = [
      '제1조(계약기간) 본 계약의 기간은 2026년 2월 16일부터 1년으로 한다.',
      '제2조(업무범위) 을은 갑에게 월간 리포트 작성 및 데이터 분석 서비스를 제공한다.',
      '제3조(대금) 을은 갑에게 월 500만원을 지급하며 지급기한은 매월 말일로 한다.',
      '제4조(해지) 갑은 을의 동의 없이 언제든지 본 계약을 일방적으로 해지할 수 있다.',
      '제5조(손해배상) 을은 본 계약과 관련하여 발생하는 모든 손해를 배상한다.',
      '제6조(비밀유지) 을은 모든 정보를 예외 없이 영구적으로 비밀유지한다.',
      '제7조(분쟁해결) 본 계약의 관할 법원은 서울중앙지방법원으로 한다.'
    ].join('\n');
    fileStatus.textContent = '샘플 데이터가 입력되었습니다.';
  });

  clearBtn.addEventListener('click', () => {
    input.value = '';
    fileInput.value = '';
    uploadedImage = null;
    latestAnalysis = null;

    riskList.innerHTML = '';
    checklist.innerHTML = '';
    aiResult.textContent = 'AI 분석을 실행하면 조항 간 충돌, 협상 포인트, 수정 제안이 표시됩니다.';

    scoreValue.textContent = '0';
    scoreLabel.textContent = '대기';
    scoreMeter.style.width = '0%';
    scoreSummary.textContent = '계약서를 분석하면 점수가 표시됩니다.';

    fileStatus.textContent = '초기화 완료';
  });
});
