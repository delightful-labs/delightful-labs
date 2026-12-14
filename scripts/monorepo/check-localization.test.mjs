import assert from "node:assert/strict";
import test from "node:test";
import { renderingTranslationImports } from "./check-localization.mjs";

test("rejects direct, aliased and multiline catalog imports in rendering", () => {
  assert.deepEqual(
    renderingTranslationImports(`<script>
 import { m as copy } from '#lib/paraglide/messages.js'
 import {
  action,
  t
 } from '../localization/index.js'
 import { formatSharingAction } from 'delightful-local-first/workspace/sharing/messages'
 </script>`),
    [
      "#lib/paraglide/messages.js",
      "../localization/index.js",
      "delightful-local-first/workspace/sharing/messages",
    ],
  );
});
test("allows localized view types, machine owners and native locale formatting", () => {
  assert.deepEqual(
    renderingTranslationImports(`<script>
 import 'delightful-ui/theme.css'
 import type { SharingLabels } from '../localization/sharing.js'
 import type { RecoveryMessages } from '../contracts/recovery-messages.js'
 import { createArticleTagFeedback } from '../machines/capture/tag-input.js'
 import { getLocale } from '#lib/paraglide/runtime.js'
 </script>`),
    [],
  );
});
