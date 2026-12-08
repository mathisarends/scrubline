import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-static";
import { html, type PropertyValues } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { styleMap } from "lit/directives/style-map.js";
import type { Action, Run, Step } from "../../shared/types";
import { mediaSrc } from "../api";
import { LightElement } from "../elements";
import { formatClock, formatNumber, stripScheme } from "../format";
import { translations } from "../i18n";
import { icon } from "../icons";
import { actionAt, actionCaption, displaySegments, segmentAt, stepScreenshot, timeOrigin, type StepTiming } from "./timeline";

const SPEEDS = [1, 1.5, 2, 0.5];

export interface PlayerProps {
  run: Run;
  steps: Step[];
  timings: StepTiming[];
  /** 1-based. */
  selected: number;
  /** Step numbers with markings. */
  marked: Set<number>;
  onSelect: (index: number) => void;
}

@customElement("scrub-player")
export class Player extends LightElement {
  @property({ attribute: false }) props!: PlayerProps;
  @query("video") private video!: HTMLVideoElement | null;
  @query(".track") private track!: HTMLDivElement;
  @state() private duration = 0;
  @state() private time = 0;
  @state() private playing = false;
  @state() private speed = 1;
  @state() private aspect = 16 / 10;
  @state() private videoFailed = false;
  @state() private scrubbing = false;
  @state() private hover: number | null = null;
  @state() private trackWidth = 0;

  private stopAt: number | null = null;
  private playbackSelection: number | null = null;
  private queuedSeek: number | null = null;
  private queuedIndex: number | null = null;
  private selectionTimer: number | undefined;
  private frame = 0;
  private trackObserver?: ResizeObserver;
  private scrub: { resume: boolean } | null = null;
  private timeline?: { timings: StepTiming[]; total: number; segments: ReturnType<typeof displaySegments> };

