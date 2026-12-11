const { withSettingsGradle } = require("@expo/config-plugins");

/** Adds JitPack to the settings-level dependency repositories used by the local Expo module. */
module.exports = function withSherpaJitPack(config) {
  return withSettingsGradle(config, (config) => {
    let contents = config.modResults.contents;
    if (contents.includes("https://jitpack.io")) return config;

    const dependencyRepositories = /(dependencyResolutionManagement\s*\{[\s\S]*?repositories\s*\{)/m;
    if (dependencyRepositories.test(contents)) {
      contents = contents.replace(
        dependencyRepositories,
        '$1\n        maven { url = uri("https://jitpack.io") }',
      );
    } else {
      contents += '\n\ndependencyResolutionManagement {\n    repositories {\n        google()\n        mavenCentral()\n        maven { url = uri("https://jitpack.io") }\n    }\n}\n';
    }
    config.modResults.contents = contents;
    return config;
  });
};
