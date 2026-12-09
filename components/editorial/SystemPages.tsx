import { useState } from "react";
import {
  ArrowRight,
  Box,
  Check,
  AlertCircle as CircleAlert,
  Cpu,
  Database,
  HardDrive,
  Headphones,
  RefreshCw,
  Server,
  ShieldCheck,
  Volume2,
} from "lucide-react";
import type { StudioController } from "./useStudio";

function Status({
  ok,
  trueLabel = "Ready",
  falseLabel = "Needs attention",
}: {
  ok?: boolean;
  trueLabel?: string;
  falseLabel?: string;
}) {
  return (
    <span
      className={`status-badge ${ok === undefined ? "checking" : ok ? "completed" : "degraded"}`}
    >
      {ok === undefined ? (
        <RefreshCw size={14} />
      ) : ok ? (
        <Check size={14} />
      ) : (
        <CircleAlert size={14} />
      )}
      {ok === undefined ? "Checking" : ok ? trueLabel : falseLabel}
    </span>
  );
}

export function ModelsPage({ s }: { s: StudioController }) {
  const [acknowledged, setAcknowledged] = useState(false);
  const llm = s.models.find((model) => model.provider === "ollama");
  const speech = s.models.find((model) => model.provider === "voicestudio");
  return (
    <div className="page">
      <div className="page-intro">
        <div>
          <div className="eyebrow">YOUR LOCAL TOOLKIT</div>
          <h1>Local models</h1>
          <p>
            Writing and voice generation run through services on this computer.
          </p>
        </div>
        <button
          className="button secondary"
          onClick={() => void s.refreshGlobal()}
        >
          <RefreshCw size={16} /> Refresh status
        </button>
      </div>
      <div className="model-grid">
        <section className="panel model-card">
          <div className="model-icon">
            <Cpu size={27} />
          </div>
          <div className="eyebrow">SCRIPT GENERATION</div>
          <h2>{llm?.id || "Configured Ollama model"}</h2>
          <p>
            Ollama drafts structured, two speaker podcast scripts using the
            model installed on this computer.
          </p>
          <div className="model-facts">
            <div>
              <span>Provider</span>
              <strong>Ollama · local</strong>
            </div>
            <div>
              <span>Availability</span>
              <Status
                ok={llm?.available}
                trueLabel="Installed"
                falseLabel="Unavailable"
              />
            </div>
            <div>
              <span>Size</span>
              <strong>
                {llm?.size_bytes
                  ? `${(llm.size_bytes / 1024 ** 3).toFixed(1)} GB`
                  : "Unknown"}
              </strong>
            </div>
            <div>
              <span>Quantization</span>
              <strong>{llm?.quantization || "Unknown"}</strong>
            </div>
            <div>
              <span>Model digest</span>
              <code>{llm?.digest || "Unavailable"}</code>
            </div>
          </div>
          {!llm?.available && (
            <p className="model-help">
              Start Ollama and install the configured model. Then refresh this
              page.
            </p>
          )}
        </section>
        <section className="panel model-card">
          <div className="model-icon sage">
            <Volume2 size={27} />
          </div>
          <div className="eyebrow">VOICE GENERATION</div>
          <h2>KittenTTS Mini 0.8</h2>
          <p>
            VoiceStudio serves English speech from a local checkpoint. Voices
            appear when the service is running.
          </p>
          <div className="model-facts">
            <div>
              <span>Provider</span>
              <strong>VoiceStudio · local</strong>
            </div>
            <div>
              <span>Availability</span>
              <Status
                ok={speech?.available}
                trueLabel="Installed"
                falseLabel="Unavailable"
              />
            </div>
            <div>
              <span>Voice presets</span>
              <strong>{s.voices.length} available</strong>
            </div>
            <div>
              <span>Checkpoint digest</span>
              <code>{s.review?.checkpoint_sha256 || "Unavailable"}</code>
            </div>
            <div>
              <span>Personal use review</span>
              <Status
                ok={s.review?.reviewed}
                trueLabel="Recorded"
                falseLabel="Required"
              />
            </div>
          </div>
          {!s.review?.reviewed && s.review?.checkpoint_sha256 && (
            <div className="review-box">
              <h3>Review before using speech</h3>
              <p>
                Inspect VoiceStudio’s AGPL license and the installed KittenTTS
                checkpoint terms for your personal use. VoxGen records the exact
                checkpoint digest you reviewed.
              </p>
              <div className="review-links">
                <a
                  href="https://voicestudio.sh/license"
                  target="_blank"
                  rel="noreferrer"
                >
                  VoiceStudio license
                </a>
                <a
                  href="https://huggingface.co/KittenML/kitten-tts-mini-0.8"
                  target="_blank"
                  rel="noreferrer"
                >
                  KittenTTS model terms
                </a>
              </div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                />{" "}
                I reviewed both for my personal use
              </label>
              <button
                className="button primary"
                disabled={!acknowledged || s.busy}
                onClick={() => void s.recordReview()}
              >
                <ShieldCheck size={17} /> Record review
              </button>
            </div>
          )}
        </section>
      </div>
      <div className="model-note">
        <Headphones size={20} />
        <span>
          VoxGen uses these local endpoints for generation. It does not send
          your script to hosted inference.
        </span>
      </div>
    </div>
  );
}

