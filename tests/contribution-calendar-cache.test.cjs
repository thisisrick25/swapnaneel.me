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

// A clock stopped at `now`, so the calendar's window doesn't move with the day the tests run.
function clockAt(now) {
  return class extends Date {
    constructor(...args) {
      if (args.length === 0) {
        super(now);
      } else {
        super(...args);
      }
    }
  };
}

async function loadCalendarModule(nodeEnv, { gitlabDays = {}, now } = {}) {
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

    return { ok: true, json: async () => gitlabDays };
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
    ...(now ? { Date: clockAt(now) } : {}),
  }, { filename: sourcePath });

  // Through JSON, because the calendars are built in another realm.
  const calendars = JSON.parse(JSON.stringify(await module.exports.getBothCalendars()));
  return { requests, cacheProfiles, calendars };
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

test('GitLab days are graded with the cut-offs GitLab uses: 1-9, 10-19, 20-29, 30+', async () => {
  const { calendars } = await loadCalendarModule('development', {
    now: '2026-03-14T12:00:00',
    gitlabDays: {
      '2026-03-07': 0,
      '2026-03-08': 1,
      '2026-03-09': 9,
      '2026-03-10': 10,
      '2026-03-11': 19,
      '2026-03-12': 20,
      '2026-03-13': 29,
      '2026-03-14': 30,
    },
  });

  const graded = calendars.gitlab.weeks
    .flatMap(({ days }) => days)
    .filter(({ date }) => date >= '2026-03-07')
    .map(({ date, count, level }) => [date, count, level]);

  assert.deepEqual(graded, [
    ['2026-03-07', 0, 0],
    ['2026-03-08', 1, 1],
    ['2026-03-09', 9, 1],
    ['2026-03-10', 10, 2],
    ['2026-03-11', 19, 2],
    ['2026-03-12', 20, 3],
    ['2026-03-13', 29, 3],
    ['2026-03-14', 30, 4],
  ]);
});
