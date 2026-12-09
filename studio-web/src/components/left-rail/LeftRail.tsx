import { BlenderCard } from './BlenderCard';
import { ModelingCard } from './ModelingCard';
import { SnapshotsCard } from './SnapshotsCard';
import { StagesCard } from './StagesCard';
import { TurnaroundCard } from './TurnaroundCard';

export function LeftRail() {
  return (
    <aside className="col-left">
      <TurnaroundCard />
      <ModelingCard />
      <BlenderCard />
      <StagesCard />
      <SnapshotsCard />
    </aside>
  );
}