  override connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated) this.observeTrack();
  }

  override disconnectedCallback() {
    this.trackObserver?.disconnect();
    this.video?.pause();
    this.stopPlayback();
    window.clearTimeout(this.selectionTimer);
    this.selectionTimer = undefined;
    this.queuedIndex = null;
    this.scrub = null;
    this.scrubbing = false;
    super.disconnectedCallback();
  }

  protected override firstUpdated() {
    this.observeTrack();
  }

  private observeTrack() {
    this.trackObserver = new ResizeObserver(([entry]) => {
      if (entry) this.trackWidth = entry.contentRect.width;
    });
    this.trackObserver.observe(this.track);
  }

  private get hasVideo() {
    return Boolean(this.props.run.video) && !this.videoFailed;
  }

  private get total() {
    const { run, timings } = this.props;
    const runSeconds = (Date.parse(run.endTime) - timeOrigin(run)) / 1000;
    return Math.max(this.duration, runSeconds, timings.at(-1)?.end ?? 0);
  }

  private get segments() {
    const { timings } = this.props;
    const total = this.total;
    if (this.timeline?.timings !== timings || this.timeline.total !== total) {
      this.timeline = { timings, total, segments: displaySegments(timings, total) };
    }
    return this.timeline.segments;
  }

  protected override willUpdate(changed: PropertyValues<this>) {
    if (!changed.has("props")) return;
    const previous = changed.get("props");
    const { selected, timings } = this.props;
    if (previous?.selected === selected && previous.timings[selected - 1]?.start === timings[selected - 1]?.start) return;
    // The selection the video reported must never seek back to the step start.
    const fromPlayback = this.playbackSelection === selected;
    this.playbackSelection = null;
    if (fromPlayback) return;
    this.stopAt = null;
    this.video?.pause();
    const start = timings[selected - 1]?.start ?? 0;
    this.seek(selected === 1 ? 0 : start + 0.01);
  }

  /** Keep only the latest target while decoding a frame from the previous seek. */
  private seekVideo(at: number) {
    const video = this.video;
    if (!video) return;
    if (video.seeking) this.queuedSeek = at;
    else video.currentTime = at;
  }

  private seek(seconds: number) {
    this.time = Math.min(Math.max(0, seconds), this.total);
    this.seekVideo(this.time);
  }

  private readonly onSeeked = (event: Event) => {
    const video = event.currentTarget as HTMLVideoElement;
    const queued = this.queuedSeek;
    this.queuedSeek = null;
    if (queued !== null) video.currentTime = queued;
    else if (!this.playing && !this.scrub) this.time = video.currentTime;
  };

  private readonly onMetadata = (event: Event) => {
    const video = event.currentTarget as HTMLVideoElement;
    if (Number.isFinite(video.duration)) this.duration = video.duration;
    if (video.videoWidth && video.videoHeight) this.aspect = video.videoWidth / video.videoHeight;
    video.playbackRate = this.speed;
    video.currentTime = this.time;
  };

  private readonly onVideoError = () => {
    this.videoFailed = true;
    this.stopPlayback();
  };

  private readonly onImageLoad = (event: Event) => {
    const image = event.currentTarget as HTMLImageElement;
    if (image.naturalWidth && image.naturalHeight) this.aspect = image.naturalWidth / image.naturalHeight;
  };

  private readonly startPlayback = () => {
    this.playing = true;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.tick);
  };

  private readonly stopPlayback = () => {
    this.playing = false;
    cancelAnimationFrame(this.frame);
  };

  private readonly tick = () => {
    const video = this.video;
    if (!video || video.paused) return;
    this.time = video.currentTime;
    if (this.stopAt !== null && this.time >= this.stopAt) {
      video.pause();
      this.stopAt = null;
    }
    const index = segmentAt(this.segments, this.time) + 1;
    if (index !== this.props.selected) this.selectFromPlayback(index);
    if (!video.paused) this.frame = requestAnimationFrame(this.tick);
  };

  private play() {
    const video = this.video;
    if (!video) return;
    if (video.currentTime >= this.total - 0.05) video.currentTime = 0;
    void video.play().catch(this.stopPlayback);
  }

  readonly toggle = () => {
    const video = this.video;
    if (!video) return;
    if (video.paused) {
      this.stopAt = null;
      this.play();
    } else video.pause();
  };

  /** Plays the selected step from its start and stops at its end. */
  replay() {
    const video = this.video;
    const timing = this.props.timings[this.props.selected - 1];
    if (!video || !timing) return;
    this.seek(timing.start);
    this.stopAt = timing.end;
    void video.play().catch(this.stopPlayback);
  }

  private selectFromPlayback(index: number) {
    this.playbackSelection = index;
    this.props.onSelect(index);
  }

  // While dragging, update the clock immediately and the rest of the page at most every 120 ms.
  private readonly flushSelection = () => {
    window.clearTimeout(this.selectionTimer);
    this.selectionTimer = undefined;
    const index = this.queuedIndex;
    this.queuedIndex = null;
    if (index !== null) this.selectFromPlayback(index);
  };

  private timeAt(clientX: number) {
    const rect = this.track.getBoundingClientRect();
    return Math.min(Math.max(0, (clientX - rect.left) / rect.width), 1) * this.total;
  }

  private scrubTo(at: number) {
    const index = segmentAt(this.segments, at) + 1;
    if (this.hasVideo) {
      this.seek(at);
      if (index !== this.props.selected || this.queuedIndex !== null) {
        this.queuedIndex = index;
        this.selectionTimer ??= window.setTimeout(this.flushSelection, 120);
      }
    } else if (index !== this.props.selected) this.props.onSelect(index);
  }

  private readonly startScrub = (event: PointerEvent) => {
    if (event.button !== 0) return;
    (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
    event.preventDefault();
    const video = this.video;
    this.scrub = { resume: Boolean(video && !video.paused) };
    this.stopAt = null;
    video?.pause();
    this.scrubbing = this.hasVideo;
    this.scrubTo(this.timeAt(event.clientX));
  };

  private readonly moveScrub = (event: PointerEvent) => {
    if (this.scrub) this.scrubTo(this.timeAt(event.clientX));
    else if (this.hasVideo && event.pointerType === "mouse") this.hover = this.timeAt(event.clientX);
  };

  private readonly endScrub = () => {
    if (!this.scrub) return;
    const { resume } = this.scrub;
    this.scrub = null;
    this.scrubbing = false;
    this.flushSelection();
    if (resume) this.play();
  };

  private readonly onTrackKey = (event: KeyboardEvent) => {
    if (!this.hasVideo) return;
    const step = event.shiftKey ? 5 : 1;
    const target =
      event.key === "ArrowLeft"
        ? this.time - step
        : event.key === "ArrowRight"
          ? this.time + step
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? this.total
              : null;
    if (target === null) return;
    // Keep the page shortcut from changing the selected step.
    event.preventDefault();
    this.scrubTo(Math.min(Math.max(0, target), this.total));
    this.flushSelection();
  };

  private readonly cycleSpeed = () => {
    this.speed = SPEEDS[(SPEEDS.indexOf(this.speed) + 1) % SPEEDS.length]!;
    if (this.video) this.video.playbackRate = this.speed;
  };

  protected override render() {
    const { run, steps, selected, timings, marked, onSelect } = this.props;
    const { hasVideo, total, segments, scrubbing, time, playing, aspect, speed, trackWidth, hover } = this;
    const t = translations();
    const shown = scrubbing ? segmentAt(segments, time) + 1 : selected;
    const step = steps[shown - 1];
    const timing = timings[shown - 1];
    const action = step && (hasVideo ? actionAt(step, time, timeOrigin(run)) : step.actions.find((a) => a.target));
    const still = step ? stepScreenshot(step) : undefined;
    const clock = hasVideo ? time : (timing?.start ?? 0);
    const bubble = scrubbing ? time : hover;
    const percent = (at: number) => (at / (total || 1)) * 100;
    return html`<section class="card player" aria-label="Aufnahme">
      <div class="player__bar">
        <span class="player__url mono truncate" data-tooltip=${ifDefined(step?.pageUrl)}>
          ${step?.pageUrl ? stripScheme(step.pageUrl) : "–"}
        </span>
        <span class="player__where num"> Step <strong>${shown}</strong> · ${formatClock(timing?.start ?? 0)} </span>
      </div>

      <div class="player__stage">
        <div class="player__frame" style=${styleMap({ "--ar": aspect })}>
          ${
            hasVideo
              ? html`<video
                  src=${mediaSrc(run.video!.url)}
                  preload="auto"
                  playsinline
                  .muted=${true}
                  @loadedmetadata=${this.onMetadata}
                  @play=${this.startPlayback}
                  @pause=${this.stopPlayback}
                  @ended=${this.stopPlayback}
                  @seeked=${this.onSeeked}
                  @error=${this.onVideoError}
                  @click=${this.toggle}
                ></video>`
              : still
                ? html`<img src=${mediaSrc(still)} alt=${t.player.screenshotAlt(shown)} @load=${this.onImageLoad} />`
                : html`<div class="player__empty muted">${t.player.empty}</div>`
          }
          ${action?.target ? targetMarker({ action }) : null}
        </div>
      </div>

      <div class="player__controls">
        ${
          hasVideo
            ? html`<button
                type="button"
                class="player__play"
                @click=${this.toggle}
                aria-label=${playing ? t.player.pause : t.player.play}
                data-tooltip=${playing ? t.player.pause : t.player.play}
                data-tooltip-keys=${t.keys.space}
              >
                ${playing ? icon(Pause) : icon(Play)}
              </button>`
            : null
        }
        ${hasVideo ? html`<span class="player__time num"> <strong>${formatClock(clock)}</strong> / ${formatClock(total)} </span>` : null}
        <span class="player__step num muted">
          ${t.player.stepOf(shown, steps.length)}${timing ? ` · ${formatClock(timing.start)} – ${formatClock(timing.end)}` : null}
        </span>
        <div class="player__buttons">
          <button
            type="button"
            class="btn btn--sm btn--icon"
            ?disabled=${selected <= 1}
            @click=${() => onSelect(selected - 1)}
            aria-label=${t.player.previousStep}
            data-tooltip=${t.player.previousStep}
            data-tooltip-keys=${"↑"}
          >
            ${icon(ChevronLeft)}
          </button>
          <button
            type="button"
            class="btn btn--sm btn--icon"
            ?disabled=${selected >= steps.length}
            @click=${() => onSelect(selected + 1)}
            aria-label=${t.player.nextStep}
            data-tooltip=${t.player.nextStep}
            data-tooltip-keys=${"↓"}
          >
            ${icon(ChevronRight)}
          </button>
          ${
            hasVideo
              ? html`<button type="button" class="btn btn--sm player__speed num" @click=${this.cycleSpeed} data-tooltip=${t.player.speed}>
                  ${formatNumber(speed)}×
                </button>`
              : null
          }
        </div>
      </div>

      <div class="player__timeline">
        <div
          class=${`track${hasVideo ? " track--video" : ""}${scrubbing ? " is-scrubbing" : ""}`}
          role="slider"
          tabindex=${hasVideo ? 0 : -1}
          aria-label=${t.player.timeline}
          aria-valuemin=${0}
          aria-valuemax=${Math.round(total * 10) / 10}
          aria-valuenow=${Math.round(clock * 10) / 10}
          aria-valuetext=${`${formatClock(clock)}, ${t.step.title(shown)}`}
          @pointerdown=${this.startScrub}
          @pointermove=${this.moveScrub}
          @pointerup=${this.endScrub}
          @pointercancel=${this.endScrub}
          @lostpointercapture=${this.endScrub}
          @pointerleave=${() => (this.hover = null)}
          @keydown=${this.onTrackKey}
        >
          ${segments.map(
            (s, i) =>
              html`<div
                class=${`track__seg${trackWidth && (percent(s.end - s.start) * trackWidth) / 100 < 18 ? " is-narrow" : ""}`}
                aria-current=${ifDefined(i + 1 === shown ? "step" : undefined)}
                style=${styleMap({ left: `${percent(s.start)}%`, width: `${percent(s.end - s.start)}%` })}
              >
                <span class="track__num">${i + 1}</span>
                ${marked.has(i + 1) ? html`<span class="track__mark" data-tooltip=${t.player.marked}></span>` : null}
              </div>`,
          )}
          ${hasVideo && hover !== null && !scrubbing ? html`<div class="track__ghost" style=${styleMap({ left: `${percent(hover)}%` })} aria-hidden="true"></div>` : null}
          ${
            hasVideo
              ? html`<div class="track__playhead" style=${styleMap({ left: `${percent(clock)}%` })} aria-hidden="true">
                  <span class="track__knob"></span>
                </div>`
              : null
          }
          ${
            hasVideo && bubble !== null
              ? html`<span
                  class="track__bubble num"
                  style=${styleMap({ left: `clamp(48px, ${percent(bubble)}%, calc(100% - 48px))` })}
                  aria-hidden="true"
                >
                  ${formatClock(bubble)} · ${t.step.title(segmentAt(segments, bubble) + 1)}
                </span>`
              : null
          }
        </div>
        <div class="player__ticks num">
          <span>${formatClock(0)}</span>
          <span>${formatClock(total)}</span>
        </div>
      </div>
    </section>`;
  }
}

function targetMarker({ action }: { action: Action }) {
  const { x, y } = action.target!;
  const below = y < 0.78;
  const style = { left: `${x * 100}%`, top: `${y * 100}%` };
  const caption = actionCaption(action);
  return html`
    <span class="target-ring" style=${styleMap(style)} aria-hidden="true"></span>
    <span
      class=${`target-tip${below ? "" : " target-tip--above"}`}
      style=${styleMap({ ...style, "--shift": `${Math.round((0.5 - x) * 60)}%` })}
    >
      <span class="mono target-tip__name">${action.name}</span>
      ${caption ? html`<span>${caption}</span>` : null}
    </span>
  `;
}
