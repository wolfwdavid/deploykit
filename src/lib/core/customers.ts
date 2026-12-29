import { generate } from './generator.ts';
import type { Customer } from './schemas.ts';

// Only the customers leave this module; the records a correct mapping should produce stay behind.
export const CUSTOMERS: Customer[] = generate().customers;
