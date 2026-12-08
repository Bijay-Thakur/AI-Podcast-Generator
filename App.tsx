import { LocalStudio } from "./components/LocalStudio";
import { Toaster } from "./components/ui/sonner";

export default function App() {
  return (
    <div className="clay-app-root">
      <LocalStudio />
      <Toaster />
    </div>
  );
}
