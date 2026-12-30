"use client"

import { useRef, useState, type CSSProperties } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { GIT_USERNAME } from '@/lib/constants';
import { space_grotesk } from '@/fonts';
import { LuExternalLink } from 'react-icons/lu';
import { SiGithub, SiGitlab } from 'react-icons/si';
import type { CalendarData, ContributionWeek } from '@/utils/getContributionCalendar';
import CalendarToolTip, { useCalendarTooltip } from '@/components/calendarToolTip';
import { useContributionMusic } from '@/components/useContributionMusic';
import { PLAYHEAD_COLOR } from '@/lib/contributionMusic/glow';
import { PLAYHEAD_WIDTH } from '@/lib/contributionMusic/playhead';

type Source = 'github' | 'gitlab';

// The same array every render, so a source without data is not mistaken for a new calendar.
const NO_WEEKS: ContributionWeek[] = [];

// Fetched the first time the song player opens: most visitors never open it.
// If it can't be fetched (offline, or a tab left open across a deploy), nothing
// opens, rather than the error page replacing the site over a hidden extra.
const ContributionPlayer = dynamic(
  () => import('@/components/contributionPlayer').catch(() => ({ default: () => null })),
  { ssr: false },
);

type Props = {
  github: CalendarData | null;
  gitlab: CalendarData | null;
};

// Map level to CSS class
function getLevelClass(level: number): string {
  return `contribution-level-${level}`;
}

// Get month labels from weeks data - skip months with less than 3 weeks to prevent overlap
function getMonthLabels(weeks: { days: { date: string }[] }[]): { month: string; colStart: number }[] {
  const rawMonths: { month: string; colStart: number }[] = [];
  let lastMonth = '';

  weeks.forEach((week, weekIndex) => {
    // Only show month label when the 1st of the month is present in the week
    // This makes months DISAPPEAR when their 1st day is no longer in the data
    const firstDayOfMonth = week.days.find(d => {
      const date = new Date(d.date);
      return date.getDate() === 1;
    });

    if (firstDayOfMonth) {
      const date = new Date(firstDayOfMonth.date);
      const month = date.toLocaleString('en-US', { month: 'short' });

      if (month !== lastMonth) {
        rawMonths.push({ month, colStart: weekIndex });
        lastMonth = month;
      }
    }
  });

  // Filter out months that are too close to the next one (less than 3 columns apart)
  return rawMonths.filter((m, i) => {
    if (i === rawMonths.length - 1) return true; // Always show last month
    const nextMonth = rawMonths[i + 1];
    return nextMonth.colStart - m.colStart >= 3;
  });
}