export function SettingsPage({ s }: { s: StudioController }) {
  const checks = [
    {
      name: "Ollama",
      detail: "Local script inference",
      ok: s.ready?.ollama,
      icon: Cpu,
    },
    {
      name: "Configured model",
      detail:
        s.models.find((model) => model.provider === "ollama")?.id ||
        "Writing model",
      ok: s.ready?.model_ready,
      icon: Box,
    },
    {
      name: "VoiceStudio",
      detail: "Local speech endpoint",
      ok: s.ready?.speech,
      icon: Volume2,
    },
    {
      name: "FFmpeg",
      detail: "Audio assembly and export",
      ok: s.ready?.ffmpeg,
      icon: Headphones,
    },
    {
      name: "Job worker",
      detail: "Processes local generation jobs",
      ok: s.ready?.worker,
      icon: Server,
    },
    {
      name: "Speech review",
      detail: "Installed checkpoint and personal use",
      ok: s.ready?.speech_terms_reviewed && s.ready?.speech_checkpoint_recorded,
      icon: ShieldCheck,
    },
  ];
  return (
    <div className="page">
      <div className="page-intro">
        <div>
          <div className="eyebrow">YOUR WORKSPACE</div>
          <h1>Settings & readiness</h1>
          <p>A clear view of the services behind your local studio.</p>
        </div>
        <button
          className="button secondary"
          onClick={() => void s.refreshGlobal()}
        >
          <RefreshCw size={16} /> Check again
        </button>
      </div>
      <div
        className={`readiness-summary ${s.ready?.status === "ready" ? "healthy" : "needs-attention"}`}
      >
        <div className="readiness-icon">
          {s.ready?.status === "ready" ? (
            <Check size={30} />
          ) : (
            <CircleAlert size={30} />
          )}
        </div>
        <div>
          <span className="eyebrow">LOCAL READINESS</span>
          <h2>
            {!s.ready
              ? "Checking local services"
              : s.ready.status === "ready"
                ? "Ready to create"
                : "Some services need attention"}
          </h2>
          <p>
            {!s.ready
              ? "Checking local Ollama, speech, worker, and audio services."
              : s.ready.status === "ready"
                ? "Writing, speech, processing, and the job worker are available."
                : "Review the checks below. The app will enable generation when its dependencies are available."}
          </p>
        </div>
      </div>
      <div className="settings-layout">
        <section className="panel">
          <div className="panel-title-row">
            <div>
              <span className="eyebrow">DIAGNOSTICS</span>
              <h2>Local services</h2>
            </div>
          </div>
          <div className="service-list">
            {checks.map((check) => (
              <div className="service-row" key={check.name}>
                <span className="service-icon">
                  <check.icon size={20} />
                </span>
                <span className="service-copy">
                  <strong>{check.name}</strong>
                  <small>{check.detail}</small>
                </span>
                <Status ok={check.ok} />
              </div>
            ))}
          </div>
          {s.ready && s.ready.status !== "ready" && (
            <div className="readiness-help">
              <h3>Next steps</h3>
              <ul>
                {!s.ready.ollama && <li>Start Ollama on this computer.</li>}
                {s.ready.ollama && !s.ready.model_ready && (
                  <li>
                    Install the configured Ollama model shown in Local models.
                  </li>
                )}
                {!s.ready.speech && (
                  <li>Start VoiceStudio and install the KittenTTS engine.</li>
                )}
                {!s.ready.ffmpeg && (
                  <li>Install FFmpeg and ffprobe, then restart VoxGen.</li>
                )}
                {!s.ready.worker && (
                  <li>
                    Restart the local VoxGen development stack to launch the job
                    worker.
                  </li>
                )}
                {(!s.ready.speech_terms_reviewed ||
                  !s.ready.speech_checkpoint_recorded) && (
                  <li>
                    Review the installed speech checkpoint in Local models.
                  </li>
                )}
                {s.ready.disk_free_bytes < 1_000_000_000 && (
                  <li>Free at least 1 GB of local disk space.</li>
                )}
              </ul>
            </div>
          )}
        </section>
        <aside className="settings-aside">
          <div className="panel">
            <span className="eyebrow">STORAGE</span>
            <h3>On this computer</h3>
            <p>
              Projects, revisions, jobs, and exports are stored in VoxGen’s
              local data directory.
            </p>
            <div className="disk-line">
              <HardDrive size={20} />
              <strong>
                {s.ready?.disk_free_bytes == null
                  ? "Unknown"
                  : `${(s.ready.disk_free_bytes / 1024 ** 3).toFixed(1)} GB free`}
              </strong>
            </div>
          </div>
          <div className="panel">
            <span className="eyebrow">PRIVACY</span>
            <h3>Your work stays yours</h3>
            <p>
              VoxGen connects to loopback services for inference and keeps
              project data locally.
            </p>
            <div className="disk-line">
              <Database size={20} />
              <strong>Local workspace</strong>
            </div>
          </div>
          <button
            className="button secondary full-button"
            onClick={() => s.navigate("models")}
          >
            View models & license review <ArrowRight size={16} />
          </button>
        </aside>
      </div>
    </div>
  );
}
