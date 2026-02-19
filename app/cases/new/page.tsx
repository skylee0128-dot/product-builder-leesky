'use client';

import { FormEvent, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

type ModuleType = 'noncovered' | 'consent' | 'contract';
type FacilityType = 'dental_clinic' | 'clinic' | 'hospital';

type NonCoveredItem = {
  code: string;
  name: string;
  price: string;
  unit: 'won' | 'thousand_won';
  count: string;
};

const initialItem: NonCoveredItem = { code: '', name: '', price: '', unit: 'won', count: '' };

export default function CreateCasePage() {
  const router = useRouter();
  const [facilityType, setFacilityType] = useState<FacilityType>('dental_clinic');
  const [moduleType, setModuleType] = useState<ModuleType>('noncovered');
  const [title, setTitle] = useState('');

  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [month, setMonth] = useState(String(new Date().getMonth() + 1));
  const [items, setItems] = useState<NonCoveredItem[]>([initialItem]);

  const [procedureName, setProcedureName] = useState('');
  const [specialNote, setSpecialNote] = useState('');
  const [costRange, setCostRange] = useState('');

  const [contractText, setContractText] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = useMemo(() => title.trim().length > 0, [title]);

  const addItem = () => setItems((prev) => [...prev, { ...initialItem }]);
  const updateItem = (index: number, key: keyof NonCoveredItem, value: string) => {
    setItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [key]: value };
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setLoading(true);
    setError(null);

    try {
      const payload: Record<string, unknown> = {};
      let rawText = '';

      if (moduleType === 'noncovered') {
        payload.year = Number(year);
        payload.month = Number(month);
        payload.items = items;
        rawText = [`기간: ${year}-${month}`,
          ...items.map((item, idx) => `${idx + 1}. ${item.code} | ${item.name} | ${item.price} ${item.unit} | count:${item.count || '-'}`)
        ].join('\n');
      }

      if (moduleType === 'consent') {
        payload.procedureName = procedureName;
        payload.specialNote = specialNote;
        payload.costRange = costRange;
        rawText = [`시술명: ${procedureName}`, `특이사항: ${specialNote || '(none)'}`, `비용범위: ${costRange || '(none)'}`].join('\n');
      }

      if (moduleType === 'contract') {
        payload.contractText = contractText;
        rawText = contractText;
      }

      const formData = new FormData();
      formData.append('facilityType', facilityType);
      formData.append('moduleType', moduleType);
      formData.append('title', title);
      formData.append('rawText', rawText);
      formData.append('payload', JSON.stringify(payload));
      if (file) formData.append('file', file);

      const res = await fetch('/api/cases', {
        method: 'POST',
        body: formData
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '케이스 생성 실패');

      router.push(`/cases/${data.caseId}/redaction`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '케이스 생성 실패');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">새 케이스 만들기</h1>
        <p className="mt-1 text-sm text-slate-600">민감정보는 입력하지 말고 synthetic 데이터로 테스트하세요.</p>
      </header>

      <form className="card space-y-5 p-5" onSubmit={handleSubmit}>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="facilityType">기관 유형</label>
            <select id="facilityType" className="input" value={facilityType} onChange={(e) => setFacilityType(e.target.value as FacilityType)}>
              <option value="dental_clinic">dental_clinic</option>
              <option value="clinic">clinic</option>
              <option value="hospital">hospital</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="moduleType">모듈 유형</label>
            <select id="moduleType" className="input" value={moduleType} onChange={(e) => setModuleType(e.target.value as ModuleType)}>
              <option value="noncovered">noncovered</option>
              <option value="consent">consent</option>
              <option value="contract">contract</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="title">케이스 제목</label>
            <input id="title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
        </div>

        {moduleType === 'noncovered' && (
          <section className="space-y-3 rounded-lg border border-slate-200 p-4">
            <h2 className="font-medium">비급여 입력</h2>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium">Year</label>
                <input className="input" value={year} onChange={(e) => setYear(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Month</label>
                <input className="input" value={month} onChange={(e) => setMonth(e.target.value)} />
              </div>
            </div>

            <div className="space-y-2">
              {items.map((item, idx) => (
                <div key={idx} className="grid gap-2 md:grid-cols-5">
                  <input className="input" placeholder="code" value={item.code} onChange={(e) => updateItem(idx, 'code', e.target.value)} />
                  <input className="input" placeholder="name" value={item.name} onChange={(e) => updateItem(idx, 'name', e.target.value)} />
                  <input className="input" placeholder="price" value={item.price} onChange={(e) => updateItem(idx, 'price', e.target.value)} />
                  <select className="input" value={item.unit} onChange={(e) => updateItem(idx, 'unit', e.target.value)}>
                    <option value="won">won</option>
                    <option value="thousand_won">thousand_won</option>
                  </select>
                  <input className="input" placeholder="count(optional)" value={item.count} onChange={(e) => updateItem(idx, 'count', e.target.value)} />
                </div>
              ))}
              <button type="button" className="btn-secondary" onClick={addItem}>항목 추가</button>
            </div>
          </section>
        )}

        {moduleType === 'consent' && (
          <section className="space-y-3 rounded-lg border border-slate-200 p-4">
            <h2 className="font-medium">동의서/설명기록 입력</h2>
            <div>
              <label className="mb-1 block text-sm font-medium">진단/시술명</label>
              <input className="input" value={procedureName} onChange={(e) => setProcedureName(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">환자특이사항(선택)</label>
              <textarea className="input min-h-24" value={specialNote} onChange={(e) => setSpecialNote(e.target.value)} />
              <p className="mt-1 text-xs text-amber-700">민감정보(실명, 주민번호 등)는 입력하지 마세요.</p>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">비용 범위(선택)</label>
              <input className="input" value={costRange} onChange={(e) => setCostRange(e.target.value)} />
            </div>
          </section>
        )}

        {moduleType === 'contract' && (
          <section className="space-y-3 rounded-lg border border-slate-200 p-4">
            <h2 className="font-medium">계약서 입력</h2>
            <div>
              <label className="mb-1 block text-sm font-medium">계약서 텍스트</label>
              <textarea className="input min-h-40" value={contractText} onChange={(e) => setContractText(e.target.value)} placeholder="계약서 본문 붙여넣기" />
            </div>
          </section>
        )}

        <section className="rounded-lg border border-slate-200 p-4">
          <label className="mb-1 block text-sm font-medium" htmlFor="file">파일 업로드 (선택)</label>
          <input
            id="file"
            className="input"
            type="file"
            accept=".pdf,.csv,.txt,.xlsx,.xls"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <p className="mt-1 text-xs text-slate-500">PDF 추출 실패 시 텍스트 입력 내용만으로 동작합니다.</p>
        </section>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button type="submit" className="btn-primary" disabled={!canSubmit || loading}>
          {loading ? '케이스 생성 중...' : '생성 후 마스킹 검토로 이동'}
        </button>
      </form>
    </main>
  );
}
