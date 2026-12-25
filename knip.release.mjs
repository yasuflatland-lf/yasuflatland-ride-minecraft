import full from "./knip.json" with { type: "json" };

const testPack = "!src/test-pack/**";
const testHooks = "!src/infrastructure/**/testHooks/**";

const config = full.workspaces["."];

export default {
  ignoreWorkspaces: ["site"],
  ignoreExportsUsedInFile: full.ignoreExportsUsedInFile,
  ...config,
  // __TEST_HOOKS__ compiles test hooks out of the release.
  compilers: {
    ts: (text) =>
      text.replace(
        /^import\b[^;]*?["'][^"']*\/testHooks\/[^"']*["'];?$/gms,
        "",
      ),
  },
  entry: [...config.entry, testPack, testHooks],
  project: [...config.project, testPack, testHooks],
};
