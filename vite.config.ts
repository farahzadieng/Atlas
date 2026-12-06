import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import packageJson from './package.json'

const cloudAddon = fileURLToPath(
  new URL('dexie-cloud-addon.js', import.meta.resolve('dexie-cloud-addon')),
)

function dexieSessionRenewal(): Plugin {
  // Dexie Cloud 4.4.16 syncs with the old session before it starts OTP.
  const beforeLogin =
    'yield db.cloud.sync();\n                yield login(db, hint);'
  const beforeAccountSwitch =
    'if (origUserId !== UNAUTHORIZED_USER.userId &&\n            context.userId !== origUserId) {'
  const afterLogin =
    "triggerSync(db, 'pull');\n        return context.userId !== origUserId;"

  return {
    name: 'atlas-dexie-session-renewal',
    enforce: 'pre',
    transform(source, id) {
      if (id.split('?')[0] !== cloudAddon) return
      if (
        source.split(beforeLogin).length !== 2 ||
        source.split(beforeAccountSwitch).length !== 2 ||
        source.split(afterLogin).length !== 2
      ) {
        this.error(
          'Review the Atlas session renewal patch for this version of dexie-cloud-addon.',
        )
      }

      return source
        .replace(
          beforeLogin,
          `if (hint?.atlasRenewSession) {
                    const current = yield db.getCurrentUser();
                    if (!current.isLoggedIn || !current.userId ||
                        current.userId !== hint.userId || hint.grant_type !== 'otp' ||
                        current.email?.trim().toLowerCase() !== hint.email) {
                        throw new Error('Atlas renewal requires the same account');
                    }
                } else {
                    yield db.cloud.sync();
                }
                yield login(db, hint);`,
        )
        .replace(
          beforeAccountSwitch,
          `if (hints?.atlasRenewSession &&
            (context.userId !== origUserId || context.email?.trim().toLowerCase() !== hints.email)) {
            throw new Error('Atlas renewal requires the same account');
        }
        ${beforeAccountSwitch}`,
        )
        .replace(
          afterLogin,
          "triggerSync(db, 'pull', Boolean(hints?.atlasRenewSession));\n        return context.userId !== origUserId;",
        )
    },
  }
}

export default defineConfig({
  resolve: {
    alias: [{ find: /^dexie-cloud-addon$/, replacement: cloudAddon }],
  },
  optimizeDeps: { exclude: ['dexie-cloud-addon'] },
  define: {
    __ATLAS_VERSION__: JSON.stringify(packageJson.version),
  },
  plugins: [
    dexieSessionRenewal(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
      },
    }),
  ],
})
