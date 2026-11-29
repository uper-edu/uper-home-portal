// Computes the non-secret credential target digests for the target environment, using the same functions
// as the running application. Output feeds `releases/v20-production/scripts/credential-transfer.mjs seal`.
// SMTP targets come from the enrollment mail accounts that the business import writes to the target.
// AI targets use the application's default provider endpoints; pass --openai-base-url / --deepseek-base-url
// only if the target deployment sets OPENAI_API_BASE_URL / DEEPSEEK_API_BASE_URL.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {readPrivateFile} from '../../../server/privateFile.mjs';
import {aiCredentialUrl, smtpCredentialTarget} from '../../../server/portal/integrationCredentialTargets.ts';
import {credentialTarget} from '../../../server/portal/integrationCredentials.ts';
import {parseItems} from './credential-transfer.mjs';

type Account = {address: string; host: string; port: number};

export function credentialTargets(items: {kind: string; resource: string}[], accounts: Account[],
  endpoints: {OPENAI_API_BASE_URL?: string; DEEPSEEK_API_BASE_URL?: string} = {}) {
  const targets: Record<string, string> = {};
  for (const {kind, resource} of items) {
    if (kind === 'ai') targets['ai/' + resource] = credentialTarget([resource, aiCredentialUrl(resource, endpoints as NodeJS.ProcessEnv)]);
    else if (kind === 'smtp') {
      const account = accounts.find(a => a.address === resource);
      if (!account) throw Error('The business import has no enrollment mail account ' + resource);
      targets['smtp/' + resource] = smtpCredentialTarget(account);
    }
    // lark-app targets depend on the transferred application ID and tenant; seal derives them.
  }
  return targets;
}

async function main() {
  const {values} = parseArgs({options: {environment: {type: 'string'}, items: {type: 'string'},
    'business-import': {type: 'string'}, 'openai-base-url': {type: 'string'}, 'deepseek-base-url': {type: 'string'}}});
  if (!['dev', 'test', 'prod'].includes(values.environment ?? '') || !values.items || !values['business-import'])
    throw Error('Usage: node --import tsx releases/v20-production/scripts/prepare-credential-targets.mts --environment prod --items ai/openai,smtp/a@b.com --business-import COLLECTED.json');
  const bundle = JSON.parse(readPrivateFile(resolve(values['business-import']), 'Collected business data must be an owner-only private file', 64 * 1024 * 1024).toString('utf8'));
  const endpoints = {OPENAI_API_BASE_URL: values['openai-base-url'], DEEPSEEK_API_BASE_URL: values['deepseek-base-url']};
  const targets = credentialTargets(parseItems(values.items), bundle.mail?.config?.accounts ?? [], endpoints);
  console.log(JSON.stringify({environment: values.environment, targets}, null, 2));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
