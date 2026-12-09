import { useCallback, useEffect, useRef, useState } from "react";
import {
  localApi,
  type Dialogue,
  type Job,
  type ModelRecord,
  type Project,
  type ProjectInput,
  type Ready,
  type Revision,
  type SpeechReview,
  type Voice,
} from "../../lib/localApi";

export type StudioPage = "home" | "projects" | "new" | "setup" | "script" | "queue" | "audio" | "models" | "settings";
export type TimelineTurn = { start_ms: number; end_ms: number; speaker: "HOST" | "GUEST"; start_sample?: number; end_sample?: number };
export type RenderManifest = { timeline: TimelineTurn[]; revision_id?: string; project_config?: ProjectInput; llm_model?: string; llm_digest?: string; speech_model?: string; checkpoint_sha256?: string; voices?: Record<string, string> };

export const initialProject = (): ProjectInput => ({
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
});

const pages: StudioPage[] = ["home", "projects", "new", "setup", "script", "queue", "audio", "models", "settings"];
function locationState(): { page: StudioPage; projectId: string | null } {
  if (typeof window === "undefined") return { page: "home", projectId: null };
  if (typeof window === "undefined") return { page: "home", projectId: null };
  const params = new URLSearchParams(window.location.search);
  const projectId = params.get("project");
  const raw = params.get("page");
  const page = pages.includes(raw as StudioPage) ? raw as StudioPage : projectId ? "audio" : "home";
  return { page, projectId };
}
export const isPending = (job: Job) => ["queued", "running", "retry_wait", "cancelling"].includes(job.status);
export const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const message = (cause: unknown) => cause instanceof Error ? cause.message : "The local request failed.";

