'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Pluggy manual and initial HTTP entry points enqueue on the server queue', () => {
  const router = read('src/pluggy/routes.js');
  const runtime = read('server.runtime.js');
  const view = read('views/pluggy-item.ejs');
  assert.match(router, /manualSyncQueue\.enqueue\(req\.user\.id,itemId,'initial'\)/);
  assert.match(router, /manualSyncQueue\.enqueue\(req\.user\.id,itemId,'manual'\)/);
  assert.match(router, /router\.get\('\/items\/:itemId\/sync\/status'/);
  assert.match(router, /manualSyncJob:manualSyncQueue\?\.latest\(req\.user\.id,itemId\)/);
  assert.match(runtime, /createPluggyManualSyncQueue\(db,\s*\{\s*syncService:\s*pluggyL5SchedulerService\s*\}\)/);
  assert.match(runtime, /pluggyManualSyncQueue\.start\(\)/);
  assert.match(runtime, /pluggyManualSyncQueue\.stop\(\)/);
  assert.match(view, /data-ap-manual-sync-monitor/);
  assert.match(view, /data-active="<%= manualSyncActive/);
  assert.match(view, /if\(result\.status==='success'\|\|result\.status==='error'\)/);
});

test('PDF text extraction does not use blocking child-process invocation', () => {
  const source = read('src/services/statementPdf.service.js');
  assert.doesNotMatch(source, /\bexecFileSync\s*\(/);
  assert.match(source, /const\s+\{\s*stdout:\s*raw\s*\}\s*=\s*await\s+execFileAsync\(/);
  assert.match(source, /const extractedText = await extractPdfText\(sourcePath\)/);
});

// Version-preservation regression: never overwrite the real 8.3.8 sharing fix.
test('async patch preserves the 8.3.8 sharing patch and its read-only diagnostic', () => {
  const sharing = read('src/sharing/service.js');
  const release = read('docs/releases/8.3.8.md');
  const script = read('scripts/preview-detach-share-838.py');
  assert.match(release, /detached_legacy/);
  assert.match(sharing, /detached_legacy/);
  assert.match(script, /projection|projecao/i);
});
