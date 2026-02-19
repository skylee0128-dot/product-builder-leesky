'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';

type CaseDetail = {
  id: string;
  title: string;
  moduleType: string;
  status: string;
  caseInput?: { rawText?: string | null };
  redactions: Array<{ id: string; kind: string; before: string; after: string; context?: string | null }>;
};

const steps = ['ingest', 'redact', 'analyze', 'report'] as const;

export default function RedactionPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<CaseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const res = await fetch(`/api/cases/${params.id}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || '케이스 조회 실패');
        if (!active) return;
        setData(json.case);
      } catch (err) {
        setError(err instanceof Error ? err.message : '케이스 조회 실패');
      } finally {
        setLoading(false);
      }
    };

    run();
    return () => {
      active = false;
    };
  }, [params.id]);

  const currentStep = useMemo(() => {
    if (analyzing) return 2;
    return 1;
  }, [analyzing]);

  const proceed = async () => {
    setAnalyzing(true);
    setError(null);

    try {
      const res = await fetch(`/api/cases/${params.id}/analyze`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '분석 실패');
      router.push(`/cases/${params.id}/report`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '분석 실패');
      setAnalyzing(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-600">로딩 중...</p>;
  }

  if (!data) {
    return <p className="text-sm text-red-600">케이스를 찾을 수 없습니다.</p>;
  }

  return (
    <main className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Redaction Preview</h1>
        <p className="mt-1 text-sm text-slate-600">마스킹 결과를 검토한 뒤에만 LLM 분석으로 진행됩니다.</p>
      </header>

      <section className="card p-4">
        <div className="grid gap-2 md:grid-cols-4">
          {steps.map((step, idx) => (
            <div
              key={step}
              className={`rounded-lg border px-3 py-2 text-sm ${idx <= currentStep ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500'}`}
            >
              {step}
            </div>
          ))}
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="font-semibold">마스킹된 항목 ({data.redactions.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="px-4 py-2">kind</th>
                <th className="px-4 py-2">원문 일부(앞뒤 10자)</th>
                <th className="px-4 py-2">마스킹 결과</th>
              </tr>
            </thead>
            <tbody>
              {data.redactions.length === 0 && (
                <tr>
                  <td className="px-4 py-3 text-slate-500" colSpan={3}>
                    자동 탐지된 마스킹 항목이 없습니다.
                  </td>
                </tr>
              )}
              {data.redactions.map((item) => (
                <tr key={item.id} className="border-t border-slate-100">
                  <td className="px-4 py-2">{item.kind}</td>
                  <td className="px-4 py-2">{item.context || item.before}</td>
                  <td className="px-4 py-2">{item.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex items-center gap-3">
        <button className="btn-primary" onClick={proceed} disabled={analyzing}>
          {analyzing ? 'analyze 단계 처리 중...' : '이대로 진행'}
        </button>
      </div>
    </main>
  );
}
