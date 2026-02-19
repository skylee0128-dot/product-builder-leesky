'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';

type Issue = {
  severity: 'high' | 'med' | 'low';
  title: string;
  rationale: string;
  recommendedActions: string[];
  evidenceSnippets: { source: 'input' | 'playbook'; snippet: string }[];
};

type ReportJson = {
  summary: { riskScore: number; issueCount: number };
  issues: Issue[];
  checklist: { title: string; done: boolean }[];
  outputs: {
    chartNarrative?: string;
    patientExplanation?: string;
    negotiationQuestions?: string[];
    alternativeClauses?: string[];
    submissionNotes?: string;
  };
};

type ReportResponse = {
  report: { reportJson: ReportJson; riskScore: number; issueCount: number };
  rawText: string;
  auditLogs: Array<{ id: string; action: string; createdAt: string; ip?: string | null; userAgent?: string | null }>;
};

const tabs = ['issues', 'checklist', 'outputs', 'audit'] as const;

export default function ReportPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<ReportResponse | null>(null);
  const [tab, setTab] = useState<(typeof tabs)[number]>('issues');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedSnippet, setSelectedSnippet] = useState<string>('');

  useEffect(() => {
    let active = true;
    const fetchData = async () => {
      try {
        const res = await fetch(`/api/cases/${params.id}/report`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || '리포트 조회 실패');
        if (!active) return;
        setData(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : '리포트 조회 실패');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
    return () => {
      active = false;
    };
  }, [params.id]);

  const severityCount = useMemo(() => {
    const c = { high: 0, med: 0, low: 0 };
    if (!data) return c;
    for (const item of data.report.reportJson.issues) c[item.severity] += 1;
    return c;
  }, [data]);

  const updateChecklist = async (index: number, done: boolean) => {
    if (!data) return;
    setData((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      next.report.reportJson.checklist[index].done = done;
      return next;
    });

    await fetch(`/api/cases/${params.id}/report/checklist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ index, done })
    });
  };

  const exportPdf = async () => {
    const res = await fetch(`/api/cases/${params.id}/export/pdf`, { method: 'POST' });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'PDF 내보내기 실패');
      return;
    }

    const href = `data:application/pdf;base64,${json.base64}`;
    const a = document.createElement('a');
    a.href = href;
    a.download = json.fileName || 'report.pdf';
    a.click();
  };

  const copyChartNarrative = async () => {
    const text = data?.report.reportJson.outputs.chartNarrative;
    if (!text) return;
    await navigator.clipboard.writeText(text);
    alert('차트용 기록을 복사했습니다.');
  };

  if (loading) return <p className="text-sm text-slate-600">리포트 로딩 중...</p>;
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!data) return <p className="text-sm text-red-600">리포트를 찾을 수 없습니다.</p>;

  const report = data.report.reportJson;

  return (
    <main className="space-y-6">
      <header className="card p-5">
        <h1 className="text-2xl font-semibold">Report Viewer</h1>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-500">riskScore</p>
            <p className="text-xl font-semibold">{report.summary.riskScore}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-500">issueCount</p>
            <p className="text-xl font-semibold">{report.summary.issueCount}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-500">severity</p>
            <p className="text-sm">high {severityCount.high} / med {severityCount.med} / low {severityCount.low}</p>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn-primary" onClick={exportPdf}>PDF로 내보내기</button>
            {report.outputs.chartNarrative && (
              <button className="btn-secondary" onClick={copyChartNarrative}>차트용 기록 복사</button>
            )}
          </div>
        </div>
      </header>

      <section className="card p-4">
        <div className="mb-4 flex gap-2">
          {tabs.map((t) => (
            <button
              key={t}
              className={t === tab ? 'btn-primary' : 'btn-secondary'}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'issues' && (
          <div className="space-y-3">
            {report.issues.map((issue, idx) => (
              <article key={idx} className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 flex items-center gap-2">
                  <span className={`badge ${issue.severity === 'high' ? 'bg-red-100 text-red-700' : issue.severity === 'med' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-700'}`}>
                    {issue.severity}
                  </span>
                  <h3 className="font-medium">{issue.title}</h3>
                </div>
                <p className="text-sm text-slate-700">{issue.rationale}</p>
                <ul className="mt-2 list-disc pl-5 text-sm text-slate-700">
                  {issue.recommendedActions.map((action, i) => <li key={i}>{action}</li>)}
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  {issue.evidenceSnippets.map((ev, i) => (
                    <button
                      key={i}
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                      onClick={() => setSelectedSnippet(ev.snippet)}
                    >
                      {ev.source}: {ev.snippet.slice(0, 30)}...
                    </button>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}

        {tab === 'checklist' && (
          <div className="space-y-2">
            {report.checklist.map((item, idx) => (
              <label key={idx} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={(e) => updateChecklist(idx, e.target.checked)}
                />
                <span>{item.title}</span>
              </label>
            ))}
          </div>
        )}

        {tab === 'outputs' && (
          <div className="space-y-3 text-sm">
            {report.outputs.submissionNotes && <p><strong>submissionNotes:</strong> {report.outputs.submissionNotes}</p>}
            {report.outputs.patientExplanation && <p><strong>patientExplanation:</strong> {report.outputs.patientExplanation}</p>}
            {report.outputs.chartNarrative && <p><strong>chartNarrative:</strong> {report.outputs.chartNarrative}</p>}
            {report.outputs.negotiationQuestions && (
              <div>
                <strong>negotiationQuestions</strong>
                <ul className="list-disc pl-5">
                  {report.outputs.negotiationQuestions.map((item, idx) => <li key={idx}>{item}</li>)}
                </ul>
              </div>
            )}
            {report.outputs.alternativeClauses && (
              <div>
                <strong>alternativeClauses</strong>
                <ul className="list-disc pl-5">
                  {report.outputs.alternativeClauses.map((item, idx) => <li key={idx}>{item}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}

        {tab === 'audit' && (
          <div className="space-y-2 text-sm">
            {data.auditLogs.map((log) => (
              <div key={log.id} className="rounded-lg border border-slate-200 p-2">
                <p className="font-medium">{log.action}</p>
                <p className="text-slate-600">{new Date(log.createdAt).toLocaleString('ko-KR')}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">Evidence Highlighter</h2>
        <p className="mb-2 text-xs text-slate-500">스니펫 클릭 시 해당 문구를 강조합니다.</p>
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs">
          {selectedSnippet ? data.rawText.replaceAll(selectedSnippet, `[[${selectedSnippet}]]`) : data.rawText || '(원문 없음)'}
        </pre>
      </section>
    </main>
  );
}
