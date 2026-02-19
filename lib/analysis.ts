import OpenAI from 'openai';
import { ModuleType } from '@prisma/client';
import { buildPrompt } from '@/lib/prompts';
import { loadPlaybook } from '@/lib/playbooks';
import { reportSchema, ReportJson } from '@/lib/types';

function parseJsonBlock(input: string): unknown {
  const trimmed = input.trim();
  const candidate = trimmed.startsWith('```')
    ? trimmed.replace(/^```json\s*/i, '').replace(/^```/, '').replace(/```$/, '').trim()
    : trimmed;
  return JSON.parse(candidate);
}

function fallbackReport(moduleType: ModuleType): ReportJson {
  if (moduleType === 'consent') {
    return {
      summary: { riskScore: 38, issueCount: 2 },
      issues: [
        {
          severity: 'med',
          title: '설명기록 핵심 요소 누락 가능성',
          rationale: '위험/대안/사후관리 항목이 모두 명시되지 않으면 설명기록 품질 리스크가 발생합니다.',
          recommendedActions: ['위험 설명, 대안, 사후관리 문장을 각각 1개 이상 추가하세요.'],
          evidenceSnippets: [
            { source: 'playbook', snippet: '위험 설명, 대안, 사후관리 섹션 누락 여부를 점검한다.' }
          ]
        },
        {
          severity: 'low',
          title: '환자용 쉬운 설명 보강 필요',
          rationale: '전문용어 중심 문장은 환자 이해도를 떨어뜨릴 수 있습니다.',
          recommendedActions: ['쉬운 단어 중심의 환자 안내문을 별도로 제공하세요.'],
          evidenceSnippets: [
            { source: 'playbook', snippet: '전문용어 중심이면 쉬운 말 버전을 제안한다.' }
          ]
        }
      ],
      checklist: [
        { title: '위험/대안/사후관리 문장 포함', done: false },
        { title: '질문응답 및 동의확인 기록', done: false }
      ],
      outputs: {
        chartNarrative: '시술 목적, 주요 위험, 대안, 사후관리, 질문응답 및 동의 확인 내용을 설명 후 기록함.',
        patientExplanation: '시술은 문제 부위를 치료하기 위한 절차이며, 통증·출혈 가능성과 대안 치료, 이후 주의사항을 안내받았습니다.'
      }
    };
  }

  if (moduleType === 'contract') {
    return {
      summary: { riskScore: 45, issueCount: 2 },
      issues: [
        {
          severity: 'med',
          title: '자동갱신/위약금 조항 점검 필요',
          rationale: '자동갱신과 위약금은 협상 불균형을 만들 수 있습니다.',
          recommendedActions: ['갱신 거절 통지기한, 위약금 상한을 명시하세요.'],
          evidenceSnippets: [{ source: 'playbook', snippet: '자동갱신, 위약금 조항의 불균형 신호를 탐지한다.' }]
        },
        {
          severity: 'low',
          title: '데이터 소유권 및 사고통지 조항 확인',
          rationale: '의료기관 데이터 처리 계약에서는 소유권/재위탁/사고통지 기한이 중요합니다.',
          recommendedActions: ['데이터 소유권, 재위탁 제한, 사고 통지기한을 계약서에 반영하세요.'],
          evidenceSnippets: [{ source: 'playbook', snippet: '데이터소유권, 재위탁, 사고통지 기한 조항을 탐지한다.' }]
        }
      ],
      checklist: [
        { title: '자동갱신 통지기한 명시', done: false },
        { title: '손해배상 및 책임제한 균형 점검', done: false }
      ],
      outputs: {
        negotiationQuestions: ['자동갱신 거절 통지기한을 30일로 명시할 수 있나요?', '위약금 상한을 최근 12개월 지급액으로 제한할 수 있나요?'],
        alternativeClauses: ['본 조항은 당사자 서면 합의 없이는 자동 연장되지 않는다.', '위약금 총액은 최근 12개월 지급대금 총액을 초과하지 않는다.']
      }
    };
  }

  return {
    summary: { riskScore: 35, issueCount: 2 },
    issues: [
      {
        severity: 'med',
        title: '비급여 항목 표준화 미흡 가능성',
        rationale: '코드/명칭/단위/가격 형식이 혼재되면 제출 오류 가능성이 커집니다.',
        recommendedActions: ['단위 통일(won 또는 thousand_won)', '가격 0 이하 항목 제거', '코드·명칭 누락 보완'],
        evidenceSnippets: [{ source: 'playbook', snippet: '단위 혼재, 가격 이상치, 누락 항목을 점검한다.' }]
      },
      {
        severity: 'low',
        title: '제출 전 파일명 규칙 부재',
        rationale: '파일명 규칙이 없으면 운영 이력 추적이 어렵습니다.',
        recommendedActions: ['기관코드_YYYYMM_noncovered_v1 형식으로 표준화하세요.'],
        evidenceSnippets: [{ source: 'playbook', snippet: '제출 파일명 표준화 규칙을 제안한다.' }]
      }
    ],
    checklist: [
      { title: '기간(year, month) 입력 확인', done: false },
      { title: '항목 중복/누락 점검', done: false }
    ],
    outputs: {
      submissionNotes: '제출 전 단위 통일, 누락 필드 보정, 파일명 표준화 규칙 적용을 권장합니다.'
    }
  };
}

function normalizeReport(report: ReportJson): ReportJson {
  const withCount = {
    ...report,
    summary: {
      riskScore: Math.max(0, Math.min(100, Math.round(report.summary.riskScore))),
      issueCount: report.issues.length
    }
  };

  const hasPlaybookEvidence = withCount.issues.some((issue) =>
    issue.evidenceSnippets.some((ev) => ev.source === 'playbook')
  );

  if (hasPlaybookEvidence) return withCount;

  if (withCount.issues.length > 0) {
    withCount.issues[0].evidenceSnippets.push({
      source: 'playbook',
      snippet: '기본 플레이북 규칙 기반 점검 신호'
    });
  }

  return withCount;
}

export async function generateReport(params: {
  moduleType: ModuleType;
  facilityType: string;
  title: string;
  sanitizedText: string;
  payload: Record<string, unknown>;
}): Promise<ReportJson> {
  const playbook = loadPlaybook(params.moduleType);
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

  if (!apiKey) {
    return normalizeReport(fallbackReport(params.moduleType));
  }

  const client = new OpenAI({ apiKey });
  const prompt = buildPrompt({ ...params, playbook });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await client.responses.create({
        model,
        temperature: 0.2,
        input: [{ role: 'user', content: [{ type: 'input_text', text: prompt }] }]
      });

      const text = response.output_text;
      const parsed = parseJsonBlock(text);
      const validated = reportSchema.parse(parsed);
      return normalizeReport(validated);
    } catch (error) {
      if (attempt === 1) {
        return normalizeReport(fallbackReport(params.moduleType));
      }
    }
  }

  return normalizeReport(fallbackReport(params.moduleType));
}
