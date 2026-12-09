import React from "react";
import ReactDOM from "react-dom/client";
import { LocalStudio } from "./components/LocalStudio";
import { Toaster } from "./components/ui/sonner";
import "./styles/globals.css";
import "./styles/clay.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <div className="clay-app-root">
      <LocalStudio />
      <Toaster />
    </div>
  </React.StrictMode>,
);
