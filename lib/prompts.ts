import { ModuleType } from '@prisma/client';
import { Playbook } from '@/lib/playbooks';

export function buildPrompt(params: {
  moduleType: ModuleType;
  facilityType: string;
  title: string;
  sanitizedText: string;
  payload: Record<string, unknown>;
  playbook: Playbook;
}) {
  return [
    '당신은 한국 의료기관용 문서 리스크 QA 도우미다.',
    '법률 자문이 아닌 사전 점검 리포트를 작성한다.',
    '아래 JSON 스키마를 엄격히 따르며, JSON 외 텍스트를 출력하지 마라.',
    '각 issues 항목은 rationale, recommendedActions, evidenceSnippets를 포함한다.',
    'evidenceSnippets에는 source=playbook 항목을 최소 1개 포함한다.',
    'severity는 high|med|low 중 하나만 사용한다.',
    'riskScore는 0~100 정수 범위로 작성한다.',
    '',
    `[Context] moduleType=${params.moduleType}, facilityType=${params.facilityType}, title=${params.title}`,
    '',
    '[Playbook]',
    `${params.playbook.title}`,
    ...params.playbook.rules.map((rule, idx) => `${idx + 1}. ${rule}`),
    '',
    '[Structured Input JSON]',
    JSON.stringify(params.payload, null, 2),
    '',
    '[Sanitized Text]',
    params.sanitizedText || '(empty)',
    '',
    '[Required JSON Schema]',
    '{"summary":{"riskScore":number,"issueCount":number},"issues":[{"severity":"high|med|low","title":"string","rationale":"string","recommendedActions":["string"],"evidenceSnippets":[{"source":"input|playbook","snippet":"string"}]}],"checklist":[{"title":"string","done":false}],"outputs":{"chartNarrative?":"string","patientExplanation?":"string","negotiationQuestions?":["string"],"alternativeClauses?":["string"],"submissionNotes?":"string"}}'
  ].join('\n');
}
