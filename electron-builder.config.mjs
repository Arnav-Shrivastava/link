// Builds the installers. Nothing is signed with a certificate; the README says so.
export default {
  appId: 'io.github.arnav-shrivastava.link',
  productName: 'Link',
  directories: { output: 'release' },
  publish: null,
  npmRebuild: false,
  // Link's interface is in English only. This leaves out Chromium's other languages.
  electronLanguages: ['en-US', 'en'],
  files: ['out/**', '!out/THIRD_PARTY_NOTICES.txt', 'package.json'],
  // Native code cannot be loaded from inside the archive.
  asarUnpack: ['**/node_modules/sherpa-onnx-*/**'],
  extraResources: [
    { from: 'native/dist', to: 'helper', filter: ['link-helper', 'link-helper.exe'] },
    { from: 'config/prices.json', to: 'config/prices.json' },
    { from: 'build', to: '.', filter: ['tray*.png'] },
    { from: 'out/THIRD_PARTY_NOTICES.txt', to: 'THIRD_PARTY_NOTICES.txt' },
    { from: 'LICENSE', to: 'LICENSE.txt' },
  ],
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableCookieEncryption: true,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    grantFileProtocolExtraPrivileges: false,
  },
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'build/icon.png',
    signExecutable: false,
  },
  nsis: { artifactName: 'Link-Setup-x64.exe' },
  mac: {
    target: [{ target: 'dmg', arch: ['universal'] }],
    icon: 'build/icon.png',
    category: 'public.app-category.productivity',
    minimumSystemVersion: '14.0',
    // An ad-hoc signature: Apple silicon does not run code without one.
    identity: '-',
    hardenedRuntime: false,
    notarize: false,
    // Already universal, or present for both processors in both halves.
    x64ArchFiles: '{**/sherpa-onnx-darwin-*/**,**/helper/link-helper}',
    extendInfo: {
      NSMicrophoneUsageDescription: 'Link listens only while you hold the talk button.',
    },
  },
  dmg: { artifactName: 'Link-universal.dmg' },
};
