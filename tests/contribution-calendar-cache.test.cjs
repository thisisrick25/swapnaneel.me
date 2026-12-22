const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = path.resolve(__dirname, '../utils/getContributionCalendar.ts');
const source = fs.readFileSync(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

async function loadCalendarModule(nodeEnv) {
  const requests = [];
  const cacheProfiles = [];
  const module = { exports: {} };
  const fetch = async (url, options) => {
    requests.push({ url, options });

    if (url === 'https://api.github.com/graphql') {
      return {
        json: async () => ({
          data: {
            user: {
              contributionsCollection: {
                contributionCalendar: {
                  totalContributions: 0,
                  weeks: [],
                },
              },
            },
          },
        }),
      };
    }

    return { ok: true, json: async () => ({}) };
  };

  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    require: (id) => {
      if (id === 'next/cache') {
        return { cacheLife: (profile) => cacheProfiles.push(profile) };
      }
      if (id === '@/lib/constants') {
        return { GIT_USERNAME: 'calendar-test' };
      }
      throw new Error(`Unexpected module: ${id}`);
    },
    process: {
      env: {
        NODE_ENV: nodeEnv,
        GITHUB_TOKEN: 'github-token',
        GITLAB_TOKEN: 'gitlab-token',
      },
    },
    fetch,
    console: { warn() {}, error() {} },
  }, { filename: sourcePath });

  await module.exports.getBothCalendars();
  return { requests, cacheProfiles };
}

test('production calendars revalidate both providers every 15 minutes', async () => {
  const { requests, cacheProfiles } = await loadCalendarModule('production');

  assert.deepEqual(
    requests.map(({ url }) => new URL(url).hostname).sort(),
    ['api.github.com', 'gitlab.com'],
  );
  for (const { options } of requests) {
    assert.equal(options.cache, 'force-cache');
    assert.equal(options.next.revalidate, 900);
  }
  assert.deepEqual(cacheProfiles, ['minutes']);
});

test('development calendar requests remain uncached', async () => {
  const { requests } = await loadCalendarModule('development');

  assert.equal(requests.length, 2);
  for (const { options } of requests) {
    assert.equal(options.cache, 'no-store');
    assert.equal(Object.hasOwn(options, 'next'), false);
  }
});
