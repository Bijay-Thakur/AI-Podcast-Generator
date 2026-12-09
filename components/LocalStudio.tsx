import { AudioPage, QueuePage, ScriptPage } from "./editorial/ProductionPages";
import { StudioShell } from "./editorial/StudioShell";
import { ModelsPage, SettingsPage } from "./editorial/SystemPages";
import { useStudio } from "./editorial/useStudio";
import {
  EpisodePage,
  HomePage,
  ProjectsPage,
} from "./editorial/WorkspacePages";

export function LocalStudio() {
  const studio = useStudio();
  const content = (() => {
    switch (studio.page) {
      case "home":
        return <HomePage s={studio} />;
      case "projects":
        return <ProjectsPage s={studio} />;
      case "new":
        return <EpisodePage s={studio} />;
      case "setup":
        return <EpisodePage s={studio} editing />;
      case "script":
        return <ScriptPage s={studio} />;
      case "queue":
        return <QueuePage s={studio} />;
      case "audio":
        return <AudioPage s={studio} />;
      case "models":
        return <ModelsPage s={studio} />;
      case "settings":
        return <SettingsPage s={studio} />;
    }
  })();
  return <StudioShell studio={studio}>{content}</StudioShell>;
}
