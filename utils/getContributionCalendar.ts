import { cacheLife } from 'next/cache';
import { GIT_USERNAME } from '@/lib/constants';

const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITLAB_TOKEN = process.env.GITLAB_TOKEN;
const CALENDAR_WEEK_COUNT = 53;
const CALENDAR_REVALIDATE_SECONDS = 15 * 60;

function getCalendarFetchOptions() {
  if (process.env.NODE_ENV === 'development') {
    return { cache: 'no-store' as const };
  }

  return {
    cache: 'force-cache' as const,
    next: { revalidate: CALENDAR_REVALIDATE_SECONDS },
  };
}

// Types for normalized calendar data
export type ContributionDay = {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
};

export type ContributionWeek = {
  days: ContributionDay[];
};

export type CalendarData = {
  source: 'github' | 'gitlab';
  totalContributions: number;
  weeks: ContributionWeek[];
  profileUrl: string;
};

// GitHub GraphQL query
const GITHUB_QUERY = `
query($username: String!) {
  user(login: $username) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
  }
}`;

// Map GitHub contribution levels to numeric values
function mapGitHubLevel(level: string): 0 | 1 | 2 | 3 | 4 {
  switch (level) {
    case 'FIRST_QUARTILE': return 1;
    case 'SECOND_QUARTILE': return 2;
    case 'THIRD_QUARTILE': return 3;
    case 'FOURTH_QUARTILE': return 4;
    default: return 0;
  }
}

// GitLab's own grading: 1-9, 10-19, 20-29, 30+
function countToLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count === 0) return 0;
  if (count < 10) return 1;
  if (count < 20) return 2;
  if (count < 30) return 3;
  return 4;
}

async function fetchGitHubCalendar(): Promise<CalendarData | null> {
  if (!GITHUB_TOKEN) {
    console.warn('GITHUB_TOKEN not set');
    return null;
  }

  try {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GITHUB_TOKEN}`,
      },
      body: JSON.stringify({
        query: GITHUB_QUERY,
        variables: { username: GIT_USERNAME },
      }),
      ...getCalendarFetchOptions(),
    });

    const json = await res.json();
    const calendar = json.data?.user?.contributionsCollection?.contributionCalendar;

    if (!calendar) return null;

    const weeks: ContributionWeek[] = calendar.weeks.map((week: any) => ({
      days: week.contributionDays.map((day: any) => ({
        date: day.date,
        count: day.contributionCount,
        level: mapGitHubLevel(day.contributionLevel),
      })),
    }));

    return {
      source: 'github',
      totalContributions: calendar.totalContributions,
      weeks,
      profileUrl: `https://github.com/${GIT_USERNAME}`,
    };
  } catch (error) {
    console.error('Failed to fetch GitHub calendar:', error);
    return null;
  }
}

async function fetchGitLabCalendar(): Promise<CalendarData | null> {
  try {
    const headers: HeadersInit = {};
    if (GITLAB_TOKEN) {
      headers['PRIVATE-TOKEN'] = GITLAB_TOKEN;
    }

    const res = await fetch(`https://gitlab.com/users/${GIT_USERNAME}/calendar.json`, {
      headers,
      ...getCalendarFetchOptions(),
    });

    if (!res.ok) {
      console.warn('GitLab calendar fetch failed:', res.status);
      return null;
    }

    const data: Record<string, number> = await res.json();
    const dates = Object.keys(data).sort();
    if (dates.length === 0) return null;

    const totalContributions = Object.values(data).reduce((sum, count) => sum + count, 0);

    // Anchor a 53-week window to this week so the graph width stays consistent.
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const todayDate = new Date(todayStr + 'T00:00:00');

    const currentSunday = new Date(todayDate);
    currentSunday.setDate(currentSunday.getDate() - currentSunday.getDay());

    const firstSunday = new Date(currentSunday);
    firstSunday.setDate(firstSunday.getDate() - (CALENDAR_WEEK_COUNT - 1) * 7);

    const weeks: ContributionWeek[] = [];
    let currentDate = new Date(firstSunday);

    while (currentDate <= todayDate) {
      const week: ContributionDay[] = [];

      for (let i = 0; i < 7 && currentDate <= todayDate; i++) {
        const year = currentDate.getFullYear();
        const month = String(currentDate.getMonth() + 1).padStart(2, '0');
        const day = String(currentDate.getDate()).padStart(2, '0');
        const dateStr = `${year}-${month}-${day}`;
        const count = data[dateStr] || 0;

        week.push({
          date: dateStr,
          count,
          level: countToLevel(count),
        });

        currentDate.setDate(currentDate.getDate() + 1);
      }

      if (week.length > 0) {
        weeks.push({ days: week });
      }
    }

    return {
      source: 'gitlab',
      totalContributions,
      weeks,
      profileUrl: `https://gitlab.com/${GIT_USERNAME}`,
    };
  } catch (error) {
    console.error('Failed to fetch GitLab calendar:', error);
    return null;
  }
}

// Fetch both calendars in parallel (cached)
export async function getBothCalendars(): Promise<{ github: CalendarData | null; gitlab: CalendarData | null }> {
  'use cache'
  cacheLife('minutes')

  const [github, gitlab] = await Promise.all([
    fetchGitHubCalendar(),
    fetchGitLabCalendar(),
  ]);

  return { github, gitlab };
}
