const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

/**
 * Copies alphaTab.min.js, Bravura.woff2, sonivox.sf3, plus VGTab's bundled
 * HD guitar/bass SoundFont (`vgtab-guitars-hd.sf3`), license notice, and
 * cabinet/room impulse response `.wav` files into Android
 * `app/src/main/assets/alphatab/` during `expo prebuild` so playback and DSP
 * tone shaping work 100% offline.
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
      const publicAlphaTabDir = path.join(projectRoot, 'public/alphatab');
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

      // Copy bundled HD guitar/bass SoundFont layer and license notice
      const hdSf3Src = path.join(publicAlphaTabDir, 'soundfont/vgtab-guitars-hd.sf3');
      if (fs.existsSync(hdSf3Src)) {
        fs.copyFileSync(
          hdSf3Src,
          path.join(targetDir, 'soundfont/vgtab-guitars-hd.sf3'),
        );
      } else {
        console.warn(
          `[withAlphaTabAssets] Missing ${hdSf3Src}; falling back to sonivox.sf3 only until vgtab-guitars-hd.sf3 is generated.`,
        );
      }

      const licenseSrc = path.join(publicAlphaTabDir, 'soundfont/SOUNDFONT_LICENSES.txt');
      if (fs.existsSync(licenseSrc)) {
        fs.copyFileSync(
          licenseSrc,
          path.join(targetDir, 'soundfont/SOUNDFONT_LICENSES.txt'),
        );
      }

      // Copy bundled cabinet & room impulse response WAVs
      const irSrcDir = path.join(publicAlphaTabDir, 'ir');
      if (fs.existsSync(irSrcDir)) {
        const irFiles = fs.readdirSync(irSrcDir).filter((f) => f.toLowerCase().endsWith('.wav'));
        if (irFiles.length > 0) {
          const irTargetDir = path.join(targetDir, 'ir');
          fs.mkdirSync(irTargetDir, { recursive: true });
          for (const file of irFiles) {
            fs.copyFileSync(path.join(irSrcDir, file), path.join(irTargetDir, file));
          }
        }
      }

      return mod;
    },
  ]);
};
