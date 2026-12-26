import { at } from '../bits';
import { Basics, ControlsSection, type SettingsProps } from '../Settings';
import { Crumb } from './Ride';

export function SettingsPage({ name, onName, ...settings }: SettingsProps & { name: string; onName: () => void }) {
  return (
    <>
      <Crumb title="Settings">Kept on this device</Crumb>
      <div className="page two settings">
        <div className="sheet in" style={at(1)}>
          <div className="scroll">
            <Basics {...settings} />
            <section>
              <div className="line">
                <span>Riding as {name}</span>
                <button type="button" className="btn" onClick={onName}>
                  Change name
                </button>
              </div>
            </section>
          </div>
        </div>
        <div className="sheet in right" style={at(2)}>
          <div className="scroll">
            <ControlsSection {...settings} />
          </div>
        </div>
      </div>
    </>
  );
}