export function useStudio() {
  const initial = useRef(locationState());
  const [page, setPage] = useState<StudioPage>(initial.current.page);
  const [projectId, setProjectId] = useState<string | null>(initial.current.projectId);
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [form, setForm] = useState<ProjectInput>(initialProject);
  const [ready, setReady] = useState<Ready | null>(null);
  const [models, setModels] = useState<ModelRecord[]>([]);
  const [review, setReview] = useState<SpeechReview | null>(null);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [queueJobs, setQueueJobs] = useState<Job[]>([]);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [manifest, setManifest] = useState<RenderManifest | null>(null);
  const [hostVoice, setHostVoice] = useState("");
  const [guestVoice, setGuestVoice] = useState("");
  const [pauseMs, setPauseMs] = useState(250);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editorRevisionRef = useRef<string | null>(null);

  const refreshGlobal = useCallback(async () => {
    const [all, health, catalog, speechReview] = await Promise.all([
      localApi.projects(), localApi.ready(), localApi.models(), localApi.speechReview(),
    ]);
    setProjects(all);
    setReady(health);
    setModels(catalog);
    setReview(speechReview);
    if (health.speech) setVoices(await localApi.voices().catch(() => []));
    else setVoices([]);
  }, []);

  const refreshProject = useCallback(async (id: string, preserveEditor = false) => {
    const [item, revs, jobList] = await Promise.all([
      localApi.project(id), localApi.revisions(id), localApi.jobs(id),
    ]);
    const latestRender = jobList.find(job => job.kind === "render" && job.status === "completed");
    const detailIds = [...new Set([jobList[0]?.id, latestRender?.id].filter((value): value is string => Boolean(value)))];
    const details = await Promise.all(detailIds.map(id => localApi.job(id)));
    const enriched = jobList.map(job => details.find(detail => detail.id === job.id) ?? job);
    setProject(item);
    setRevisions(revs);
    setJobs(enriched);
    setSelectedJob(current => current ? enriched.find(job => job.id === current.id) ?? current : enriched[0] ?? null);
    if (!preserveEditor) setForm(item.config);
    if (!preserveEditor || editorRevisionRef.current !== (revs[0]?.id ?? null)) {
      setDialogue(revs[0] ? structuredClone(revs[0].dialogue) : null);
      editorRevisionRef.current = revs[0]?.id ?? null;
    }
    const recentRender = enriched.find(job => job.kind === "render" && job.status === "completed");
    const config = recentRender?.config;
    if (!preserveEditor && config) {
      setHostVoice(String(config.host_voice_id ?? item.config.speakers[0]?.voice_id ?? ""));
      setGuestVoice(String(config.guest_voice_id ?? item.config.speakers[1]?.voice_id ?? ""));
      setPauseMs(Number(config.pause_ms ?? 250));
    } else if (!preserveEditor) {
      setHostVoice(item.config.speakers[0]?.voice_id ?? "");
      setGuestVoice(item.config.speakers[1]?.voice_id ?? "");
    }
  }, []);

  const refreshQueue = useCallback(async (allProjects: Project[]) => {
    const lists = await Promise.all(allProjects.map(item => localApi.jobs(item.id).catch(() => [])));
    setQueueJobs(lists.flat().sort((a, b) => b.created_at.localeCompare(a.created_at)));
  }, []);

  useEffect(() => {
    void refreshGlobal().catch(cause => setError(message(cause)));
    if (initial.current.projectId) void refreshProject(initial.current.projectId).catch(cause => setError(message(cause)));
    const onPopState = () => {
      const next = locationState();
      setPage(next.page);
      setProjectId(next.projectId);
      if (next.projectId) void refreshProject(next.projectId).catch(cause => setError(message(cause)));
      else { setProject(null); setDialogue(null); setJobs([]); }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [refreshGlobal, refreshProject]);

  useEffect(() => {
    if (page === "queue") void refreshQueue(projects).catch(cause => setError(message(cause)));
  }, [page, projects, refreshQueue]);

  useEffect(() => {
    if (page !== "queue" || !queueJobs.some(isPending)) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshQueue(projects).catch(cause => setError(message(cause)));
    }, 1800);
    return () => window.clearInterval(timer);
  }, [page, projects, queueJobs, refreshQueue]);

  useEffect(() => {
    if (!projectId || !jobs.some(isPending)) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshProject(projectId, true).catch(cause => setError(message(cause)));
    }, 1800);
    return () => window.clearInterval(timer);
  }, [jobs, projectId, refreshProject]);

  const latestRender = jobs.find(job => job.kind === "render" && job.status === "completed");
  const audioAsset = latestRender?.artifacts?.find(asset => asset.kind === "wav");
  const manifestAsset = latestRender?.artifacts?.find(asset => asset.kind === "manifest");
  useEffect(() => {
    if (!projectId || !manifestAsset) { setManifest(null); return; }
    const controller = new AbortController();
    fetch(localApi.artifactUrl(projectId, manifestAsset.id), { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error("Could not load the audio timeline"); return response.json(); })
      .then(data => setManifest(data as RenderManifest))
      .catch(cause => { if (cause.name !== "AbortError") setManifest(null); });
    return () => controller.abort();
  }, [projectId, manifestAsset?.id]);

  const navigate = useCallback((next: StudioPage, id?: string | null) => {
    const target = id === undefined ? projectId : id;
    const params = new URLSearchParams();
    params.set("page", next);
    if (target) params.set("project", target);
    window.history.pushState({}, "", `?${params}`);
    setPage(next);
    if (id !== undefined && target !== projectId) {
      setProjectId(target);
      if (target) void refreshProject(target).catch(cause => setError(message(cause)));
      else { setProject(null); setDialogue(null); setJobs([]); setSelectedJob(null); setManifest(null); editorRevisionRef.current = null; }
    }
    if (next === "new") setForm(initialProject());
  }, [projectId, refreshProject]);

  const run = useCallback(async (task: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await task(); }
    catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }, []);

  const createProject = (generate = false) => run(async () => {
    const created = await localApi.createProject(form);
    setProjectId(created.id);
    setProject(created);
    await refreshGlobal();
    await refreshProject(created.id);
    navigate(generate ? "script" : "setup", created.id);
    if (generate) { await localApi.outline(created.id); await refreshProject(created.id, true); }
  });
  const saveProject = () => run(async () => {
    if (!project) return;
    await localApi.updateProject(project.id, form);
    await refreshProject(project.id);
    await refreshGlobal();
  });
  const generateScript = () => run(async () => {
    if (!project) return;
    await localApi.updateProject(project.id, form);
    await localApi.outline(project.id);
    await refreshProject(project.id);
    navigate("script", project.id);
  });
  const saveRevision = () => run(async () => {
    if (!project || !dialogue) return;
    const latest = revisions[0];
    await localApi.createRevision(project.id, {
      parent_id: latest?.id ?? null,
      expected_parent_hash: latest?.script_hash ?? null,
      dialogue,
    });
    await refreshProject(project.id);
  });
  const approveRevision = () => run(async () => {
    if (!project || !revisions[0]) return;
    await localApi.approve(project.id, revisions[0].id, revisions[0].script_hash);
    await refreshProject(project.id);
    navigate("audio", project.id);
  });
  const refineSection = (section: number, instruction: string) => run(async () => {
    if (!project || !revisions[0]) return;
    await localApi.refine(project.id, revisions[0].id, section, instruction, revisions[0].script_hash);
    await refreshProject(project.id, true);
  });
  const render = () => run(async () => {
    if (!project || !revisions[0]) return;
    await localApi.render(project.id, {
      revision_id: revisions[0].id,
      host_voice_id: hostVoice,
      guest_voice_id: guestVoice,
      pause_ms: pauseMs,
    });
    await refreshProject(project.id, true);
    navigate("queue", project.id);
  });
  const cancelJob = (id: string) => run(async () => { await localApi.cancel(id); if (projectId) await refreshProject(projectId, true); await refreshQueue(projects); });
  const retryJob = (id: string) => run(async () => { await localApi.retry(id); if (projectId) await refreshProject(projectId, true); await refreshQueue(projects); });
  const openJob = (id: string) => run(async () => { setSelectedJob(await localApi.job(id)); });
  const recordReview = () => run(async () => {
    if (!review?.checkpoint_sha256) return;
    await localApi.recordSpeechReview(review.checkpoint_sha256);
    await refreshGlobal();
  });
  const deleteProject = (id: string) => run(async () => { await localApi.deleteProject(id); navigate("projects", null); await refreshGlobal(); });
  const previewVoice = (voiceId: string, onAudio: (blob: Blob) => void) => run(async () => {
    onAudio(await localApi.previewVoice(voiceId, "Hello, this is a local VoxGen voice preview."));
  });

  const latestRevision = revisions[0] ?? null;
  const dirty = Boolean(dialogue && latestRevision && JSON.stringify(dialogue) !== JSON.stringify(latestRevision.dialogue));
  const activeJob = jobs.find(isPending) ?? null;
  return {
    page, navigate, projectId, projects, project, form, setForm, ready, models, review, voices,
    revisions, latestRevision, dialogue, setDialogue, dirty, jobs, queueJobs, selectedJob,
    latestRender, audioAsset, manifest, hostVoice, setHostVoice, guestVoice, setGuestVoice,
    pauseMs, setPauseMs, busy, error, setError, activeJob, refreshGlobal, refreshProject,
    createProject, saveProject, generateScript, saveRevision, approveRevision, refineSection,
    render, cancelJob, retryJob, openJob, recordReview, deleteProject, previewVoice,
  };
}

export type StudioController = ReturnType<typeof useStudio>;
