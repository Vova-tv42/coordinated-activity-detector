import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getDatabase } from '@/db/connection';
import { type EvidenceMessage, loadFindingEvidence } from '@/db/snapshots';
import { formatDateTime, formatScore } from '@/lib/format';

function parsePositiveId(value: string) {
  const isPositiveInteger = /^[1-9]\d*$/.test(value);
  if (!isPositiveInteger) {
    notFound();
  }
  return Number(value);
}

function EvidenceMessageColumn({ message }: { message: EvidenceMessage }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium text-sm">{message.authorName}</span>
        <span className="text-muted-foreground text-xs">{formatDateTime(message.sentAt)}</span>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>
    </div>
  );
}

async function FindingEvidenceDetails({
  params,
}: Pick<PageProps<'/sources/[id]/findings/[findingId]'>, 'params'>) {
  const { id, findingId } = await params;
  const sourceId = parsePositiveId(id);
  const parsedFindingId = parsePositiveId(findingId);

  const data = loadFindingEvidence(getDatabase(), sourceId, parsedFindingId);
  if (!data) {
    notFound();
  }

  const { finding } = data;
  const { latestAnalysisAt } = finding;
  const isGoneFromLatestAnalysis = latestAnalysisAt === null;
  const analysisDescription = isGoneFromLatestAnalysis
    ? 'в останньому аналізі групи вже немає'
    : `останній аналіз ${formatDateTime(latestAnalysisAt)}`;

  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" className="self-start" asChild>
        <Link href={`/sources/${data.source.id}`}>До джерела</Link>
      </Button>

      <Card>
        <CardHeader>
          <CardTitle>Докази по групі</CardTitle>
          <CardDescription>
            {data.source.title} - виявлено {formatDateTime(finding.detectedAt)},{' '}
            {analysisDescription}
          </CardDescription>
          <CardAction>
            <Badge variant="secondary">Скор: {formatScore(finding.score)}</Badge>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {finding.memberNames.map((memberName) => (
            <Badge key={memberName} variant="outline">
              {memberName}
            </Badge>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Пари схожих повідомлень</CardTitle>
          <CardDescription>
            Повідомлення учасників групи, на яких базується текстовий сигнал координації.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isGoneFromLatestAnalysis ? (
            <p className="text-muted-foreground">
              Докази зберігаються лише для груп з останнього аналізу.
            </p>
          ) : data.evidencePairs.length === 0 ? (
            <p className="text-muted-foreground">
              Текстових пар-доказів немає - групу виявлено за синхронністю активності або спільними
              посиланнями.
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              {data.evidencePairs.map((pair) => (
                <Card key={pair.id} size="sm">
                  <CardContent className="grid gap-4 md:grid-cols-2">
                    <EvidenceMessageColumn message={pair.messageA} />
                    <EvidenceMessageColumn message={pair.messageB} />
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function FindingEvidencePage({
  params,
}: PageProps<'/sources/[id]/findings/[findingId]'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Завантаження...</p>}>
      <FindingEvidenceDetails params={params} />
    </Suspense>
  );
}
