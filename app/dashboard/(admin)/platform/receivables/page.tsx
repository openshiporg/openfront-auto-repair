import Screen from '@/features/platform/billing/screens/ReceivablesPage';
import { guarded } from '@/features/platform/lib/guard';

export default guarded('receivables', Screen);
