import { AdminShell } from '@/components/admin-shell';
import AdminNotFound from './(admin)/not-found';

// Unknown addresses are rendered without the (admin) layout, so the panel header is added here
export default function NotFound() {
  return (
    <AdminShell>
      <AdminNotFound />
    </AdminShell>
  );
}
