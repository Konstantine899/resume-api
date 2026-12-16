import { afterAll } from 'vitest';

import { restoreE2EEnv } from './modules/auth/e2e-helpers';

// Registered in `vitest.e2e.config.mts` → `test.setupFiles`, so it runs once per
// e2e file. `prepareE2EEnv` mutates `process.env`; restoring here keeps one
// suite's overrides from leaking into the next suite or a later run. A
// file-root `afterAll` runs after the suite's own teardown (apps already
// closed), so restoring the environment at this point is safe.
afterAll(() => {
  restoreE2EEnv();
});
