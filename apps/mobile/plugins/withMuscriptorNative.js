const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Configures Android manifest prerequisites for on-device MuScriptor
 * (`DamRsn/muscriptor.cpp`, C++/ggml):
 *  - `android:largeHeap="true"` for MuScriptor Medium (~1.12 GB peak RAM)
 *  - `FOREGROUND_SERVICE` + `mediaProcessing` / `dataSync` permissions
 *  - `MuscriptorForegroundService` so long transcriptions survive screen dim
 */
module.exports = function withMuscriptorNative(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;

    if (!manifest['uses-permission']) {
      manifest['uses-permission'] = [];
    }
    const ensurePermission = (name) => {
      const exists = manifest['uses-permission'].some(
        (p) => p.$ && p.$['android:name'] === name,
      );
      if (!exists) {
        manifest['uses-permission'].push({ $: { 'android:name': name } });
      }
    };

    ensurePermission('android.permission.FOREGROUND_SERVICE');
    ensurePermission('android.permission.FOREGROUND_SERVICE_MEDIA_PROCESSING');
    ensurePermission('android.permission.FOREGROUND_SERVICE_DATA_SYNC');
    ensurePermission('android.permission.POST_NOTIFICATIONS');

    const app = manifest.application?.[0];
    if (app) {
      app.$ = app.$ || {};
      app.$['android:largeHeap'] = 'true';

      if (!app.service) {
        app.service = [];
      }
      const serviceName = 'expo.modules.vgtabmuscriptor.MuscriptorForegroundService';
      const existingSvc = app.service.find(
        (s) => s.$ && s.$['android:name'] === serviceName,
      );
      const svcAttrs = {
        'android:name': serviceName,
        'android:enabled': 'true',
        'android:exported': 'false',
        'android:foregroundServiceType': 'mediaProcessing|dataSync',
      };
      if (existingSvc) {
        existingSvc.$ = { ...existingSvc.$, ...svcAttrs };
      } else {
        app.service.push({ $: svcAttrs });
      }
    }

    return modConfig;
  });
};
