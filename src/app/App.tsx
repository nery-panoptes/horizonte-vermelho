import { AdminPage } from "../features/admin/AdminPage";
import { DisplayPage } from "../features/display/DisplayPage";
import { TeamPage } from "../features/team/TeamPage";
import { LauncherPage } from "../features/launcher/LauncherPage";
import { AudioLabPage } from "../features/audio/AudioLabPage";
import { StationPage } from "../features/station/StationPage";
import { ControlPage } from "../features/control/ControlPage";
import type { SectorId } from "../domain";

function route() {
  const parts = window.location.pathname.split("/").filter(Boolean);
  if (parts[0] === "station") return <StationPage />;
  if (parts[0] === "control") return <ControlPage />;
  if (parts[0] === "display") return <DisplayPage />;
  if (parts[0] === "admin") return import.meta.env.VITE_DATA_MODE === "firebase" ? <ControlPage /> : <AdminPage />;
  if (parts[0] === "audio") return <AudioLabPage />;
  if (parts[0] === "team" && parts[2]) return <TeamPage sectorId={parts[2] as SectorId} />;
  return <LauncherPage />;
}

export function App() {
  return route();
}
