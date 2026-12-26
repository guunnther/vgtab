const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

/**
 * Copies alphaTab.min.js, Bravura.woff2, and sonivox.sf3 into
 * Android `app/src/main/assets/alphatab/` during `expo prebuild` so
 * audio playback and score rendering work 100% offline.
 */
module.exports = function withAlphaTabAssets(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const projectRoot = mod.modRequest.projectRoot;
      const distDir = path.resolve(
        projectRoot,
        '../../node_modules/@coderline/alphatab/dist',
      );
      const targetDir = path.join(
        mod.modRequest.platformProjectRoot,
        'app/src/main/assets/alphatab',
      );

      if (fs.existsSync(distDir)) {
        fs.mkdirSync(path.join(targetDir, 'font'), { recursive: true });
        fs.mkdirSync(path.join(targetDir, 'soundfont'), { recursive: true });
        fs.copyFileSync(
          path.join(distDir, 'alphaTab.min.js'),
          path.join(targetDir, 'alphaTab.min.js'),
        );
        fs.copyFileSync(
          path.join(distDir, 'font/Bravura.woff2'),
          path.join(targetDir, 'font/Bravura.woff2'),
        );
        fs.copyFileSync(
          path.join(distDir, 'soundfont/sonivox.sf3'),
          path.join(targetDir, 'soundfont/sonivox.sf3'),
        );
      }

      return mod;
    },
  ]);
};
