import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Activity as AudioLines,
  BookOpen as BookOpenText,
  Check,
  PlusCircle as CirclePlus,
  Clock3,
  Download,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  Save,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { localApi, type Dialogue, type Turn } from "../../lib/localApi";
import { formatTime, isPending, type StudioController } from "./useStudio";

function renumber(turns: Turn[]): Turn[] {
  return turns.map((turn, position) => ({ ...turn, position }));
}
function displayStatus(status: string) {
  return status.replace(/_/g, " ");
}

export function ScriptPage({ s }: { s: StudioController }) {
  const [activeSection, setActiveSection] = useState(0);
  const [instruction, setInstruction] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const dialogue = s.dialogue;
  useEffect(() => setActiveSection(0), [s.projectId, dialogue?.outline.length]);
  const update = (value: Dialogue) => s.setDialogue(value);
  const updateTurn = (index: number, patch: Partial<Turn>) => {
    if (!dialogue) return;
    update({
      ...dialogue,
      turns: dialogue.turns.map((turn, i) =>
        i === index ? { ...turn, ...patch } : turn,
      ),
    });
  };
  const addTurn = () => {
    if (!dialogue || dialogue.turns.length >= 500) return;
    update({
      ...dialogue,
      turns: [
        ...dialogue.turns,
        {
          position: dialogue.turns.length,
          section: activeSection,
          speaker: "HOST",
          text: "New spoken line",
        },
      ],
    });
  };
  const moveTurn = (index: number, direction: -1 | 1) => {
    if (
      !dialogue ||
      index + direction < 0 ||
      index + direction >= dialogue.turns.length
    )
      return;
    const turns = [...dialogue.turns];
    [turns[index], turns[index + direction]] = [
      turns[index + direction],
      turns[index],
    ];
    update({ ...dialogue, turns: renumber(turns) });
  };
  const deleteTurn = (index: number) => {
    if (!dialogue || dialogue.turns.length <= 2) return;
    update({
      ...dialogue,
      turns: renumber(dialogue.turns.filter((_, i) => i !== index)),
    });
  };
  const valid =
    dialogue &&
    dialogue.title.trim().length > 0 &&
    dialogue.turns.length >= 2 &&
    dialogue.turns.every(
      (turn) => turn.text.trim().length >= 3 && turn.text.length <= 1500,
    ) &&
    new Set(dialogue.turns.map((turn) => turn.speaker)).size === 2;
  if (!s.project)
    return (
      <div className="page empty-state">
        <BookOpenText size={34} />
        <h2>Choose a project to write</h2>
        <p>Your script studio opens with a project.</p>
        <button
          className="button primary"
          onClick={() => s.navigate("projects", null)}
        >
          Browse projects
        </button>
      </div>
    );
  return (
    <div className="page script-page">
      <div className="page-intro compact">
        <div>
          <div className="eyebrow">SCRIPT STUDIO · {s.project.title}</div>
          <h1>Shape the conversation</h1>
          <p>Write each line the way you want it spoken.</p>
        </div>
        <div className="header-actions">
          <button
            className="button secondary"
            onClick={() => s.navigate("setup")}
          >
            <ArrowLeft size={17} /> Episode details
          </button>
          <button
            className="button primary"
            disabled={!s.dirty || !valid || s.busy}
            onClick={() => void s.saveRevision()}
          >
            <Save size={17} /> Save revision
          </button>
        </div>
      </div>
      {s.activeJob && s.activeJob.kind !== "render" && (
        <div className="job-banner">
          <AudioLines size={18} />
          <span>
            Generating locally · {displayStatus(s.activeJob.stage)} ·{" "}
            {Math.round(s.activeJob.progress)}%
          </span>
          <button onClick={() => s.navigate("queue")}>
            View queue <ArrowRight size={15} />
          </button>
        </div>
      )}
      {!dialogue ? (
        <div className="empty-state">
          <BookOpenText size={34} />
          <h2>No script yet</h2>
          <p>
            Generate a draft with your local language model. You can edit every
            turn before approving it.
          </p>
          <button
            className="button primary"
            disabled={s.busy || !s.ready?.model_ready}
            onClick={() => void s.generateScript()}
          >
            Generate script
          </button>
          {!s.ready?.model_ready && (
            <button className="text-link" onClick={() => s.navigate("models")}>
              Check local model
            </button>
          )}
        </div>
      ) : (
        <div className="script-layout">
          <aside className="panel outline-panel">
            <div className="eyebrow">THE STORY ARC</div>
            <h2>Outline</h2>
            <label className="field">
              Script title
              <input
                value={dialogue.title}
                maxLength={150}
                onChange={(event) =>
                  update({ ...dialogue, title: event.target.value })
                }
              />
            </label>
            <div className="outline-list">
              {dialogue.outline.map((section, index) => (
                <button
                  key={index}
                  aria-label={`Section ${index + 1}: ${section}`}
                  className={index === activeSection ? "active" : ""}
                  onClick={() => setActiveSection(index)}
                >
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <span>{section}</span>
                </button>
              ))}
            </div>
            <p className="helper-text">
              Select a section to focus the dialogue.
            </p>
          </aside>
          <section className="panel dialogue-panel">
            <div className="dialogue-heading">
              <div>
                <span className="eyebrow">CURRENT DRAFT</span>
                <h2>Dialogue</h2>
              </div>
              <span className="revision-pill">
                {s.latestRevision?.status === "approved" ? (
                  <Check size={15} />
                ) : (
                  <Clock3 size={15} />
                )}
                {s.latestRevision?.status || "Draft"}
                {s.dirty ? " · Unsaved" : ""}
              </span>
            </div>
            <div className="dialogue-list">
              {dialogue.turns.map((turn, index) => (
                <div
                  className={`turn-card ${turn.speaker.toLowerCase()} ${turn.section === activeSection ? "in-section" : ""}`}
                  key={`${index}-${turn.speaker}`}
                >
                  <div className="turn-head">
                    <span className="speaker-chip">
                      <span className="speaker-dot" />
                      {turn.speaker === "HOST"
                        ? s.project?.config.speakers[0]?.name
                        : s.project?.config.speakers[1]?.name}
                    </span>
                    <span className="turn-number">#{index + 1}</span>
                    <div className="turn-tools">
                      <button
                        aria-label={`Move turn ${index + 1} up`}
                        disabled={index === 0}
                        onClick={() => moveTurn(index, -1)}
                      >
                        <ArrowUp size={15} />
                      </button>
                      <button
                        aria-label={`Move turn ${index + 1} down`}
                        disabled={index === dialogue.turns.length - 1}
                        onClick={() => moveTurn(index, 1)}
                      >
                        <ArrowDown size={15} />
                      </button>
                      <button
                        aria-label={`Delete turn ${index + 1}`}
                        disabled={dialogue.turns.length <= 2}
                        onClick={() => deleteTurn(index)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                  <textarea
                    aria-label={`Turn ${index + 1} spoken text`}
                    value={turn.text}
                    maxLength={1500}
                    rows={Math.max(2, Math.ceil(turn.text.length / 80))}
                    onChange={(event) =>
                      updateTurn(index, { text: event.target.value })
                    }
                  />
                  <div className="turn-foot">
                    <label>
                      Speaker{" "}
                      <select
                        value={turn.speaker}
                        onChange={(event) =>
                          updateTurn(index, {
                            speaker: event.target.value as Turn["speaker"],
                          })
                        }
                      >
                        <option value="HOST">Host</option>
                        <option value="GUEST">Guest</option>
                      </select>
                    </label>
                    <label>
                      Section{" "}
                      <select
                        value={turn.section}
                        onChange={(event) =>
                          updateTurn(index, {
                            section: Number(event.target.value),
                          })
                        }
                      >
                        {dialogue.outline.map((section, i) => (
                          <option key={i} value={i}>
                            {i + 1}. {section}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              ))}
            </div>
            <button
              className="button add-turn"
              onClick={addTurn}
              disabled={dialogue.turns.length >= 500}
            >
              <CirclePlus size={17} /> Add a line
            </button>
          </section>
          <aside className="script-inspector">
            <div className="panel">
              <span className="eyebrow">REVIEW</span>
              <h2>Ready to record?</h2>
              <p>
                Save your changes, then approve the current revision to unlock
                audio rendering.
              </p>
              <div className="inspector-row">
                <span>Turns</span>
                <strong>{dialogue.turns.length}</strong>
              </div>
              <div className="inspector-row">
                <span>Sections</span>
                <strong>{dialogue.outline.length}</strong>
              </div>
              <button
                className="button primary full-button"
                onClick={() => void s.approveRevision()}
                disabled={
                  s.busy ||
                  s.dirty ||
                  !s.latestRevision ||
                  s.latestRevision.status === "approved"
                }
              >
                <Check size={17} /> Approve script
              </button>
              <button
                className="text-link full-button"
                onClick={() => s.navigate("audio")}
              >
                Open voice & audio studio <ArrowRight size={15} />
              </button>
            </div>
            <div className="panel">
              <span className="eyebrow">REFINE WITH OLLAMA</span>
              <h3>Regenerate a section</h3>
              <p>The local model will draft a new revision for this section.</p>
              <label className="field">
                Instruction
                <textarea
                  rows={3}
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                  placeholder="Make this opening more curious..."
                />
              </label>
              <button
                className="button secondary full-button"
                disabled={s.busy || !instruction.trim() || s.dirty}
                onClick={() => {
                  void s.refineSection(activeSection, instruction);
                  setInstruction("");
                }}
              >
                <RotateCcw size={16} /> Refine section {activeSection + 1}
              </button>
            </div>
            <div className="panel">
              <button
                className="history-toggle"
                onClick={() => setShowHistory(!showHistory)}
              >
                Revision history <span>{showHistory ? "−" : "+"}</span>
              </button>
              {showHistory &&
                s.revisions.map((revision) => (
                  <button
                    className="history-item"
                    key={revision.id}
                    onClick={() => {
                      if (
                        !s.dirty ||
                        window.confirm(
                          "Replace unsaved edits with this revision?",
                        )
                      )
                        s.setDialogue(structuredClone(revision.dialogue));
                    }}
                  >
                    <span>
                      {new Date(revision.created_at).toLocaleString()}
                    </span>
                    <small>{revision.status}</small>
                  </button>
                ))}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export function QueuePage({ s }: { s: StudioController }) {
  const jobs = s.queueJobs;
  return (
    <div className="page">
      <div className="page-intro">
        <div>
          <div className="eyebrow">PRODUCTION DESK</div>
          <h1>Render queue</h1>
          <p>Follow every local writing and audio job from start to finish.</p>
        </div>
      </div>
      {jobs.length ? (
        <div className="queue-layout">
          <div className="queue-list">
            {jobs.map((job) => {
              const project = s.projects.find(
                (item) => item.id === job.project_id,
              );
              return (
                <article className="panel queue-card" key={job.id}>
                  <div className={`queue-icon ${job.kind}`}>
                    <AudioLines size={23} />
                  </div>
                  <div className="queue-content">
                    <div className="queue-top">
                      <div>
                        <strong>{project?.title || "Local project"}</strong>
                        <small>
                          {job.kind === "render"
                            ? "Audio render"
                            : job.kind === "outline"
                              ? "Script draft"
                              : "Section refinement"}{" "}
                          · {new Date(job.created_at).toLocaleString()}
                        </small>
                      </div>
                      <span className={`status-badge ${job.status}`}>
                        {displayStatus(job.status)}
                      </span>
                    </div>
                    <div className="queue-progress">
                      <span>{displayStatus(job.stage)}</span>
                      <strong>{Math.round(job.progress)}%</strong>
                    </div>
                    <progress
                      value={job.progress}
                      max={100}
                      aria-label={`${job.kind} progress`}
                    />
                    <div className="queue-actions">
                      <button
                        className="text-link"
                        onClick={() => void s.openJob(job.id)}
                      >
                        Details <ArrowRight size={15} />
                      </button>
                      {isPending(job) && (
                        <button
                          className="text-link"
                          onClick={() => void s.cancelJob(job.id)}
                          disabled={s.busy}
                        >
                          <X size={15} /> Cancel
                        </button>
                      )}
                      {job.status === "failed" && (
                        <button
                          className="text-link"
                          onClick={() => void s.retryJob(job.id)}
                          disabled={s.busy}
                        >
                          <RotateCcw size={15} /> Retry
                        </button>
                      )}
                      {job.kind === "render" && job.status === "completed" && (
                        <button
                          className="text-link"
                          onClick={() => s.navigate("audio", job.project_id)}
                        >
                          <Play size={15} /> Listen
                        </button>
                      )}
                    </div>
                    {job.failure_code && (
                      <p className="failure-message">
                        {job.failure_code.replace(/_/g, " ")}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <aside className="panel queue-detail">
            <span className="eyebrow">JOB DETAILS</span>
            <h2>
              {s.selectedJob
                ? `${s.selectedJob.kind} · ${displayStatus(s.selectedJob.status)}`
                : "Select a job"}
            </h2>
            {s.selectedJob && (
              <>
                <p className="mono-id">{s.selectedJob.id}</p>
                <div className="inspector-row">
                  <span>Stage</span>
                  <strong>{displayStatus(s.selectedJob.stage)}</strong>
                </div>
                <div className="inspector-row">
                  <span>Progress</span>
                  <strong>{Math.round(s.selectedJob.progress)}%</strong>
                </div>
                {s.selectedJob.failure_code && (
                  <p className="failure-message">
                    {s.selectedJob.failure_code.replace(/_/g, " ")}
                  </p>
                )}
                <h3>Activity</h3>
                {s.selectedJob.events?.length ? (
                  <ol className="event-list">
                    {s.selectedJob.events.map((event) => (
                      <li key={event.id}>
                        <span>{event.message_code.replace(/_/g, " ")}</span>
                        <small>
                          {new Date(event.created_at).toLocaleTimeString()}
                        </small>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p>No activity details available yet.</p>
                )}
              </>
            )}
          </aside>
        </div>
      ) : (
        <div className="empty-state">
          <AudioLines size={34} />
          <h2>Your queue is clear</h2>
          <p>
            Script and audio jobs will appear here when you start a generation.
          </p>
          <button
            className="button primary"
            onClick={() => s.navigate("projects", null)}
          >
            Open projects
          </button>
        </div>
      )}
    </div>
  );
}

export function AudioPage({ s }: { s: StudioController }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const previewRef = useRef<HTMLAudioElement>(null);
  const previewUrl = useRef<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(1);
  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );
  const playPreview = (blob: Blob) => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = URL.createObjectURL(blob);
    if (previewRef.current) {
      previewRef.current.src = previewUrl.current;
      void previewRef.current.play();
    }
  };
  const readyToRender =
    s.latestRevision?.status === "approved" &&
    !s.dirty &&
    s.review?.reviewed &&
    s.ready?.speech &&
    s.ready?.ffmpeg &&
    s.ready?.worker &&
    Boolean(s.hostVoice && s.guestVoice);
  const timeline = s.manifest?.timeline || [];
  const timelineDuration =
    timeline[timeline.length - 1]?.end_ms || duration * 1000;
  const currentTurn = timeline.findIndex(
    (turn) => time * 1000 >= turn.start_ms && time * 1000 < turn.end_ms,
  );
  if (!s.project)
    return (
      <div className="page empty-state">
        <Headphones size={34} />
        <h2>Choose an episode to listen</h2>
        <button
          className="button primary"
          onClick={() => s.navigate("projects", null)}
        >
          Browse projects
        </button>
      </div>
    );
  return (
    <div className="page audio-page">
      <div className="page-intro compact">
        <div>
          <div className="eyebrow">THE FINISHING ROOM · {s.project.title}</div>
          <h1>Voices & audio</h1>
          <p>Choose local voices, render, listen, and export.</p>
        </div>
        <button
          className="button secondary"
          onClick={() => s.navigate("script")}
        >
          <BookOpenText size={17} /> Review script
        </button>
      </div>
      <div className="audio-layout">
        <div className="audio-main">
          <section className="panel voice-panel">
            <div className="panel-title-row">
              <div>
                <span className="eyebrow">01 · CASTING</span>
                <h2>Choose your voices</h2>
              </div>
              <span className="small-note">KittenTTS · English</span>
            </div>
            <p>Voice samples are generated on your computer by VoiceStudio.</p>
            <audio ref={previewRef} aria-label="Voice preview" />
            <div className="voice-grid">
              {(["HOST", "GUEST"] as const).map((key, index) => (
                <div
                  className={`voice-card speaker-${key.toLowerCase()}`}
                  key={key}
                >
                  <div className="speaker-label">
                    <span className="speaker-dot" />{" "}
                    {key === "HOST" ? "Host" : "Guest"} ·{" "}
                    {s.project?.config.speakers[index].name}
                  </div>
                  <label className="field">
                    Voice
                    <select
                      value={key === "HOST" ? s.hostVoice : s.guestVoice}
                      onChange={(event) =>
                        key === "HOST"
                          ? s.setHostVoice(event.target.value)
                          : s.setGuestVoice(event.target.value)
                      }
                    >
                      <option value="">Select a voice</option>
                      {s.voices.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="small-note">
                    {s.voices
                      .find(
                        (voice) =>
                          voice.id ===
                          (key === "HOST" ? s.hostVoice : s.guestVoice),
                      )
                      ?.languages.join(", ") ||
                      "English voices from the installed engine"}
                  </span>
                  <button
                    className="button secondary"
                    disabled={
                      !s.review?.reviewed ||
                      !(key === "HOST" ? s.hostVoice : s.guestVoice) ||
                      s.busy
                    }
                    onClick={() =>
                      void s.previewVoice(
                        key === "HOST" ? s.hostVoice : s.guestVoice,
                        playPreview,
                      )
                    }
                  >
                    <Play size={15} /> Preview voice
                  </button>
                </div>
              ))}
            </div>
            <div className="render-controls">
              <label className="field">
                Pause between turns{" "}
                <span className="small-note">milliseconds</span>
                <input
                  type="number"
                  min={0}
                  max={2000}
                  value={s.pauseMs}
                  onChange={(event) => s.setPauseMs(Number(event.target.value))}
                />
              </label>
              <button
                className="button primary"
                disabled={
                  !readyToRender ||
                  s.busy ||
                  !Number.isFinite(s.pauseMs) ||
                  s.pauseMs < 0 ||
                  s.pauseMs > 2000
                }
                onClick={() => void s.render()}
              >
                <AudioLines size={18} /> Render local audio
              </button>
            </div>
            {!s.latestRevision && (
              <p className="helper-text">
                Generate and approve a script first.
              </p>
            )}
            {s.latestRevision?.status !== "approved" && s.latestRevision && (
              <p className="helper-text">
                Approve the current script revision before rendering.
              </p>
            )}
            {s.dirty && (
              <p className="helper-text">
                Save and approve your script edits before rendering.
              </p>
            )}
            {s.ready &&
              (!s.ready.worker || !s.ready.speech || !s.ready.ffmpeg) && (
                <p className="helper-text">
                  The local worker, VoiceStudio, and FFmpeg must be running.{" "}
                  <button
                    className="text-link"
                    onClick={() => s.navigate("settings")}
                  >
                    Check readiness
                  </button>
                </p>
              )}
            {!s.review?.reviewed && (
              <p className="helper-text">
                The installed speech checkpoint needs personal use review.{" "}
                <button
                  className="text-link"
                  onClick={() => s.navigate("models")}
                >
                  Review model
                </button>
              </p>
            )}
          </section>
          <section className="panel playback-panel">
            <div className="panel-title-row">
              <div>
                <span className="eyebrow">02 · LISTEN</span>
                <h2>{s.latestRender ? "Your latest recording" : "Playback"}</h2>
              </div>
              {s.latestRender && (
                <span className="status-badge completed">
                  <Check size={14} /> Render complete
                </span>
              )}
            </div>
            {s.audioAsset && s.projectId ? (
              <>
                <audio
                  ref={audioRef}
                  src={localApi.artifactUrl(s.projectId, s.audioAsset.id)}
                  onLoadedMetadata={(event) =>
                    setDuration(event.currentTarget.duration)
                  }
                  onTimeUpdate={(event) =>
                    setTime(event.currentTarget.currentTime)
                  }
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onEnded={() => setPlaying(false)}
                  preload="metadata"
                />
                <div className="audio-visual" aria-label="Audio timeline">
                  {timeline.length && timelineDuration ? (
                    timeline.map((turn, i) => (
                      <button
                        key={i}
                        className={`timeline-segment ${turn.speaker.toLowerCase()} ${i === currentTurn ? "current" : ""}`}
                        style={{
                          left: `${(turn.start_ms / timelineDuration) * 100}%`,
                          width: `${Math.max(0.1, ((turn.end_ms - turn.start_ms) / timelineDuration) * 100)}%`,
                        }}
                        title={`${turn.speaker} · ${formatTime(turn.start_ms / 1000)}`}
                        onClick={() => {
                          if (audioRef.current)
                            audioRef.current.currentTime = turn.start_ms / 1000;
                        }}
                        aria-label={`Seek to ${turn.speaker} at ${formatTime(turn.start_ms / 1000)}`}
                      />
                    ))
                  ) : (
                    <div className="timeline-empty">
                      Audio is ready. Turn timing is unavailable for this
                      render.
                    </div>
                  )}
                </div>
                <div className="transport">
                  <span>{formatTime(time)}</span>
                  <input
                    aria-label="Seek audio"
                    type="range"
                    min={0}
                    max={duration || 1}
                    value={Math.min(time, duration || 1)}
                    step={0.1}
                    onChange={(event) => {
                      if (audioRef.current)
                        audioRef.current.currentTime = Number(
                          event.target.value,
                        );
                    }}
                  />
                  <span>{formatTime(duration)}</span>
                </div>
                <div className="transport-actions">
                  <button
                    className="transport-play"
                    aria-label={playing ? "Pause audio" : "Play audio"}
                    onClick={() => {
                      if (!audioRef.current) return;
                      if (playing) audioRef.current.pause();
                      else void audioRef.current.play();
                    }}
                  >
                    {playing ? (
                      <Pause size={23} fill="currentColor" />
                    ) : (
                      <Play size={23} fill="currentColor" />
                    )}
                  </button>
                  <label>
                    <Volume2 size={18} />
                    <input
                      aria-label="Volume"
                      type="range"
                      min={0}
                      max={100}
                      step={0.05}
                      value={volume}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        setVolume(value);
                        if (audioRef.current) audioRef.current.volume = value;
                      }}
                    />
                  </label>
                  <label>
                    Speed{" "}
                    <select
                      aria-label="Playback speed"
                      value={speed}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        setSpeed(value);
                        if (audioRef.current)
                          audioRef.current.playbackRate = value;
                      }}
                    >
                      <option value={0.75}>0.75×</option>
                      <option value={1}>1×</option>
                      <option value={1.25}>1.25×</option>
                      <option value={1.5}>1.5×</option>
                      <option value={2}>2×</option>
                    </select>
                  </label>
                </div>
                <p className="helper-text">
                  The timeline shows actual speaker segments. Waveform data is
                  not available.
                </p>
              </>
            ) : (
              <div className="empty-player">
                <Headphones size={36} />
                <p>
                  {s.activeJob?.kind === "render"
                    ? `Rendering locally · ${Math.round(s.activeJob.progress)}%`
                    : "Your completed audio will appear here."}
                </p>
                {s.activeJob?.kind === "render" && (
                  <button
                    className="text-link"
                    onClick={() => s.navigate("queue")}
                  >
                    View render queue <ArrowRight size={15} />
                  </button>
                )}
              </div>
            )}
          </section>
          {s.latestRender?.artifacts?.length && s.projectId && (
            <section className="panel export-panel">
              <span className="eyebrow">03 · TAKE IT WITH YOU</span>
              <h2>Export files</h2>
              <div className="export-grid">
                {s.latestRender.artifacts
                  .filter((asset) =>
                    ["mp3", "wav", "transcript", "manifest"].includes(
                      asset.kind,
                    ),
                  )
                  .map((asset) => (
                    <a
                      className="export-item"
                      key={asset.id}
                      href={localApi.artifactUrl(s.projectId!, asset.id)}
                      download
                    >
                      <Download size={20} />
                      <span>
                        <strong>{asset.kind.toUpperCase()}</strong>
                        <small>
                          {asset.kind === "mp3" || asset.kind === "wav"
                            ? "Audio file"
                            : asset.kind === "transcript"
                              ? "Script transcript"
                              : "Production manifest"}
                          {asset.size_bytes != null &&
                            ` · ${(asset.size_bytes / 1024 / 1024).toFixed(2)} MB`}
                        </small>
                      </span>
                      <ArrowRight size={16} />
                    </a>
                  ))}
              </div>
              {s.manifest && (
                <div className="export-provenance">
                  <div>
                    <span>Duration</span>
                    <strong>{formatTime(timelineDuration / 1000)}</strong>
                  </div>
                  <div>
                    <span>Script revision</span>
                    <code>{s.manifest.revision_id || "Unknown"}</code>
                  </div>
                  <div>
                    <span>Writing model</span>
                    <strong>{s.manifest.llm_model || "Unknown"}</strong>
                  </div>
                  <div>
                    <span>Speech checkpoint</span>
                    <code>{s.manifest.checkpoint_sha256 || "Unknown"}</code>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
        <aside className="audio-aside">
          <div className="panel">
            <span className="eyebrow">PRODUCTION STATUS</span>
            <h3>{s.project.title}</h3>
            <div className="inspector-row">
              <span>Script</span>
              <strong>{s.latestRevision?.status || "Not generated"}</strong>
            </div>
            <div className="inspector-row">
              <span>Speech model</span>
              <strong>{s.ready?.speech ? "Available" : "Unavailable"}</strong>
            </div>
            <div className="inspector-row">
              <span>Model review</span>
              <strong>{s.review?.reviewed ? "Recorded" : "Required"}</strong>
            </div>
            <div className="inspector-row">
              <span>Latest render</span>
              <strong>
                {s.latestRender
                  ? "Completed"
                  : s.activeJob?.kind === "render"
                    ? displayStatus(s.activeJob.status)
                    : "None"}
              </strong>
            </div>
          </div>
          {s.latestRender && s.manifest && (
            <div className="panel">
              <span className="eyebrow">TRANSCRIPT</span>
              <h3>Follow along</h3>
              <div className="transcript-list">
                {s.revisions
                  .find((rev) => rev.id === s.manifest?.revision_id)
                  ?.dialogue.turns.map((turn, i) => (
                    <button
                      className={i === currentTurn ? "current" : ""}
                      key={i}
                      onClick={() => {
                        if (audioRef.current && timeline[i])
                          audioRef.current.currentTime =
                            timeline[i].start_ms / 1000;
                      }}
                    >
                      <span>
                        {turn.speaker === "HOST"
                          ? s.manifest?.project_config?.speakers[0].name ||
                            "Host"
                          : s.manifest?.project_config?.speakers[1].name ||
                            "Guest"}
                      </span>
                      <p>{turn.text}</p>
                    </button>
                  )) || (
                  <p>Transcript for this render is available as an export.</p>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
