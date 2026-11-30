import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

export default function AdminNotFound() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Сторінку не знайдено</CardTitle>
        <CardDescription>
          Такої адреси немає, або джерело чи знахідку за посиланням уже видалено.
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button asChild>
          <Link href="/">До списку джерел</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
