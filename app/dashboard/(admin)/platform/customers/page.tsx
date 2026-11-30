import Screen from '@/features/platform/customers/screens/CustomersPage';
import { guarded } from '@/features/platform/lib/guard';

export default guarded('customers', Screen);
