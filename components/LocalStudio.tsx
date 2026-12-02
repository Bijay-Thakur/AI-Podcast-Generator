import { useCallback, useEffect, useState } from "react";
import {
  localApi,
  type Dialogue,
  type Job,
  type Project,
  type ProjectInput,
  type Ready,
  type Revision,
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
    <label className="block text-sm font-medium text-indigo-100">
      {label}
      {multiline ? (
        <textarea
          className="mt-1 w-full rounded-lg border border-white/20 bg-slate-900 p-3 text-white"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={3}
        />
      ) : (
        <input
          className="mt-1 w-full rounded-lg border border-white/20 bg-slate-900 p-3 text-white"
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
      className={`rounded-lg px-4 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${secondary ? "border border-white/30 bg-white/10 hover:bg-white/20" : "bg-gradient-to-r from-fuchsia-600 to-cyan-600 hover:from-fuchsia-500 hover:to-cyan-500"}`}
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
      const [all, health] = await Promise.all([
        localApi.projects(),
        localApi.ready(),
      ]);
      setProjects(all);
      setReady(health);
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

  return (
    <main className="mx-auto max-w-6xl p-4 pb-20 text-white sm:p-8">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-bold uppercase tracking-widest text-cyan-300">
            VoxGen Local
          </p>
          <h1 className="text-3xl font-bold sm:text-4xl">Podcast studio</h1>
          <p className="mt-2 text-indigo-200">
            Your scripts and audio stay on this workstation.
          </p>
        </div>
        <Button
          secondary
          onClick={() => {
            window.history.pushState({}, "", window.location.pathname);
            setProject(null);
            setDialogue(null);
            void refresh();
          }}
        >
          Projects
        </Button>
      </header>
      {error && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-red-400 bg-red-950 p-4"
        >
          {error}
        </div>
      )}
      <section
        aria-label="Local service readiness"
        className="mb-6 rounded-xl border border-white/15 bg-white/10 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            Local readiness: {ready?.status ?? "checking"}
          </h2>
          <Button secondary onClick={() => void refresh(project?.id)}>
            Refresh status
          </Button>
        </div>
        <p className="mt-2 text-sm text-indigo-100">
          Ollama {ready?.ollama ? "ready" : "missing"} · Qwen 4B{" "}
          {ready?.model_ready ? "installed" : "missing"} · VoiceStudio{" "}
          {ready?.speech ? "ready" : "missing"} · FFmpeg{" "}
          {ready?.ffmpeg ? "ready" : "missing"} · Speech terms{" "}
          {ready?.speech_terms_reviewed ? "reviewed" : "review required"} · Checkpoint digest{" "}
          {ready?.speech_checkpoint_recorded ? "recorded" : "missing"}
        </p>
        {ready?.status !== "ready" && (
          <p className="mt-2 text-sm text-amber-200">
            Run <code>scripts/doctor.ps1</code>. Install Ollama, Qwen3.5 4B,
            FFmpeg and a reviewed VoiceStudio KittenTTS checkpoint manually. No
            cloud fallback is used.
          </p>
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
          <section className="rounded-xl border border-white/15 bg-white/10 p-5">
            <div className="mb-4 flex justify-between gap-2">
              <h2 className="text-xl font-semibold">{project.title} · Setup</h2>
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
                    speakers: [{ ...form.speakers[0], name }, form.speakers[1]],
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
                    speakers: [form.speakers[0], { ...form.speakers[1], name }],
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
                  })
                }
              >
                Generate outline and dialogue
              </Button>
            </div>
          </section>
          <section className="rounded-xl border border-white/15 bg-white/10 p-5">
            <h2 className="mb-3 text-xl font-semibold">Outline and script</h2>
            {revisions.length > 0 && (
              <p className="mb-3 text-sm text-indigo-200">
                Revision {selectedRevision.id.slice(0, 8)} ·{" "}
                {selectedRevision.status} · {revisions.length} saved version(s)
              </p>
            )}
            {dialogue ? (
              <>
                <ol className="mb-4 list-inside list-decimal text-sm text-indigo-100">
                  {dialogue.outline.map((section, index) => (
                    <li key={index}>{section}</li>
                  ))}
                </ol>
                <div className="space-y-4">
                  {dialogue.turns.map((turn, index) => (
                    <div
                      key={index}
                      className={`rounded-lg border p-3 ${currentTurn === index ? "border-cyan-300 bg-cyan-900/30" : "border-white/15 bg-slate-900/60"}`}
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
                                  ? { ...item, text: event.target.value }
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
                      })
                    }
                  >
                    Approve reviewed revision
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-indigo-200">
                Generate a local outline, then review every turn before audio
                synthesis.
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
                  {selectedRevision.dialogue.outline.map((name, index) => (
                    <option key={index} value={index}>
                      {name}
                    </option>
                  ))}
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
          )}{" "}
          <section className="rounded-xl border border-white/15 bg-white/10 p-5">
            <h2 className="mb-3 text-xl font-semibold">Render studio</h2>
            <p className="mb-3 text-sm text-indigo-200">
              KittenTTS is English only. Voice IDs come from the installed local
              service. Review model terms and record its checkpoint digest
              before rendering.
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
                  onChange={(event) => setPauseMs(Number(event.target.value))}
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
                  !ready?.ffmpeg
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
                  Job {activeJob.kind}: {activeJob.status} · {activeJob.stage} ·{" "}
                  {activeJob.progress}%{" "}
                  {activeJob.failure_code && `· ${activeJob.failure_code}`}
                </p>
                <progress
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
              <p aria-live="polite" className="mt-2 text-cyan-200">
                {currentTurn !== null && currentTurn >= 0
                  ? `Speaking: ${timeline[currentTurn]?.speaker}`
                  : "Playback paused or between turns"}
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                {(latestRender?.artifacts ?? activeJob?.artifacts ?? []).map(
                  (asset) => (
                    <a
                      className="rounded-lg border border-cyan-400 px-3 py-2 text-cyan-100 hover:bg-cyan-900/30"
                      key={asset.id}
                      href={localApi.artifactUrl(project.id, asset.id)}
                      download
                    >
                      {asset.kind.toUpperCase()}
                    </a>
                  ),
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
