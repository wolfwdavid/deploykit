import { generate, type Truth } from './generator.ts';

// Only report code and tests may import this.
export const TRUTH: Truth = generate().truth;
