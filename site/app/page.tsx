import { PackMaker } from "./components/packMaker/PackMaker";

export default function Page() {
  return (
    <main className="page">
      <header>
        <h1 className="display">Structure Pack Maker</h1>
        <p>
          Turn .mcstructure files into one pack for the Structure Placer. The
          Structure Placer lists the pack under its pack name.
        </p>
      </header>
      <PackMaker />
      <footer className="caption">
        <p>Your files stay in this browser. Nothing is uploaded.</p>
        <a href="https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft">
          Source on GitHub
        </a>
      </footer>
    </main>
  );
}
