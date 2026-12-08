import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type Ref, type RefObject } from "react";
import type { Action, Run, Step } from "../../shared/types";
import { mediaSrc } from "../api";
import { formatClock, formatNumber, stripScheme } from "../format";
import { useT } from "../i18n";
import { tip } from "../tooltip";
import { actionAt, actionCaption, displaySegments, segmentAt, stepScreenshot, stepTimings, timeOrigin } from "./timeline";

export interface PlayerHandle {
  toggle(): void;
  /** Plays the selected step from its start and stops at its end. */
  replay(): void;
}

const SPEEDS = [1, 1.5, 2, 0.5];

interface PlayerProps {
  run: Run;
  steps: Step[];
  /** 1-based. */
  selected: number;
  /** Step numbers with markings. */
  marked: Set<number>;
  /** `fromPlayback`: the video moved into the step; the player must not seek. */
  onSelect: (index: number, fromPlayback: boolean) => void;
  handle: Ref<PlayerHandle>;
}

export function Player({ run, steps, selected, marked, onSelect, handle }: PlayerProps) {
  const t = useT();
  const origin = timeOrigin(run);
  const timings = useMemo(() => stepTimings(steps, origin), [steps, origin]);
  const runSeconds = Math.max(0, (Date.parse(run.endTime) - origin) / 1000);

  const video = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [time, setTime] = useState(timings[selected - 1]?.start ?? 0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [aspect, setAspect] = useState(16 / 10);
  const [videoFailed, setVideoFailed] = useState(false);
  const stopAt = useRef<number | null>(null);
  /** Last step the player selected itself, so the selection effect does not seek back. */
  const playbackSelection = useRef<number | null>(null);
  /** Where the video should be once its current seek is done (see seekVideo). */
  const queuedSeek = useRef<number | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const scrub = useRef<{ resume: boolean } | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  const hasVideo = Boolean(run.video) && !videoFailed;
  const total = Math.max(duration ?? 0, runSeconds, timings.at(-1)?.end ?? 0);
  const segments = useMemo(() => displaySegments(timings, total), [timings, total]);
  // While scrubbing, the player shows the step under the playhead right away;
  // the rest of the page follows a moment later (see queueSelection).
  const shown = scrubbing ? segmentAt(segments, time) + 1 : selected;
  const step = steps[shown - 1];
  const timing = timings[shown - 1];

  /**
   * Seeking again before the last seek finished restarts decoding, so a fast
   * drag would freeze the picture. Only the latest position is kept and sought
   * once the video is ready.
   */
  const seekVideo = useCallback((at: number) => {
    const v = video.current;
    if (!v) return;
    if (v.seeking) queuedSeek.current = at;
    else v.currentTime = at;
  }, []);

  const seek = useCallback(
    (seconds: number) => {
      const at = Math.min(Math.max(0, seconds), total);
      setTime(at);
      seekVideo(at);
    },
    [total, seekVideo],
  );

  // Selecting a step re-renders the whole page: while dragging, at most every 120 ms.
  const queuedIndex = useRef<number | null>(null);
  const selectionTimer = useRef<number | undefined>(undefined);
  const flushSelection = useCallback(() => {
    window.clearTimeout(selectionTimer.current);
    selectionTimer.current = undefined;
    const index = queuedIndex.current;
    queuedIndex.current = null;
    if (index === null) return;
    playbackSelection.current = index;
    onSelect(index, true);
  }, [onSelect]);
  const queueSelection = useCallback(
    (index: number) => {
      queuedIndex.current = index;
      selectionTimer.current ??= window.setTimeout(flushSelection, 120);
    },
    [flushSelection],
  );
  useEffect(() => () => window.clearTimeout(selectionTimer.current), []);

  // Selection from outside (list, keyboard): jump to the step's start.
  useEffect(() => {
    if (playbackSelection.current === selected) return;
    playbackSelection.current = null;
    stopAt.current = null;
    video.current?.pause();
    const start = timings[selected - 1]?.start ?? 0;
    // A hair after the start so the frame shows the step, not the end of the previous one.
    seek(selected === 1 ? 0 : start + 0.01);
  }, [selected, timings, seek]);

  // Follow playback: update the clock every frame and move the selection along.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const v = video.current;
      if (!v) return;
      const at = v.currentTime;
      setTime(at);
      if (stopAt.current !== null && at >= stopAt.current) {
        v.pause();
        stopAt.current = null;
      }
      const index = segmentAt(segments, at) + 1;
      if (index !== selected) {
        playbackSelection.current = index;
        onSelect(index, true);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, segments, selected, onSelect]);

  useEffect(() => {
    if (video.current) video.current.playbackRate = speed;
  }, [speed]);

  const play = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.currentTime >= total - 0.05) v.currentTime = 0;
    void v.play().catch(() => setPlaying(false));
  }, [total]);

  const toggle = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) {
      stopAt.current = null;
      play();
    } else v.pause();
  }, [play]);

  const replay = useCallback(() => {
    const v = video.current;
    if (!v || !timing) return;
    v.currentTime = timing.start;
    setTime(timing.start);
    stopAt.current = timing.end;
    void v.play().catch(() => setPlaying(false));
  }, [timing]);

  useImperativeHandle(handle, () => ({ toggle, replay }), [toggle, replay]);

  // Scrubbing: press anywhere on the track and drag. The playhead follows the
  // pointer directly; the video and the selection catch up as fast as they can.
  const track = useRef<HTMLDivElement>(null);
  const trackWidth = useWidth(track);
  const timeAt = (clientX: number) => {
    const rect = track.current!.getBoundingClientRect();
    return Math.min(Math.max(0, (clientX - rect.left) / rect.width), 1) * total;
  };
  const scrubTo = (at: number) => {
    const index = segmentAt(segments, at) + 1;
    if (hasVideo) {
      seek(at);
      if (index !== selected || queuedIndex.current !== null) queueSelection(index);
    } else if (index !== selected) onSelect(index, false);
  };
  const startScrub = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    const v = video.current;
    scrub.current = { resume: Boolean(v && !v.paused) };
    stopAt.current = null;
    v?.pause();
    if (hasVideo) setScrubbing(true);
    scrubTo(timeAt(event.clientX));
  };
  const endScrub = () => {
    if (!scrub.current) return;
    const { resume } = scrub.current;
    scrub.current = null;
    setScrubbing(false);
    flushSelection();
    if (resume) play();
  };
  const onTrackKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!hasVideo) return;
    const stepSize = event.shiftKey ? 5 : 1;
    const target =
      event.key === "ArrowLeft" ? time - stepSize : event.key === "ArrowRight" ? time + stepSize : event.key === "Home" ? 0 : event.key === "End" ? total : null;
    if (target === null) return;
    // Arrows move the playhead here, not the step (the page-wide shortcut).
    event.preventDefault();
    scrubTo(Math.min(Math.max(0, target), total));
    flushSelection();
  };

  const action = step && (playing || hasVideo ? actionAt(step, time, origin) : step.actions.find((a) => a.target));
  const still = step ? stepScreenshot(step) : undefined;
  const clock = hasVideo ? time : (timing?.start ?? 0);
  const bubble = scrubbing ? time : hover;

  return (
    <section className="card player" aria-label="Aufnahme">
      <div className="player__bar">
        <span className="player__url mono truncate" {...tip(step?.pageUrl)}>
          {step?.pageUrl ? stripScheme(step.pageUrl) : "–"}
        </span>
        <span className="player__where num">
          Step <strong>{shown}</strong> · {formatClock(timing?.start ?? 0)}
        </span>
      </div>

      <div className="player__stage">
        <div className="player__frame" style={{ "--ar": aspect } as CSSProperties}>
          {hasVideo ? (
            <video
              ref={video}
              src={mediaSrc(run.video!.url)}
              preload="auto"
              playsInline
              muted
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                setDuration(v.duration);
                if (v.videoWidth && v.videoHeight) setAspect(v.videoWidth / v.videoHeight);
                v.currentTime = time;
              }}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onSeeked={(e) => {
                const queued = queuedSeek.current;
                queuedSeek.current = null;
                if (queued !== null) e.currentTarget.currentTime = queued;
                else if (!playing && !scrub.current) setTime(e.currentTarget.currentTime);
              }}
              onError={() => setVideoFailed(true)}
              onClick={toggle}
            />
          ) : still ? (
            <img
              src={mediaSrc(still)}
              alt={t.player.screenshotAlt(shown)}
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth && img.naturalHeight) setAspect(img.naturalWidth / img.naturalHeight);
              }}
            />
          ) : (
            <div className="player__empty muted">{t.player.empty}</div>
          )}
          {action?.target && <TargetMarker action={action} />}
        </div>
      </div>

      <div className="player__controls">
        {hasVideo && (
          <button type="button" className="player__play" onClick={toggle} aria-label={playing ? t.player.pause : t.player.play} {...tip(playing ? t.player.pause : t.player.play, [t.keys.space])}>
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </button>
        )}
        {hasVideo && (
          <span className="player__time num">
            <strong>{formatClock(clock)}</strong> / {formatClock(total)}
          </span>
        )}
        <span className="player__step num muted">
          {t.player.stepOf(shown, steps.length)}
          {timing && ` · ${formatClock(timing.start)} – ${formatClock(timing.end)}`}
        </span>
        <div className="player__buttons">
          <button type="button" className="btn btn--sm btn--icon" disabled={selected <= 1} onClick={() => onSelect(selected - 1, false)} aria-label={t.player.previousStep} {...tip(t.player.previousStep, ["↑"])}>
            <ChevronLeft aria-hidden />
          </button>
          <button type="button" className="btn btn--sm btn--icon" disabled={selected >= steps.length} onClick={() => onSelect(selected + 1, false)} aria-label={t.player.nextStep} {...tip(t.player.nextStep, ["↓"])}>
            <ChevronRight aria-hidden />
          </button>
          {hasVideo && (
            <button type="button" className="btn btn--sm player__speed num" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!)} {...tip(t.player.speed)}>
              {formatNumber(speed)}×
            </button>
          )}
        </div>
      </div>

      <div className="player__timeline">
        <div
          ref={track}
          className={`track${hasVideo ? " track--video" : ""}${scrubbing ? " is-scrubbing" : ""}`}
          role="slider"
          tabIndex={hasVideo ? 0 : -1}
          aria-label={t.player.timeline}
          aria-valuemin={0}
          aria-valuemax={Math.round(total * 10) / 10}
          aria-valuenow={Math.round(clock * 10) / 10}
          aria-valuetext={`${formatClock(clock)}, ${t.step.title(shown)}`}
          onPointerDown={startScrub}
          onPointerMove={(e) => {
            if (scrub.current) scrubTo(timeAt(e.clientX));
            else if (hasVideo && e.pointerType === "mouse") setHover(timeAt(e.clientX));
          }}
          onPointerUp={endScrub}
          onPointerCancel={endScrub}
          onLostPointerCapture={endScrub}
          onPointerLeave={() => setHover(null)}
          onKeyDown={onTrackKey}
        >
          {segments.map((s, i) => (
            <div
              key={steps[i]!.spanId}
              className={`track__seg${trackWidth && ((s.end - s.start) / total) * trackWidth < 18 ? " is-narrow" : ""}`}
              aria-current={i + 1 === shown ? "step" : undefined}
              style={{ left: `${(s.start / total) * 100}%`, width: `${((s.end - s.start) / total) * 100}%` }}
            >
              <span className="track__num">{i + 1}</span>
              {marked.has(i + 1) && <span className="track__mark" {...tip(t.player.marked)} />}
            </div>
          ))}
          {hasVideo && hover !== null && !scrubbing && <div className="track__ghost" style={{ left: `${(hover / total) * 100}%` }} aria-hidden />}
          {hasVideo && (
            <div className="track__playhead" style={{ left: `${(clock / total) * 100}%` }} aria-hidden>
              <span className="track__knob" />
            </div>
          )}
          {hasVideo && bubble !== null && (
            <span className="track__bubble num" style={{ left: `clamp(48px, ${(bubble / total) * 100}%, calc(100% - 48px))` }} aria-hidden>
              {formatClock(bubble)} · {t.step.title(segmentAt(segments, bubble) + 1)}
            </span>
          )}
        </div>
        <div className="player__ticks num">
          <span>{formatClock(0)}</span>
          <span>{formatClock(total)}</span>
        </div>
      </div>
    </section>
  );
}

function TargetMarker({ action }: { action: Action }) {
  const { x, y } = action.target!;
  const below = y < 0.78;
  const style = { left: `${x * 100}%`, top: `${y * 100}%` } as CSSProperties;
  const caption = actionCaption(action);
  return (
    <>
      <span className="target-ring" style={style} aria-hidden />
      <span className={`target-tip${below ? "" : " target-tip--above"}`} style={{ ...style, "--shift": `${Math.round((0.5 - x) * 60)}%` } as CSSProperties}>
        <span className="mono target-tip__name">{action.name}</span>
        {caption && <span>{caption}</span>}
      </span>
    </>
  );
}

function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
