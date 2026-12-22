"use client";

import { Eyebrow } from "./components/ui/Eyebrow";
import { Panel } from "./components/ui/Panel";
import { PillButton } from "./components/ui/PillButton";
import { TextInput } from "./components/ui/TextInput";

export default function Page() {
  return (
    <main className="page">
      <header>
        <h1 className="display">Structure Pack Maker</h1>
        <p>Turn .mcstructure files into one pack for the Structure Placer.</p>
      </header>
      <div className="drop-band">
        <p>Drop .mcstructure files here</p>
        <PillButton>Choose files</PillButton>
      </div>
      <Panel>
        <div className="pack-name">
          <Eyebrow as="label" htmlFor="pack-name">
            Pack name
          </Eyebrow>
          <TextInput
            id="pack-name"
            value=""
            onChange={() => {}}
            describedBy="pack-name-hint"
            disabled
          />
          <p className="caption" id="pack-name-hint">
            Lowercase letters, digits and underscores. Shown in Minecraft and
            used as the prefix of every structure name.
          </p>
        </div>
      </Panel>
      <div className="download-band">
        <PillButton disabled>Download pack</PillButton>
      </div>
      <footer className="caption">
        <p>Your files stay in this browser. Nothing is uploaded.</p>
        <a href="https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft">
          Source on GitHub
        </a>
      </footer>
    </main>
  );
}
