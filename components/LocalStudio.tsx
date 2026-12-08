import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  FolderOpen,
  Headphones,
  LayoutDashboard,
  Mic2,
  Radio,
  Sparkles,
} from "lucide-react";
import {
  localApi,
  type Dialogue,
  type Job,
  type Project,
  type ProjectInput,
  type Ready,
  type Revision,
  type SpeechReview,
  type Voice,
} from "../lib/localApi";

const defaultProject: ProjectInput = {
  title: "",
  topic: "",
  audience: "General audience",
  tone: "Conversational",
  duration_target_s: 180,
  language: "en",
  speakers: [
    { key: "HOST", name: "Alex", persona: "Curious interviewer" },
    { key: "GUEST", name: "Morgan", persona: "Practical expert" },
  ],
};

function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function Input({
  label,
  value,
  onChange,
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
}) {
  return (
    <label className="clay-label">
      {label}
      {multiline ? (
        <textarea
          className="clay-input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={3}
        />
      ) : (
        <input
          className="clay-input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </label>
  );
}

function Button({
  children,
  onClick,
  disabled = false,
  secondary = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`clay-button ${secondary ? "clay-button-secondary" : "clay-button-primary"}`}
    >
      {children}
    </button>
  );
}

export function LocalStudio() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [form, setForm] = useState<ProjectInput>(defaultProject);
  const [ready, setReady] = useState<Ready | null>(null);
  const [speechReview, setSpeechReview] = useState<SpeechReview | null>(null);
  const [reviewAcknowledged, setReviewAcknowledged] = useState(false);
  const [view, setView] = useState<"setup" | "script" | "audio">("setup");
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [activeJob, setActiveJob] = useState<Job | null>(null);
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [hostVoice, setHostVoice] = useState("");
  const [guestVoice, setGuestVoice] = useState("");
  const [pauseMs, setPauseMs] = useState(250);
  const [refineSection, setRefineSection] = useState(0);
  const [refineInstruction, setRefineInstruction] = useState("");
  const [currentTurn, setCurrentTurn] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (id?: string) => {
    try {
      const [all, health, review] = await Promise.all([
        localApi.projects(),
        localApi.ready(),
        localApi.speechReview(),
      ]);
      setProjects(all);
      setReady(health);
      setSpeechReview(review);
      if (id) {
        const [item, revs, jobList] = await Promise.all([
          localApi.project(id),
          localApi.revisions(id),
          localApi.jobs(id),
        ]);
        const latestFinishedRender = jobList.find(
          (job) => job.kind === "render" && job.status === "completed",
        );
        const details = await Promise.all(
          [jobList[0], latestFinishedRender]
            .filter((job): job is Job => Boolean(job))
            .map((job) => localApi.job(job.id)),
        );
        const detailedJobs = jobList.map(
          (job) => details.find((detail) => detail.id === job.id) ?? job,
        );
        setProject(item);
        setForm(item.config);
        setRevisions(revs);
        setJobs(detailedJobs);
        setActiveJob(detailedJobs[0] ?? null);
        setDialogue(revs[0]?.dialogue ?? null);
      }
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Local API unavailable. Start the backend and worker.",
      );
    }
  }, []);

  useEffect(() => {
    const id =
      new URLSearchParams(window.location.search).get("project") ?? undefined;
    if (id) setView("audio");
    void refresh(id);
  }, [refresh]);

  useEffect(() => {
    if (
      !activeJob ||
      !["queued", "running", "retry_wait", "cancelling"].includes(
        activeJob.status,
      )
    )
      return;
    const timer = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const next = await localApi.job(activeJob.id);
        setActiveJob(next);
        if (
          !["queued", "running", "retry_wait", "cancelling"].includes(
            next.status,
          ) &&
          project
        )
          await refresh(project.id);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Job polling failed");
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [activeJob, project, refresh]);

  useEffect(() => {
    if (ready?.speech)
      localApi
        .voices()
        .then(setVoices)
        .catch(() => setVoices([]));
  }, [ready?.speech]);

  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };
  const select = (id: string) => {
    window.history.pushState({}, "", `?project=${id}`);
    setView("setup");
    void refresh(id);
  };
  const selectedRevision = revisions[0];
  const latestRender = jobs.find(
    (job) => job.kind === "render" && job.status === "completed",
  );
  const audio =
    latestRender?.artifacts?.find((asset) => asset.kind === "wav") ??
    activeJob?.artifacts?.find((asset) => asset.kind === "wav");
  const manifest =
    latestRender?.artifacts?.find((asset) => asset.kind === "manifest") ??
    activeJob?.artifacts?.find((asset) => asset.kind === "manifest");
  const [timeline, setTimeline] = useState<
    { start_ms: number; end_ms: number; speaker: string }[]
  >([]);
  const renderedSeconds = Math.round(
    (timeline[timeline.length - 1]?.end_ms ?? 0) / 1000,
  );
  useEffect(() => {
    if (!manifest || !project) {
      setTimeline([]);
      return;
    }
    fetch(localApi.artifactUrl(project.id, manifest.id))
      .then((response) => response.json())
      .then((data) => setTimeline(data.timeline ?? []))
      .catch(() => setTimeline([]));
  }, [manifest?.id, project?.id]);

  const goProjects = () => {
    window.history.pushState({}, "", window.location.pathname);
    setProject(null);
    setDialogue(null);
    setJobs([]);
    setActiveJob(null);
    setRevisions([]);
    void refresh();
  };
  return (
    <div className="clay-shell">
      <aside className="clay-sidebar" aria-label="Studio navigation">
        <div className="clay-brand">
          <span className="clay-brand-mark">
            <Headphones size={25} />
          </span>
          <span>
            VoxGen<span className="clay-brand-dot">.</span>
            <small>LOCAL STUDIO</small>
          </span>
        </div>
        <p className="clay-nav-caption">WORKSPACE</p>
        <nav className="clay-nav">
          <button
            type="button"
            className={!project ? "active" : ""}
            aria-current={!project ? "page" : undefined}
            onClick={goProjects}
          >
            <LayoutDashboard size={19} /> Overview
          </button>
          {project && (
            <>
              <button
                type="button"
                className={view === "setup" ? "active" : ""}
                aria-current={view === "setup" ? "page" : undefined}
                onClick={() => setView("setup")}
              >
                <FolderOpen size={19} /> Project setup
              </button>
              <button
                type="button"
                className={view === "script" ? "active" : ""}
                aria-current={view === "script" ? "page" : undefined}
                onClick={() => setView("script")}
              >
                <BookOpen size={19} /> Script studio
              </button>
              <button
                type="button"
                className={view === "audio" ? "active" : ""}
                aria-current={view === "audio" ? "page" : undefined}
                onClick={() => setView("audio")}
              >
                <Mic2 size={19} /> Voice &amp; export
              </button>
            </>
          )}
        </nav>
        <div className="clay-sidebar-bottom">
          <Radio size={17} />
          <span>
            Private by design
            <br />
            <strong>Runs on this computer</strong>
          </span>
        </div>
      </aside>
      <main className="clay-content">
        <header className="clay-topbar">
          <div>
            <p className="clay-eyebrow">YOUR CREATIVE WORKSPACE</p>
            <h1>
              {project ? project.title : "Make something worth listening to."}
            </h1>
            <p className="clay-subtitle">
              {project
                ? project.topic
                : "From a first idea to a finished local podcast."}
            </p>
          </div>
          <span className="clay-local-pill">
            <span className="clay-status-dot" /> Local mode
          </span>
        </header>
        {!project && (
          <div className="clay-hero">
            <span className="clay-hero-icon">
              <Sparkles size={26} />
            </span>
            <div>
              <p>YOUR STORY STARTS HERE</p>
              <h2>Give your idea a voice.</h2>
              <span>
                Plan the conversation, shape every line, and render with open
                models on your own machine.
              </span>
            </div>
          </div>
        )}
        {error && (
          <div role="alert" className="clay-alert">
            {error}
          </div>
        )}
        <section
          aria-label="Local service readiness"
          className="clay-status-panel"
        >
          <div className="clay-section-heading">
            <div>
              <p className="clay-eyebrow">SYSTEM CHECK</p>
              <h2>
                Studio is{" "}
                {ready?.status === "ready" ? "ready" : "getting ready"}
              </h2>
            </div>
            <Button secondary onClick={() => void refresh(project?.id)}>
              Refresh status
            </Button>
          </div>
          <div className="clay-status-grid">
            <div>
              <span
                className={
                  ready?.model_ready ? "clay-indicator ok" : "clay-indicator"
                }
              />
              <strong>Script model</strong>
              <small>
                {ready?.model_ready
                  ? "Qwen 4B · ready"
                  : "Ollama model missing"}
              </small>
            </div>
            <div>
              <span
                className={
                  ready?.speech ? "clay-indicator ok" : "clay-indicator"
                }
              />
              <strong>Voice engine</strong>
              <small>
                {ready?.speech ? "VoiceStudio · ready" : "VoiceStudio missing"}
              </small>
            </div>
            <div>
              <span
                className={
                  ready?.ffmpeg ? "clay-indicator ok" : "clay-indicator"
                }
              />
              <strong>Audio tools</strong>
              <small>
                {ready?.ffmpeg ? "FFmpeg · ready" : "FFmpeg missing"}
              </small>
            </div>
            <div>
              <span
                className={
                  ready?.speech_terms_reviewed
                    ? "clay-indicator ok"
                    : "clay-indicator attention"
                }
              />
              <strong>Voice review</strong>
              <small>
                {ready?.speech_terms_reviewed
                  ? "Recorded"
                  : "Action needed before render"}
              </small>
            </div>
          </div>
          {activeJob &&
            ["queued", "running", "retry_wait", "cancelling"].includes(
              activeJob.status,
            ) && (
              <div className="clay-running" aria-live="polite">
                <strong>
                  {activeJob.kind === "render"
                    ? "Creating your audio"
                    : "Writing your script"}
                </strong>
                <span>
                  {activeJob.stage} · {activeJob.progress}%
                </span>
                <progress
                  aria-label="Current job progress"
                  max="100"
                  value={activeJob.progress}
                />
              </div>
            )}
        </section>
        {!project ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-white/15 bg-white/10 p-5">
              <h2 className="mb-4 text-xl font-semibold">Recent projects</h2>
              {projects.length === 0 ? (
                <p className="text-indigo-200">
                  No projects yet. Create one to begin.
                </p>
              ) : (
                <ul className="space-y-2">
                  {projects.map((item) => (
                    <li key={item.id}>
                      <button
                        className="w-full rounded-lg border border-white/10 bg-slate-900 p-3 text-left hover:border-cyan-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
                        onClick={() => select(item.id)}
                      >
                        <strong>{item.title}</strong>
                        <span className="block text-sm text-indigo-200">
                          {item.topic}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="space-y-4 rounded-xl border border-white/15 bg-white/10 p-5">
              <h2 className="text-xl font-semibold">New project</h2>
              <Input
                label="Title"
                value={form.title}
                onChange={(title) => setForm({ ...form, title })}
              />
              <Input
                label="Topic"
                value={form.topic}
                onChange={(topic) => setForm({ ...form, topic })}
                multiline
              />
              <Input
                label="Audience"
                value={form.audience}
                onChange={(audience) => setForm({ ...form, audience })}
              />
              <Input
                label="Tone"
                value={form.tone}
                onChange={(tone) => setForm({ ...form, tone })}
              />
              <label className="block text-sm">
                Target minutes
                <input
                  type="number"
                  min="1"
                  max="30"
                  value={Math.round(form.duration_target_s / 60)}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      duration_target_s: Number(event.target.value) * 60,
                    })
                  }
                  className="mt-1 w-full rounded-lg bg-slate-900 p-3"
                />
              </label>
              <Button
                disabled={busy || !form.title.trim() || !form.topic.trim()}
                onClick={() =>
                  void act(async () => {
                    const created = await localApi.createProject(form);
                    select(created.id);
                  })
                }
              >
                Create project
              </Button>
            </section>
          </div>
        ) : (
          <div className="space-y-6">
            {view === "setup" && (
              <section className="rounded-xl border border-white/15 bg-white/10 p-5">
                <div className="mb-4 flex justify-between gap-2">
                  <div>
                    <p className="clay-eyebrow">01 / SET THE STAGE</p>
                    <h2>Project setup</h2>
                    <p className="clay-muted">
                      Tell the studio what the conversation should feel like.
                    </p>
                  </div>
                  <Button
                    secondary
                    onClick={() => {
                      if (
                        window.confirm(
                          "Soft-delete this project? Its local files remain available for recovery.",
                        )
                      )
                        void act(async () => {
                          await localApi.deleteProject(project.id);
                          setProject(null);
                          window.history.pushState(
                            {},
                            "",
                            window.location.pathname,
                          );
                          await refresh();
                        });
                    }}
                  >
                    Delete project
                  </Button>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <Input
                    label="Title"
                    value={form.title}
                    onChange={(title) => setForm({ ...form, title })}
                  />
                  <Input
                    label="Topic"
                    value={form.topic}
                    onChange={(topic) => setForm({ ...form, topic })}
                  />
                  <Input
                    label="Host name"
                    value={form.speakers[0].name}
                    onChange={(name) =>
                      setForm({
                        ...form,
                        speakers: [
                          { ...form.speakers[0], name },
                          form.speakers[1],
                        ],
                      })
                    }
                  />
                  <Input
                    label="Host persona"
                    value={form.speakers[0].persona}
                    onChange={(persona) =>
                      setForm({
                        ...form,
                        speakers: [
                          { ...form.speakers[0], persona },
                          form.speakers[1],
                        ],
                      })
                    }
                  />
                  <Input
                    label="Guest name"
                    value={form.speakers[1].name}
                    onChange={(name) =>
                      setForm({
                        ...form,
                        speakers: [
                          form.speakers[0],
                          { ...form.speakers[1], name },
                        ],
                      })
                    }
                  />
                  <Input
                    label="Guest persona"
                    value={form.speakers[1].persona}
                    onChange={(persona) =>
                      setForm({
                        ...form,
                        speakers: [
                          form.speakers[0],
                          { ...form.speakers[1], persona },
                        ],
                      })
                    }
                  />
                </div>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button
                    secondary
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await localApi.updateProject(project.id, form);
                        await refresh(project.id);
                      })
                    }
                  >
                    Save setup
                  </Button>
                  <Button
                    disabled={busy || !ready?.model_ready}
                    onClick={() =>
                      void act(async () => {
                        await localApi.updateProject(project.id, form);
                        const job = await localApi.outline(project.id);
                        setActiveJob(job);
                        setView("script");
                      })
                    }
                  >
                    Generate outline and dialogue
                  </Button>
                </div>
              </section>
            )}
            {view === "script" && (
              <>
                <section className="rounded-xl border border-white/15 bg-white/10 p-5">
                  <div className="clay-section-heading">
                    <div>
                      <p className="clay-eyebrow">02 / SHAPE THE STORY</p>
                      <h2>Outline and script</h2>
                    </div>
                    <span className="clay-step-tag">
                      {dialogue?.turns.length ?? 0} TURNS
                    </span>
                  </div>
                  {revisions.length > 0 && (
                    <p className="mb-3 text-sm text-indigo-200">
                      Revision {selectedRevision.id.slice(0, 8)} ·{" "}
                      {selectedRevision.status} · {revisions.length} saved
                      version(s)
                    </p>
                  )}
                  {dialogue ? (
                    <>
                      <div
                        className="clay-section-tabs"
                        role="group"
                        aria-label="Script sections"
                      >
                        {dialogue.outline.map((section, index) => (
                          <button
                            type="button"
                            className={refineSection === index ? "active" : ""}
                            aria-pressed={refineSection === index}
                            key={index}
                            onClick={() => setRefineSection(index)}
                            title={section}
                          >
                            Section {index + 1}
                          </button>
                        ))}
                      </div>
                      <p className="clay-section-summary">
                        {dialogue.outline[refineSection]}
                      </p>
                      <div className="space-y-4">
                        {dialogue.turns
                          .map((turn, index) => ({ turn, index }))
                          .filter(({ turn }) => turn.section === refineSection)
                          .map(({ turn, index }) => (
                            <div
                              key={index}
                              className={`clay-turn ${currentTurn === index ? "is-current" : ""}`}
                            >
                              <label className="block text-sm font-bold text-cyan-200">
                                {turn.speaker} · turn {index + 1}
                                <textarea
                                  aria-label={`Turn ${index + 1} text`}
                                  value={turn.text}
                                  rows={2}
                                  onChange={(event) =>
                                    setDialogue({
                                      ...dialogue,
                                      turns: dialogue.turns.map((item, i) =>
                                        i === index
                                          ? {
                                              ...item,
                                              text: event.target.value,
                                            }
                                          : item,
                                      ),
                                    })
                                  }
                                  className="mt-1 w-full rounded bg-slate-950 p-2 font-normal text-white"
                                />
                              </label>
                            </div>
                          ))}
                      </div>
                      {selectedRevision &&
                        JSON.stringify(dialogue) !==
                          JSON.stringify(selectedRevision.dialogue) && (
                          <p className="clay-inline-note">
                            You have unsaved edits. Save a new revision before
                            approving or rendering.
                          </p>
                        )}
                      <div className="mt-4 flex flex-wrap gap-3">
                        <Button
                          secondary
                          disabled={busy}
                          onClick={() =>
                            void act(async () => {
                              const revision = await localApi.createRevision(
                                project.id,
                                {
                                  parent_id: selectedRevision?.id ?? null,
                                  expected_parent_hash:
                                    selectedRevision?.script_hash ?? null,
                                  dialogue,
                                },
                              );
                              await refresh(project.id);
                              setDialogue(revision.dialogue);
                            })
                          }
                        >
                          Save new revision
                        </Button>
                        <Button
                          disabled={
                            busy ||
                            !selectedRevision ||
                            JSON.stringify(dialogue) !==
                              JSON.stringify(selectedRevision.dialogue) ||
                            selectedRevision.status === "approved"
                          }
                          onClick={() =>
                            void act(async () => {
                              await localApi.approve(
                                project.id,
                                selectedRevision.id,
                                selectedRevision.script_hash,
                              );
                              await refresh(project.id);
                              setView("audio");
                            })
                          }
                        >
                          Approve reviewed revision
                        </Button>
                      </div>
                    </>
                  ) : (
                    <p className="text-indigo-200">
                      Generate a local outline, then review every turn before
                      audio synthesis.
                    </p>
                  )}
                </section>
                {selectedRevision && (
                  <section className="rounded-xl border border-white/15 bg-white/10 p-5">
                    <h2 className="mb-3 text-xl font-semibold">
                      Regenerate a section
                    </h2>
                    <label className="block text-sm">
                      Section
                      <select
                        value={refineSection}
                        onChange={(event) =>
                          setRefineSection(Number(event.target.value))
                        }
                        className="mt-1 w-full rounded bg-slate-900 p-3"
                      >
                        {selectedRevision.dialogue.outline.map(
                          (name, index) => (
                            <option key={index} value={index}>
                              {name}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                    <div className="mt-3">
                      <Input
                        label="Revision instruction"
                        value={refineInstruction}
                        onChange={setRefineInstruction}
                      />
                    </div>
                    <div className="mt-3">
                      <Button
                        disabled={
                          busy ||
                          !ready?.model_ready ||
                          refineInstruction.trim().length < 3 ||
                          JSON.stringify(dialogue) !==
                            JSON.stringify(selectedRevision.dialogue)
                        }
                        onClick={() =>
                          void act(async () => {
                            const job = await localApi.refine(
                              project.id,
                              selectedRevision.id,
                              refineSection,
                              refineInstruction,
                              selectedRevision.script_hash,
                            );
                            setActiveJob(job);
                          })
                        }
                      >
                        Regenerate selected section locally
                      </Button>
                    </div>
                  </section>
                )}
              </>
            )}
            {view === "audio" && (
              <>
                {!speechReview?.reviewed && (
                  <section
                    className="clay-review-card"
                    aria-label="Voice model review"
                  >
                    <span className="clay-step-tag">ONE-TIME SETUP</span>
                    <h2>Review the voice model</h2>
                    <p>
                      VoxGen found the local KittenTTS checkpoint. Before making
                      a full podcast, review the{" "}
                      <a
                        href="https://voicestudio.sh/license"
                        target="_blank"
                        rel="noreferrer"
                      >
                        VoiceStudio license
                      </a>{" "}
                      and{" "}
                      <a
                        href="https://huggingface.co/KittenML/kitten-tts-mini-0.8"
                        target="_blank"
                        rel="noreferrer"
                      >
                        KittenTTS model card
                      </a>{" "}
                      for personal use. This acknowledgement records your
                      review; it does not grant any rights.
                    </p>
                    <p className="clay-digest">
                      Installed checkpoint SHA-256:{" "}
                      <code>
                        {speechReview?.checkpoint_sha256 ??
                          "No checkpoint found. Generate a short sample in VoiceStudio first."}
                      </code>
                    </p>
                    <label className="clay-check">
                      <input
                        type="checkbox"
                        checked={reviewAcknowledged}
                        onChange={(event) =>
                          setReviewAcknowledged(event.target.checked)
                        }
                      />{" "}
                      I reviewed both sources and the selected voices for
                      personal use.
                    </label>
                    <Button
                      disabled={
                        busy ||
                        !reviewAcknowledged ||
                        !speechReview?.checkpoint_sha256
                      }
                      onClick={() =>
                        void act(async () => {
                          await localApi.recordSpeechReview(
                            speechReview!.checkpoint_sha256!,
                          );
                          setReviewAcknowledged(false);
                          await refresh(project.id);
                        })
                      }
                    >
                      Record my review
                    </Button>
                  </section>
                )}
                <section className="rounded-xl border border-white/15 bg-white/10 p-5">
                  <div className="clay-section-heading">
                    <div>
                      <p className="clay-eyebrow">FINAL STEP</p>
                      <h2>Render studio</h2>
                    </div>
                    <span className="clay-step-tag">
                      {selectedRevision?.status === "approved"
                        ? "SCRIPT APPROVED"
                        : "APPROVE SCRIPT FIRST"}
                    </span>
                  </div>
                  <p className="clay-muted">
                    Choose two English voices and make your podcast entirely on
                    this computer.
                  </p>
                  <div className="grid gap-4 md:grid-cols-3">
                    <label className="text-sm">
                      Host voice
                      <select
                        value={hostVoice}
                        onChange={(event) => setHostVoice(event.target.value)}
                        className="mt-1 w-full rounded bg-slate-900 p-3"
                      >
                        <option value="">Select voice</option>
                        {voices.map((voice) => (
                          <option key={voice.id} value={voice.id}>
                            {voice.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      Guest voice
                      <select
                        value={guestVoice}
                        onChange={(event) => setGuestVoice(event.target.value)}
                        className="mt-1 w-full rounded bg-slate-900 p-3"
                      >
                        <option value="">Select voice</option>
                        {voices.map((voice) => (
                          <option key={voice.id} value={voice.id}>
                            {voice.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      Pause (ms)
                      <input
                        type="number"
                        min="0"
                        max="2000"
                        value={pauseMs}
                        onChange={(event) =>
                          setPauseMs(Number(event.target.value))
                        }
                        className="mt-1 w-full rounded bg-slate-900 p-3"
                      />
                    </label>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Button
                      disabled={
                        busy ||
                        selectedRevision?.status !== "approved" ||
                        !hostVoice ||
                        !guestVoice ||
                        !ready?.speech ||
                        !ready?.ffmpeg ||
                        !ready?.speech_terms_reviewed ||
                        !ready?.speech_checkpoint_recorded
                      }
                      onClick={() =>
                        void act(async () => {
                          const job = await localApi.render(project.id, {
                            revision_id: selectedRevision.id,
                            host_voice_id: hostVoice,
                            guest_voice_id: guestVoice,
                            pause_ms: pauseMs,
                          });
                          setActiveJob(job);
                        })
                      }
                    >
                      Render local audio
                    </Button>
                    {!ready?.speech_terms_reviewed && (
                      <p className="clay-inline-note">
                        Complete the voice review above to unlock rendering.
                      </p>
                    )}
                    {activeJob &&
                      ["queued", "running"].includes(activeJob.status) && (
                        <Button
                          secondary
                          onClick={() =>
                            void act(async () => {
                              setActiveJob(await localApi.cancel(activeJob.id));
                            })
                          }
                        >
                          Cancel job
                        </Button>
                      )}
                    {activeJob &&
                      ["failed", "cancelled", "interrupted"].includes(
                        activeJob.status,
                      ) && (
                        <Button
                          secondary
                          onClick={() =>
                            void act(async () => {
                              setActiveJob(await localApi.retry(activeJob.id));
                            })
                          }
                        >
                          Retry job
                        </Button>
                      )}
                  </div>
                  {activeJob && (
                    <div aria-live="polite" className="mt-4">
                      <p>
                        Job {activeJob.kind}: {activeJob.status} ·{" "}
                        {activeJob.stage} · {activeJob.progress}%{" "}
                        {activeJob.failure_code &&
                          `· ${activeJob.failure_code}`}
                      </p>
                      <progress
                        aria-label="Render job progress"
                        max="100"
                        value={activeJob.progress}
                        className="mt-2 w-full"
                      />
                    </div>
                  )}
                </section>
                {audio && (
                  <section className="rounded-xl border border-white/15 bg-white/10 p-5">
                    <h2 className="mb-3 text-xl font-semibold">
                      Playback and export
                    </h2>
                    <audio
                      controls
                      className="w-full"
                      src={localApi.artifactUrl(project.id, audio.id)}
                      onTimeUpdate={(event) => {
                        const ms = event.currentTarget.currentTime * 1000;
                        setCurrentTurn(
                          timeline.findIndex(
                            (item) => ms >= item.start_ms && ms < item.end_ms,
                          ),
                        );
                      }}
                    >
                      <track kind="captions" />
                    </audio>
                    {renderedSeconds > 0 && (
                      <p className="clay-duration">
                        Rendered {formatDuration(renderedSeconds)} · target{" "}
                        {formatDuration(project.config.duration_target_s)}
                        {Math.abs(
                          renderedSeconds - project.config.duration_target_s,
                        ) >
                          project.config.duration_target_s * 0.2 &&
                          ". Refine the script if you need a closer runtime."}
                      </p>
                    )}
                    <p aria-live="polite" className="mt-2 text-cyan-200">
                      {currentTurn !== null && currentTurn >= 0
                        ? `Speaking: ${timeline[currentTurn]?.speaker}`
                        : "Playback paused or between turns"}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-3">
                      {(
                        latestRender?.artifacts ??
                        activeJob?.artifacts ??
                        []
                      ).map((asset) => (
                        <a
                          className="rounded-lg border border-cyan-400 px-3 py-2 text-cyan-100 hover:bg-cyan-900/30"
                          key={asset.id}
                          href={localApi.artifactUrl(project.id, asset.id)}
                          download
                        >
                          {asset.kind.toUpperCase()}
                        </a>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
