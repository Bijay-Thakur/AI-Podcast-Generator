import { useMemo, useState } from "react";
import {
  ArrowRight,
  Activity as AudioLines,
  BookOpen as BookOpenText,
  PlusCircle as CirclePlus,
  Clock3,
  UploadCloud as CloudUpload,
  FolderOpen,
  Mic2,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
} from "lucide-react";
import type { ProjectInput } from "../../lib/localApi";
import type { StudioController } from "./useStudio";

const dateLabel = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const durationLabel = (seconds: number) =>
  `${Math.round(seconds / 60)} min target`;

export function HomePage({ s }: { s: StudioController }) {
  const recent = [...s.projects]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 3);
  const steps = [
    {
      title: "Plan",
      copy: "Set your topic, format, and speakers.",
      icon: BookOpenText,
      page: "new" as const,
    },
    {
      title: "Write",
      copy: "Generate and shape each exchange.",
      icon: Pencil,
      page: "script" as const,
    },
    {
      title: "Generate",
      copy: "Render with a reviewed local voice.",
      icon: AudioLines,
      page: "audio" as const,
    },
    {
      title: "Publish",
      copy: "Listen and export your finished audio.",
      icon: CloudUpload,
      page: "audio" as const,
    },
  ];
  return (
    <div className="page home-page">
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">YOUR CREATIVE SPACE · FULLY LOCAL</div>
          <h1>
            Your Podcast
            <br />
            <em>Production Studio</em>
          </h1>
          <p>
            Plan, write, generate, and produce high quality podcasts with open
            models, right on your machine.
          </p>
          <div className="hero-actions">
            <button
              className="button primary"
              onClick={() => s.navigate("new", null)}
            >
              <CirclePlus size={19} /> Create new episode
            </button>
            <button
              className="button secondary"
              onClick={() => s.navigate("projects", null)}
            >
              <FolderOpen size={18} /> Browse projects
            </button>
          </div>
        </div>
        <div className="hero-art">
          <div className="hero-art-halo" />
          <img
            src="/illustrations/editorial-studio.png"
            alt="Clay microphone beside headphones, a plant, and books"
          />
        </div>
      </section>
      <section className="workflow-grid" aria-label="Production steps">
        {steps.map((step, index) => (
          <button
            className="workflow-card"
            key={step.title}
            onClick={() =>
              s.navigate(
                step.page !== "new" && !s.projectId ? "projects" : step.page,
              )
            }
          >
            <span className="workflow-icon">
              <step.icon size={26} strokeWidth={1.6} />
            </span>
            <span>
              <strong>
                {index + 1}. {step.title}
              </strong>
              <small>{step.copy}</small>
            </span>
            <ArrowRight size={17} className="workflow-arrow" />
          </button>
        ))}
      </section>
      <section className="section-block">
        <div className="section-heading">
          <div>
            <div className="eyebrow">PICK UP WHERE YOU LEFT OFF</div>
            <h2>Recent projects</h2>
          </div>
          <button
            className="text-link"
            onClick={() => s.navigate("projects", null)}
          >
            View all <ArrowRight size={17} />
          </button>
        </div>
        {recent.length ? (
          <div className="recent-grid">
            {recent.map((project, i) => (
              <button
                className="recent-card"
                key={project.id}
                onClick={() => s.navigate("script", project.id)}
              >
                <span className={`project-icon tone-${i % 3}`}>
                  <Mic2 size={22} />
                </span>
                <span>
                  <strong>{project.title}</strong>
                  <small>
                    {dateLabel(project.updated_at)} ·{" "}
                    {durationLabel(project.config.duration_target_s)}
                  </small>
                </span>
                <ArrowRight size={17} />
              </button>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <Mic2 size={30} />
            <h3>Your first episode starts here</h3>
            <p>
              Create a project to plan your conversation and generate a script.
            </p>
            <button
              className="button primary"
              onClick={() => s.navigate("new", null)}
            >
              Create an episode
            </button>
          </div>
        )}
      </section>
      <div className="home-note">
        <span
          className={`status-dot ${s.ready?.status === "ready" ? "good" : "warn"}`}
        />
        {s.ready?.status === "ready"
          ? "Your local writing and audio services are ready."
          : "Check model and audio readiness before generating."}
        <button onClick={() => s.navigate("settings")}>
          View readiness <ArrowRight size={15} />
        </button>
      </div>
    </div>
  );
}

export function ProjectsPage({ s }: { s: StudioController }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("recent");
  const [menu, setMenu] = useState<string | null>(null);
  const items = useMemo(
    () =>
      s.projects
        .filter((project) =>
          `${project.title} ${project.topic}`
            .toLowerCase()
            .includes(query.toLowerCase()),
        )
        .sort((a, b) =>
          sort === "name"
            ? a.title.localeCompare(b.title)
            : sort === "oldest"
              ? a.updated_at.localeCompare(b.updated_at)
              : b.updated_at.localeCompare(a.updated_at),
        ),
    [s.projects, query, sort],
  );
  return (
    <div className="page">
      <div className="page-intro">
        <div>
          <div className="eyebrow">YOUR LIBRARY</div>
          <h1>Projects</h1>
          <p>Every idea, draft, and finished episode in one place.</p>
        </div>
        <button
          className="button primary"
          onClick={() => s.navigate("new", null)}
        >
          <CirclePlus size={18} /> New episode
        </button>
      </div>
      <div className="toolbar">
        <label className="search-box">
          <Search size={18} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search your projects"
            aria-label="Search projects"
          />
        </label>
        <label className="sort-control">
          Sort{" "}
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="recent">Recently updated</option>
            <option value="oldest">Oldest updated</option>
            <option value="name">Name</option>
          </select>
        </label>
      </div>
      {items.length ? (
        <div className="project-grid">
          {items.map((project, i) => (
            <article className="project-card" key={project.id}>
              <button
                className="project-open"
                onClick={() => s.navigate("script", project.id)}
              >
                <div className={`project-cover tone-${i % 3}`}>
                  <Mic2 size={43} strokeWidth={1.3} />
                </div>
                <div className="project-card-copy">
                  <span className="eyebrow">LOCAL PROJECT</span>
                  <h3>{project.title}</h3>
                  <p>{project.topic}</p>
                  <div className="project-meta">
                    <span>
                      <Clock3 size={14} />{" "}
                      {durationLabel(project.config.duration_target_s)}
                    </span>
                    <span>{dateLabel(project.updated_at)}</span>
                  </div>
                </div>
              </button>
              <div className="project-card-actions">
                <button
                  className="icon-button"
                  aria-label={`Actions for ${project.title}`}
                  aria-expanded={menu === project.id}
                  onClick={() =>
                    setMenu(menu === project.id ? null : project.id)
                  }
                >
                  <MoreHorizontal size={20} />
                </button>
                {menu === project.id && (
                  <div className="card-menu">
                    <button
                      onClick={() => {
                        s.navigate("setup", project.id);
                        setMenu(null);
                      }}
                    >
                      <Pencil size={15} /> Edit details
                    </button>
                    <button
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete “${project.title}” from your local library?`,
                          )
                        )
                          void s.deleteProject(project.id);
                        setMenu(null);
                      }}
                    >
                      <Trash2 size={15} /> Delete project
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <FolderOpen size={34} />
          <h3>{query ? "No matching projects" : "Your library is empty"}</h3>
          <p>
            {query
              ? "Try a different search."
              : "Create an episode to begin your local podcast workflow."}
          </p>
          {!query && (
            <button
              className="button primary"
              onClick={() => s.navigate("new", null)}
            >
              Create an episode
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function updateForm(
  s: StudioController,
  key: keyof ProjectInput,
  value: string | number,
) {
  s.setForm({ ...s.form, [key]: value });
}
export function EpisodePage({
  s,
  editing = false,
}: {
  s: StudioController;
  editing?: boolean;
}) {
  const valid =
    s.form.title.trim().length > 0 &&
    s.form.topic.trim().length >= 3 &&
    s.form.speakers.every(
      (person) => person.name.trim() && person.persona.trim(),
    ) &&
    s.form.speakers[0].name.trim().toLowerCase() !==
      s.form.speakers[1].name.trim().toLowerCase();
  const updateSpeaker = (
    index: number,
    key: "name" | "persona",
    value: string,
  ) =>
    s.setForm({
      ...s.form,
      speakers: s.form.speakers.map((person, i) =>
        i === index ? { ...person, [key]: value } : person,
      ),
    });
  return (
    <div className="page form-page">
      <div className="eyebrow">
        {editing ? "PROJECT DETAILS" : "A NEW STORY STARTS HERE"}
      </div>
      <div className="page-intro">
        <div>
          <h1>{editing ? "Episode setup" : "Create an episode"}</h1>
          <p>Shape your conversation before local script generation.</p>
        </div>
      </div>
      <div className="form-layout">
        <div className="panel form-panel">
          <div className="panel-heading">
            <span className="number-step">1</span>
            <div>
              <h2>Episode details</h2>
              <p>Give your podcast a clear starting point.</p>
            </div>
          </div>
          <div className="field-grid">
            <label className="field full">
              Episode title
              <input
                maxLength={150}
                value={s.form.title}
                onChange={(event) => updateForm(s, "title", event.target.value)}
                placeholder="The future of renewable energy"
              />
            </label>
            <label className="field full">
              Topic or creative brief
              <textarea
                maxLength={500}
                rows={4}
                value={s.form.topic}
                onChange={(event) => updateForm(s, "topic", event.target.value)}
                placeholder="What should your hosts explore?"
              />
            </label>
            <label className="field">
              Audience
              <input
                maxLength={150}
                value={s.form.audience}
                onChange={(event) =>
                  updateForm(s, "audience", event.target.value)
                }
              />
            </label>
            <label className="field">
              Tone
              <input
                maxLength={100}
                value={s.form.tone}
                onChange={(event) => updateForm(s, "tone", event.target.value)}
              />
            </label>
            <label className="field">
              Target length
              <select
                value={s.form.duration_target_s}
                onChange={(event) =>
                  updateForm(s, "duration_target_s", Number(event.target.value))
                }
              >
                {[60, 120, 180, 300, 600, 900, 1800].map((value) => (
                  <option key={value} value={value}>
                    {value / 60} min
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Language
              <select value="en" disabled>
                <option value="en">English</option>
              </select>
            </label>
          </div>
          <div className="panel-heading speaker-heading">
            <span className="number-step">2</span>
            <div>
              <h2>Your speakers</h2>
              <p>Two distinct voices make the conversation feel alive.</p>
            </div>
          </div>
          <div className="speaker-grid">
            {s.form.speakers.map((person, index) => (
              <div
                className={`speaker-card speaker-${person.key.toLowerCase()}`}
                key={person.key}
              >
                <div className="speaker-label">
                  <span className="speaker-dot" />{" "}
                  {person.key === "HOST" ? "Host" : "Guest"}
                </div>
                <label className="field">
                  Name
                  <input
                    maxLength={60}
                    value={person.name}
                    onChange={(event) =>
                      updateSpeaker(index, "name", event.target.value)
                    }
                  />
                </label>
                <label className="field">
                  Personality
                  <textarea
                    maxLength={300}
                    rows={3}
                    value={person.persona}
                    onChange={(event) =>
                      updateSpeaker(index, "persona", event.target.value)
                    }
                  />
                </label>
              </div>
            ))}
          </div>
          <div className="form-actions">
            {editing ? (
              <>
                <button
                  className="button secondary"
                  onClick={() => void s.saveProject()}
                  disabled={!valid || s.busy}
                >
                  Save details
                </button>
                <button
                  className="button primary"
                  onClick={() => void s.generateScript()}
                  disabled={!valid || s.busy || !s.ready?.model_ready}
                >
                  <BookOpenText size={18} /> Generate a new script
                </button>
              </>
            ) : (
              <>
                <button
                  className="button secondary"
                  onClick={() => void s.createProject(false)}
                  disabled={!valid || s.busy}
                >
                  Save project
                </button>
                <button
                  className="button primary"
                  onClick={() => void s.createProject(true)}
                  disabled={!valid || s.busy || !s.ready?.model_ready}
                >
                  Continue to script <ArrowRight size={18} />
                </button>
              </>
            )}
          </div>
          {!s.ready?.model_ready && (
            <p className="helper-text">
              The configured Ollama model must be available before generating a
              script. You can save this project now.
            </p>
          )}
        </div>
        <aside className="setup-aside">
          <div className="panel">
            <span className="eyebrow">HOW IT WORKS</span>
            <h3>Made for your voice</h3>
            <p>
              VoxGen uses a local language model to draft your two speaker
              conversation. Review every line before rendering audio.
            </p>
            <div className="setup-model">
              <BookOpenText size={20} />
              <span>
                <strong>Script engine</strong>
                <small>
                  {s.models.find((model) => model.provider === "ollama")?.id ||
                    "Configured Ollama model"}
                </small>
              </span>
              <span
                className={`status-dot ${s.ready?.model_ready ? "good" : "warn"}`}
              />
            </div>
          </div>
          <div className="aside-note">
            <Mic2 size={22} />
            <p>
              Voice selection happens after you review the script. Your script
              stays editable.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
