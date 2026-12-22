import full from "./knip.json" with { type: "json" };

const testPack = "!src/test-pack/**";

const config = full.workspaces["."];

export default {
  ignoreWorkspaces: ["site"],
  ignoreExportsUsedInFile: full.ignoreExportsUsedInFile,
  ...config,
  entry: [...config.entry, testPack],
  project: [...config.project, testPack],
};
