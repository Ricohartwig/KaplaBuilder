import { Editor } from '@/components/Editor';
import { StartPage } from '@/components/StartPage';

export default async function Page({ searchParams }: { searchParams: Promise<{ debug?: string; testszene?: string }> }) {
  const query = await searchParams;
  // Messungen und die Testszene öffnen den Bauplatz direkt.
  if (query.debug !== undefined || query.testszene !== undefined) return <Editor />;
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: "document.documentElement.dataset.theme='dark'" }} />
      <StartPage />
    </>
  );
}
