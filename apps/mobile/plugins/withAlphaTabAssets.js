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

      const requiredFiles = [
        'alphaTab.min.js',
        'font/Bravura.woff2',
        'soundfont/sonivox.sf3',
      ];
      if (!fs.existsSync(distDir)) {
        throw new Error(
          `[withAlphaTabAssets] Missing @coderline/alphatab dist directory at ${distDir}. Run npm install before prebuild.`,
        );
      }
      for (const rel of requiredFiles) {
        const src = path.join(distDir, rel);
        if (!fs.existsSync(src)) {
          throw new Error(
            `[withAlphaTabAssets] Missing required alphaTab asset: ${src}`,
          );
        }
      }

      fs.mkdirSync(path.join(targetDir, 'font'), { recursive: true });
      fs.mkdirSync(path.join(targetDir, 'soundfont'), { recursive: true });
      for (const rel of requiredFiles) {
        fs.copyFileSync(path.join(distDir, rel), path.join(targetDir, rel));
      }

      return mod;
    },
  ]);
};