export default function ContributionGraph({ github, gitlab }: Props) {
  const [source, setSource] = useState<Source>(github ? 'github' : (gitlab ? 'gitlab' : 'github'));
  const { tooltip, onMouseEnter, onMouseLeave } = useCalendarTooltip();

  // Select the current data based on toggle - instant, no loading!
  const data = source === 'github' ? github : gitlab;
  const monthLabels = data ? getMonthLabels(data.weeks) : [];

  const gridRef = useRef<HTMLDivElement | null>(null);
  const { canPlay, isPlaying, toggle, playDayTone, playheadRef, isPlayerOpen, closePlayer } =
    useContributionMusic({
      weeks: data?.weeks ?? NO_WEEKS,
      source,
      gridRef,
    });

  // Don't render if no data at all
  if (!github && !gitlab) return null;

  return (
    <section className="mb-12 relative" id="activity">
      {/* Tooltip Portal - Fixed Position to escape overflow clipping */}
      {tooltip && <CalendarToolTip x={tooltip.x} y={tooltip.y} content={tooltip.content} />}

      {isPlayerOpen && data && (
        <ContributionPlayer source={source} weeks={data.weeks} onClose={closePlayer} />
      )}

      <div className="section-header">
        <h2 className={space_grotesk.className}>Activity</h2>
        <div className="flex items-center gap-3">
          {/* Toggle Switch */}
          <div className="bg-gray-100 dark:bg-zinc-800 rounded-lg shadow-md dark:shadow-gray-500/5 inline-flex items-center gap-0.5 p-0.5">
            <button
              onClick={() => setSource('github')}
              className={`toggle-btn ${source === 'github' ? 'active' : ''}`}
              title="GitHub"
              aria-label="Show GitHub contributions"
              disabled={!github}
            >
              <SiGithub className={`w-4 h-4 transition-colors ${source === 'github'
                ? 'text-zinc-900 dark:text-white'
                : 'text-gray-400 dark:text-gray-500 hover:text-zinc-600 dark:hover:text-gray-300'
                }`} />
            </button>
            <button
              onClick={() => setSource('gitlab')}
              className={`toggle-btn ${source === 'gitlab' ? 'active' : ''}`}
              title="GitLab"
              aria-label="Show GitLab contributions"
              disabled={!gitlab}
            >
              <SiGitlab className={`w-4 h-4 transition-colors ${source === 'gitlab'
                ? 'text-orange-600 dark:text-orange-400'
                : 'text-gray-400 dark:text-gray-500 hover:text-orange-400 dark:hover:text-orange-300'
                }`} />
            </button>
          </div>

          {/* Profile Link */}
          {data && (
            <Link
              href={data.profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`text-sm hover:opacity-80 transition-colors inline-flex items-center gap-1 ${source === 'github'
                ? 'text-gray-600 dark:text-gray-400'
                : 'text-orange-600 dark:text-orange-400'
                }`}
            >
              @{GIT_USERNAME}
              <LuExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* No data for selected source */}
      {!data && (
        <p className="text-sm text-gray-500 dark:text-gray-400 py-8 text-center">
          No {source === 'github' ? 'GitHub' : 'GitLab'} contribution data available
        </p>
      )}

      {/* Calendar - switches instantly! */}
      {data && (
        <>
          <div className="contribution-calendar-wrapper">
            <div
              className={`contribution-calendar ${source}`}
              style={{ '--contribution-week-count': String(data.weeks.length) } as CSSProperties}
              aria-hidden="true"
            >
              {/* Month labels row */}
              <div className="contribution-months">
                {monthLabels.map(({ month, colStart }) => (
                  <span
                    key={`${month}-${colStart}`}
                    className="contribution-month-label"
                    style={{ gridColumnStart: colStart + 1 }}
                  >
                    {month}
                  </span>
                ))}
              </div>

              {/* Grid of contribution squares */}
              <div className="contribution-grid" ref={gridRef}>
                {data.weeks.map((week, weekIndex) => (
                  <div key={weekIndex} className="contribution-week">
                    {week.days.map((day) => (
                      <div
                        key={day.date}
                        className={`contribution-square ${getLevelClass(day.level)}`}
                        onMouseEnter={(e) => onMouseEnter(e, day.count, day.date)}
                        onMouseLeave={onMouseLeave}
                        onClick={() => playDayTone(day.date)}
                      />
                    ))}
                  </div>
                ))}

                {/* Sweeps across the year while its song plays */}
                {isPlaying && (
                  <div
                    ref={playheadRef}
                    className="contribution-playhead"
                    style={{ width: PLAYHEAD_WIDTH, backgroundColor: PLAYHEAD_COLOR[source] }}
                    aria-hidden="true"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Total contributions and legend */}
          <div className="flex items-center justify-between mt-4">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {data.totalContributions.toLocaleString()} contributions in the last year on{' '}
              <Link href={data.profileUrl} target="_blank" rel="noopener noreferrer" className="underline hover:opacity-80">
                {source === 'github' ? 'GitHub' : 'GitLab'}
              </Link>
            </p>

            {/* Less to More legend */}
            <div className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
              {/* Plays the year as music */}
              {canPlay && (
                <>
                  <button
                    type="button"
                    className="contribution-play"
                    onClick={toggle}
                    aria-label={isPlaying ? 'Stop contribution song' : 'Play contribution song'}
                    aria-pressed={isPlaying}
                  >
                    <svg viewBox="0 0 7 7" width="7" height="7" fill="currentColor" aria-hidden="true">
                      {isPlaying
                        ? <rect width="6" height="6" x="0.5" y="0.5" />
                        : <polygon points="1,0 7,3.5 1,7" />}
                    </svg>
                  </button>
                  <span className="contribution-play-divider" aria-hidden="true" />
                </>
              )}
              <span>Less</span>
              <div className={`${source}`}>
                <div className="contribution-legend flex gap-1">
                  {[0, 1, 2, 3, 4].map((level) => (
                    <div key={level} className={`contribution-square contribution-level-${level}`} />
                  ))}
                </div>
              </div>
              <span>More</span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
