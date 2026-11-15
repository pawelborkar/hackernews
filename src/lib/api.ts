// Keep the tested network/cache implementation shared with the Node regression tests.
import { createClient } from '../../hn-data.mjs';
import type { DataClient } from '../types';

export const api = createClient() as DataClient;
