const { withAndroidManifest } = require('expo/config-plugins');

const EXTRA_FLAGS = [
  'smallestScreenSize',
  'density',
  'fontScale',
  'layoutDirection',
];

/**
 * Ensures MainActivity handles foldable posture/display transitions
 * (e.g. Galaxy Z Fold cover <-> inner screen) in-place instead of
 * destroying and restarting the Activity back to the home screen.
 */
module.exports = function withFoldableConfigChanges(config) {
  return withAndroidManifest(config, (mod) => {
    const mainApp = mod.modResults.manifest.application?.[0];
    const mainActivity = mainApp?.activity?.find(
      (a) => a.$?.['android:name'] === '.MainActivity',
    );
    if (mainActivity) {
      const current = (mainActivity.$['android:configChanges'] ?? '')
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const flag of EXTRA_FLAGS) {
        if (!current.includes(flag)) {
          current.push(flag);
        }
      }
      mainActivity.$['android:configChanges'] = current.join('|');
    }
    return mod;
  });
};
