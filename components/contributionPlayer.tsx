"use client"

// The player is adapted from GitLab's contribution music:
// app/assets/javascripts/easter_eggs/contribution_music/components/contribution_music_app.vue
// at gitlab-org/gitlab@c1d6307db035e16ac4318614f5bdfdae10c1e6ee.
// Copyright (c) 2011-present GitLab Inc., MIT Expat. See lib/contributionMusic/LICENSE.gitlab.txt.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import Image from 'next/image';
import { LuX } from 'react-icons/lu';
import { SiGithub, SiGitlab } from 'react-icons/si';
import { space_grotesk } from '@/fonts';
import { GIT_USERNAME } from '@/lib/constants';
import { drawEmptyWave } from '@/lib/contributionMusic/emptyWave';
import {
  ENTER_DELAYS,
  MIN_SHIPPED_CONTRIBUTIONS,
  PLAYER_TEXT,
  PLAYER_THEMES,
  countParts,
  playerState,
  songFacts,
  totalContributions,
  type Source,
} from '@/lib/contributionMusic/playerModel';
import { isAudioSupported } from '@/lib/contributionMusic/synth';
import type { ContributionWeek } from '@/utils/getContributionCalendar';
import { siteMetadata } from '@/utils/siteMetadata';

type Props = {
  source: Source;
  weeks: ContributionWeek[];
  onClose(): void;
};

const SOURCE_ICONS = { github: SiGithub, gitlab: SiGitlab };

// Behind a song the wave is faint and sits high, clear of the graph.
const FAINT_WAVE: CSSProperties = { opacity: 0.4, transform: 'translateY(-40%)' };

const enter = (delayMs: number) =>
  ({ '--contribution-player-enter-delay': `${delayMs}ms` }) as CSSProperties;

export default function ContributionPlayer({ source, weeks, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const introPlayRef = useRef<HTMLButtonElement | null>(null);
  // Only ever rendered in the browser, so this can be read straight away.
  const [hasAudio] = useState(isAudioSupported);
  const [hasStarted, setHasStarted] = useState(false);

  const theme = PLAYER_THEMES[source];
  const SourceIcon = SOURCE_ICONS[source];
  const state = playerState({ hasAudio, weeks });
  const isSilent = state !== 'ready';
  const isIntro = state === 'ready' && !hasStarted;
  const total = totalContributions(weeks);
  const facts = songFacts(weeks);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    dialog.showModal();
    // The dialog focuses its first button, the close button; the way in is Play.
    introPlayRef.current?.focus();

    return () => dialog.close();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const observer = new ResizeObserver(() => drawEmptyWave(canvas));
    observer.observe(canvas);

    return () => observer.disconnect();
  }, []);

  const themeStyle = {
    '--contribution-player-background': theme.background,
    '--contribution-player-text': theme.text,
    '--contribution-player-muted': theme.muted,
    '--contribution-player-body': theme.body,
    '--contribution-player-accent': theme.accent,
    '--contribution-player-count-gradient': theme.countGradient,
  } as CSSProperties;

  return (
    <dialog
      ref={dialogRef}
      className="contribution-player"
      style={themeStyle}
      aria-label={PLAYER_TEXT.title.replace('%{name}', siteMetadata.author)}
      // A remount closes and reopens the dialog, and the close event of that
      // arrives once it is open again.
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
    >
      <div className="contribution-player-screen">
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
          style={isSilent ? undefined : FAINT_WAVE}
          aria-hidden="true"
        />

        <header
          className="contribution-player-enter relative flex items-center justify-between gap-4"
          style={enter(ENTER_DELAYS.header)}
        >
          <div className="contribution-player-muted contribution-player-mono text-sm">
            <SourceIcon className="inline-block align-middle" size={20} aria-hidden="true" />
            <span className="ml-3" aria-hidden="true">/</span>
            <span className="ml-2">{theme.title}</span>
          </div>
          <button
            type="button"
            className="contribution-player-close"
            onClick={() => dialogRef.current?.close()}
            aria-label={PLAYER_TEXT.close}
          >
            <LuX size={16} aria-hidden="true" />
          </button>
        </header>

        <div
          className="contribution-player-enter relative mt-8 flex items-center gap-4"
          style={enter(ENTER_DELAYS.byline)}
        >
          <Image
            src="/avatar.svg"
            alt=""
            width={64}
            height={64}
            className="flex-none rounded-full"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className={`${space_grotesk.className} mb-1 truncate text-2xl font-bold tracking-tight`}>
              {siteMetadata.author}
            </h2>
            <p className="contribution-player-muted contribution-player-mono text-sm">
              @{GIT_USERNAME}
            </p>
          </div>
        </div>

        <div
          className="contribution-player-enter relative mt-6"
          style={enter(ENTER_DELAYS.message)}
          aria-live="polite"
        />

        {isIntro && facts && (
          <div
            className="contribution-player-enter contribution-player-intro relative my-auto"
            style={enter(ENTER_DELAYS.message)}
          >
            <p className="contribution-player-lead">
              <span className="contribution-player-count">
                {/* Separators stay in the regular font: a monospace comma is a full digit wide. */}
                {countParts(total).map(({ text, isDigits }, index) =>
                  isDigits ? (
                    <span key={index} className="contribution-player-mono">
                      {text}
                    </span>
                  ) : (
                    text
                  ),
                )}
              </span>{' '}
              {total === 1 ? PLAYER_TEXT.leadOne : PLAYER_TEXT.leadMany}
            </p>
            {total >= MIN_SHIPPED_CONTRIBUTIONS && (
              <p
                className="contribution-player-enter contribution-player-body mt-4"
                style={enter(ENTER_DELAYS.graph)}
              >
                {PLAYER_TEXT.shipped}
              </p>
            )}
            <p
              className="contribution-player-enter contribution-player-body mt-8"
              style={enter(ENTER_DELAYS.graph)}
            >
              {PLAYER_TEXT.tune.beforeKey}
              <span className="contribution-player-setting contribution-player-mono">{facts.key}</span>
              {PLAYER_TEXT.tune.beforeScale}
              <span className="contribution-player-setting contribution-player-mono">{facts.scale}</span>
              {PLAYER_TEXT.tune.beforeBpm}
              <span className="contribution-player-setting contribution-player-mono">{facts.bpm}</span>
              {PLAYER_TEXT.tune.afterBpm}
            </p>
            <button
              ref={introPlayRef}
              type="button"
              className="contribution-player-enter contribution-player-confirm mt-8"
              style={enter(ENTER_DELAYS.controls)}
              onClick={() => setHasStarted(true)}
            >
              {PLAYER_TEXT.play}
            </button>
          </div>
        )}

        {isSilent && (
          <div
            className="relative my-auto flex flex-col items-center px-6 text-center"
            aria-live="polite"
          >
            <span className="mb-3 text-4xl" aria-hidden="true">
              🔇
            </span>
            <p className="text-2xl">
              {state === 'empty' ? PLAYER_TEXT.emptyTitle : PLAYER_TEXT.unsupportedTitle}
            </p>
            <p className="contribution-player-silent-description mt-2 text-xl">
              {state === 'empty'
                ? PLAYER_TEXT.emptyDescription.replace('%{user}', `@${GIT_USERNAME}`)
                : PLAYER_TEXT.unsupportedDescription}
            </p>
          </div>
        )}
      </div>
    </dialog>
  );
}
