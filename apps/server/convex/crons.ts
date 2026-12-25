import { cronJobs } from 'convex/server';
import { internal } from './_generated/api.js';

const crons = cronJobs();
crons.daily('delete old sessions and tables', { hourUTC: 4, minuteUTC: 0 }, internal.cleanup.run, {});
export default crons;
