import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'MedDoc QA MVP',
  description: 'Medical Document Risk QA MVP'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <div className="mx-auto min-h-screen max-w-6xl px-4 py-8">{children}</div>
      </body>
    </html>
  );
}
