# MedDoc QA (MVP)

한국 의료기관(치과/의원/병원)용 문서 리스크 QA 웹앱 MVP입니다. 이 앱은 법률 자문이 아니라 **리스크 신호 탐지 + 근거 제시 + 체크리스트/초안 생성 + 감사로그**를 목표로 합니다.

## 핵심 기능

- Demo Login(.env 비밀번호)
- 케이스 생성: noncovered / consent / contract
- Redaction Preview: 주민번호/휴대폰/이메일/주소 유사 문자열 자동 마스킹
- 리포트: Issues, Checklist, Outputs, Audit 탭
- Evidence Highlighter
- PDF 내보내기 API
- 모든 API 요청 감사로그 기록

## 기술 스택

- Next.js 14 (App Router) + TypeScript
- Tailwind CSS
- Prisma + SQLite
- OpenAI API (서버 전용)
- pdf-parse (PDF 텍스트 추출, 실패 시 폴백)

## 로컬 실행

1. 의존성 설치

```bash
npm install
```

2. 환경변수 설정

```bash
cp .env.example .env
```

`.env` 예시:

```env
OPENAI_API_KEY=your_key
OPENAI_MODEL=gpt-4o-mini
DEMO_PASSWORD=demo1234
DATABASE_URL="file:./dev.db"
```

3. Prisma 마이그레이션 + 클라이언트 생성

```bash
npm run prisma:migrate
npm run prisma:generate
```

4. 개발 서버 실행

```bash
npm run dev
```

브라우저: `http://localhost:3000`

## API 엔드포인트

- `POST /api/auth/login`
- `POST /api/cases`
- `GET /api/cases?limit=20`
- `GET /api/cases/:id`
- `GET /api/cases/:id/report`
- `POST /api/cases/:id/analyze`
- `POST /api/cases/:id/report/checklist`
- `POST /api/cases/:id/export/pdf`

## 3분 데모 시나리오

1. `/login` 접속 후 demo 비밀번호 로그인
2. 새 케이스 생성 (`contract` 추천) + 텍스트/PDF 입력
3. Redaction Preview에서 마스킹 항목 확인 후 `이대로 진행`
4. Report Viewer에서 이슈/체크리스트/산출물/감사로그 확인
5. `PDF로 내보내기` 실행

## Playbooks

- `playbooks/noncovered.json`
- `playbooks/consent.json`
- `playbooks/contract.json`

LLM 프롬프트에 playbook 내용을 주입하며, `evidenceSnippets.source="playbook"` 증거를 포함하도록 강제합니다.

## 배포 참고 (Vercel)

- Vercel 배포는 가능하지만 SQLite는 로컬/단일 인스턴스 중심이라 영속성에 한계가 있습니다.
- 실운영은 PostgreSQL 등 외부 DB로 전환 권장.

## 주의

- 실제 환자/개인정보를 입력하지 마세요.
- 샘플 데이터는 synthetic만 사용하세요.
