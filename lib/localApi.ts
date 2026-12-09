import type { components } from "./generatedApi";

export type Speaker = components["schemas"]["Speaker"];
export type SpeakerKey = Speaker["key"];
export type ProjectInput = components["schemas"]["ProjectInput"] & {
  speakers: Speaker[];
};
export interface Project {
  id: string;
  title: string;
  topic: string;
  config: ProjectInput;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
export type Turn = components["schemas"]["Turn"];
export type Dialogue = components["schemas"]["Dialogue"];
export interface Revision {
  id: string;
  project_id: string;
  parent_id: string | null;
  dialogue: Dialogue;
  script_hash: string;
  status: "draft" | "approved";
  prompt_version: string | null;
  model_id: string | null;
  model_digest: string | null;
  seed: number | null;
  created_at: string;
  approved_at: string | null;
}
export interface Artifact {
  id: string;
  kind: string;
  sha256: string;
  content_type: string;
  frames: number | null;
  size_bytes?: number | null;
}
export interface Job {
  id: string;
  created_at: string;
  project_id: string;
  revision_id: string | null;
  kind: "outline" | "refine" | "render";
  status: string;
  stage: string;
  progress: number;
  failure_code: string | null;
  config: Record<string, unknown>;
  artifacts?: Artifact[];
  events?: {
    id: number;
    event_type: string;
    message_code: string;
    created_at: string;
  }[];
}
export interface Ready {
  status: "ready" | "degraded";
  ollama: boolean;
  speech: boolean;
  ffmpeg: boolean;
  disk_free_bytes: number;
  model_ready: boolean;
  worker: boolean;
  speech_terms_reviewed: boolean;
  speech_checkpoint_recorded: boolean;
}
export interface Voice {
  id: string;
  name: string;
  languages: string[];
  cloning_supported: boolean;
}
export interface SpeechReview {
  model: string;
  checkpoint_sha256: string | null;
  reviewed: boolean;
}
export interface ModelRecord {
  provider: "ollama" | "voicestudio";
  id: string;
  available: boolean;
  usage_allowed: boolean;
  capabilities: string[];
  digest: string | null;
  size_bytes: number | null;
  quantization: string | null;
}

export class LocalApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    method,
    headers:
      method === "GET"
        ? {}
        : { "Content-Type": "application/json", "X-VoxGen-Local": "1" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok)
    throw new LocalApiError(
      payload.error?.code ?? "HTTP_ERROR",
      payload.error?.message ?? `HTTP ${response.status}`,
      response.status,
    );
  return payload as T;
}

async function requestAudio(path: string, body: unknown): Promise<Blob> {
  const response = await fetch(`/api/v1${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-VoxGen-Local": "1" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const payload = await response.json();
    throw new LocalApiError(
      payload.error?.code ?? "HTTP_ERROR",
      payload.error?.message ?? `HTTP ${response.status}`,
      response.status,
    );
  }
  if (!response.headers.get("content-type")?.startsWith("audio/wav"))
    throw new LocalApiError(
      "INVALID_AUDIO",
      "Voice preview did not return WAV audio",
      502,
    );
  return response.blob();
}

export const localApi = {
  ready: () => request<Ready>("/health/ready"),
  speechReview: () => request<SpeechReview>("/speech-review"),
  recordSpeechReview: (digest: string) =>
    request<SpeechReview>("/speech-review", "POST", {
      acknowledged: true,
      intended_use: "personal",
      expected_digest: digest,
    }),
  models: () => request<ModelRecord[]>("/models"),
  previewVoice: (voiceId: string, text: string) =>
    requestAudio("/voice-preview", { voice_id: voiceId, text }),
  voices: () => request<Voice[]>("/voices?model_id=kittentts"),
  projects: () => request<Project[]>("/projects"),
  project: (id: string) => request<Project>(`/projects/${id}`),
  createProject: (value: ProjectInput) =>
    request<Project>("/projects", "POST", value),
  updateProject: (id: string, value: ProjectInput) =>
    request<Project>(`/projects/${id}`, "PATCH", value),
  deleteProject: (id: string) =>
    request<{ status: string }>(`/projects/${id}?confirm=true`, "DELETE"),
  revisions: (id: string) => request<Revision[]>(`/projects/${id}/revisions`),
  createRevision: (
    id: string,
    value: {
      parent_id: string | null;
      expected_parent_hash: string | null;
      dialogue: Dialogue;
    },
  ) => request<Revision>(`/projects/${id}/revisions`, "POST", value),
  approve: (projectId: string, revisionId: string, hash: string) =>
    request<Revision>(
      `/projects/${projectId}/revisions/${revisionId}/approve`,
      "POST",
      { expected_hash: hash },
    ),
  outline: (id: string) =>
    request<Job>(`/projects/${id}/outline-jobs`, "POST", {
      idempotency_key: crypto.randomUUID(),
    }),
  refine: (
    projectId: string,
    revisionId: string,
    section: number,
    instruction: string,
    hash: string,
  ) =>
    request<Job>(
      `/projects/${projectId}/revisions/${revisionId}/refine-jobs`,
      "POST",
      {
        section,
        instruction,
        expected_hash: hash,
        idempotency_key: crypto.randomUUID(),
      },
    ),
  render: (
    id: string,
    value: {
      revision_id: string;
      host_voice_id: string;
      guest_voice_id: string;
      pause_ms: number;
    },
  ) =>
    request<Job>(`/projects/${id}/render-jobs`, "POST", {
      ...value,
      idempotency_key: crypto.randomUUID(),
    }),
  jobs: (id: string) => request<Job[]>(`/projects/${id}/jobs`),
  job: (id: string) => request<Job>(`/jobs/${id}`),
  cancel: (id: string) => request<Job>(`/jobs/${id}/cancel`, "POST"),
  retry: (id: string) => request<Job>(`/jobs/${id}/retry`, "POST"),
  artifactUrl: (projectId: string, artifactId: string) =>
    `/api/v1/projects/${projectId}/artifacts/${artifactId}`,
};
