import full from "./knip.json" with { type: "json" };

const config = full.workspaces["."];

export default {
  ignoreWorkspaces: ["site"],
  ignoreExportsUsedInFile: full.ignoreExportsUsedInFile,
  ...config,
  // Knip discovers test:game in the full run but skips it in production mode.
  entry: [...config.entry, "scripts/game-test.mjs!"],
};
