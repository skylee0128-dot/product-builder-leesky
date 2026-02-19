import { z } from 'zod';

export const issueSchema = z.object({
  severity: z.enum(['high', 'med', 'low']),
  title: z.string(),
  rationale: z.string(),
  recommendedActions: z.array(z.string()),
  evidenceSnippets: z.array(
    z.object({
      source: z.enum(['input', 'playbook']),
      snippet: z.string()
    })
  )
});

export const reportSchema = z.object({
  summary: z.object({
    riskScore: z.number().min(0).max(100),
    issueCount: z.number().min(0)
  }),
  issues: z.array(issueSchema),
  checklist: z.array(
    z.object({
      title: z.string(),
      done: z.boolean()
    })
  ),
  outputs: z.object({
    chartNarrative: z.string().optional(),
    patientExplanation: z.string().optional(),
    negotiationQuestions: z.array(z.string()).optional(),
    alternativeClauses: z.array(z.string()).optional(),
    submissionNotes: z.string().optional()
  })
});

export type ReportJson = z.infer<typeof reportSchema>;
