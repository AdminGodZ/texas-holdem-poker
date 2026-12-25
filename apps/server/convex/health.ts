import { serverQuery } from './guard.ts';

export const check = serverQuery({ args: {}, handler: () => true });
